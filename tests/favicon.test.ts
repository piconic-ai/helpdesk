import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { shell } from '../src/ui/console-shell'

it('F01-AC35 gives operator pages an icon that exists, so the browser stops asking for /favicon.ico', async () => {
  const html = String(await shell('受信箱', 'content'))
  const [, href] = html.match(/<link rel="icon" href="([^"]+)"/) ?? []
  expect(href).toBe('/favicon.svg')
  const svg = readFileSync('public' + href, 'utf8')
  expect(svg).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/)
})
