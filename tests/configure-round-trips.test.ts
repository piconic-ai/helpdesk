import { afterAll, beforeAll, expect, it } from 'vitest'
import { extensions, publicIntakes } from '../helpdesk.config'
import { configure } from '../src/core/extensions/registry-usecase'
import type { Bindings } from '../src/core/settings/bindings'
import { testPlatform } from './platform'

let platform: Awaited<ReturnType<typeof testPlatform>>
beforeAll(async () => {
  platform = await testPlatform()
})
afterAll(() => platform?.dispose())

// Count the calls that reach D1: each one is a network round trip when the
// database is far from the Worker.
function counted(db: D1Database) {
  const trips: string[] = []
  const wrap = (statement: D1PreparedStatement): D1PreparedStatement =>
    new Proxy(statement, {
      get(target, key) {
        const value = Reflect.get(target, key)
        if (typeof value !== 'function') return value
        if (key === 'bind')
          return (...args: unknown[]) => wrap(value.apply(target, args))
        if (['all', 'first', 'run', 'raw'].includes(String(key)))
          return (...args: unknown[]) => {
            trips.push(String(key))
            return value.apply(target, args)
          }
        return value.bind(target)
      },
    })
  const proxy = new Proxy(db, {
    get(target, key) {
      const value = Reflect.get(target, key)
      if (typeof value !== 'function') return value
      if (key === 'prepare')
        return (sql: string) => wrap(value.call(target, sql))
      if (key === 'batch')
        return (...args: unknown[]) => {
          trips.push('batch')
          return value.apply(target, args)
        }
      return value.bind(target)
    },
  })
  return { db: proxy as D1Database, trips }
}

it('F02-AC7 reads the installation state in one D1 round trip once the system is set up', async () => {
  const { db, trips } = counted(platform.DB)
  const env = {
    ...platform,
    DB: db,
    ENVIRONMENT: 'local',
    LOCAL_OPERATOR: 'agent@example.com',
  } as unknown as Bindings
  await configure(env, extensions, publicIntakes) // first run migrates and adopts defaults
  trips.length = 0
  await configure(env, extensions, publicIntakes)
  expect(trips).toEqual(['batch'])
})
