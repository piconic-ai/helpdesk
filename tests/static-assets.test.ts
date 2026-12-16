import { readdirSync } from 'node:fs'
import { afterAll, beforeAll, expect, it } from 'vitest'
import config from '../cloudflare.config'
import { testPlatform } from './platform'

let platform: Awaited<ReturnType<typeof testPlatform>>
// The test Worker answers "OK" to anything the assets service does not own.
beforeAll(async () => {
  platform = await testPlatform(() => false)
})
afterAll(() => platform?.dispose())

const get = (path: string) => platform.fetch('http://local' + path)

it('F20-AC5 does not run the Worker before static files in the shipped configuration', () => {
  expect(config.worker.assets?.runWorkerFirst ?? false).toBe(false)
})
it('F20-AC5 answers static files from the assets service, not the Worker', async () => {
  for (const path of [
    '/styles.css',
    '/ui/tokens.css',
    '/ui/inbox.js',
    '/extension-assets/presence.js',
    '/widget.js',
  ]) {
    const res = await get(path)
    expect(res.status, path).toBe(200)
    expect(await res.text(), path).not.toBe('OK')
  }
})
it('F20-AC5 still runs the Worker for pages and APIs', async () => {
  for (const path of ['/', '/conversation/1', '/api/anything']) {
    const res = await get(path)
    expect(await res.text(), path).toBe('OK')
  }
})
it('F20-AC5 marks static files nosniff and noindex', async () => {
  const res = await get('/ui/tokens.css')
  expect(res.headers.get('x-content-type-options')).toBe('nosniff')
  expect(res.headers.get('x-robots-tag')).toBe('noindex, nofollow')
})
it('F20-AC5 caches content-named files for a year and keeps the widget fresh', async () => {
  const [file] = readdirSync('public/components/assets').filter((name) =>
    name.endsWith('.js'),
  )
  expect(file, 'run the build first').toBeTruthy()
  const hashed = await get('/components/assets/' + file)
  expect(hashed.headers.get('cache-control')).toBe(
    'public, max-age=31536000, immutable',
  )
  const widget = await get('/widget.js')
  expect(widget.headers.get('cache-control')).toBe('public, max-age=300')
  const plain = await get('/ui/tokens.css')
  expect(plain.headers.get('cache-control')).not.toContain('immutable')
})
