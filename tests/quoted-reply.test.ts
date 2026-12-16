import { afterAll, beforeAll, expect, it } from 'vitest'
import { app } from '../worker'
import { testPlatform } from './platform'
import type { Bindings } from '../src/core/settings/bindings'

const origin = 'https://quote.local'
const agent = 'agent@example.org'
let platform: Awaited<ReturnType<typeof testPlatform>>
let env: Bindings
let number: number
const gmailText =
  'テスト返信２（ユーザーから）\r\n\r\n2026年12月16日(水) 17:51 <help@example.org>:\r\n\r\n> テスト返信\r\n'
const gmailHtml =
  '<div dir="ltr">テスト返信２</div><div class="gmail_quote"><div class="gmail_attr">2026年12月16日(水) 17:51 &lt;help@example.org&gt;:<br></div><blockquote class="gmail_quote" style="margin:0">テスト返信</blockquote></div>'

beforeAll(async () => {
  platform = await testPlatform()
  env = {
    ...platform,
    ENVIRONMENT: 'local',
    LOCAL_OPERATOR: agent,
  } as unknown as Bindings
  await platform.DB.batch([
    platform.DB.prepare(
      "INSERT INTO operators VALUES('agent@example.org','agent')",
    ),
    platform.DB.prepare("INSERT INTO products VALUES('studio','Studio')"),
    platform.DB.prepare(
      "INSERT INTO product_members VALUES('studio','agent@example.org','agent')",
    ),
    platform.DB.prepare(
      "INSERT INTO mailboxes VALUES('help@example.org','studio')",
    ),
  ])
  const row = await platform.DB.prepare(
    "INSERT INTO conversations(product,mailbox,contact,subject,status,created_at) VALUES('studio','help@example.org','reader@example.com','テスト','open',1) RETURNING number",
  ).first<number>('number')
  if (!row) throw new Error('No conversation')
  number = row
  await platform.DB.prepare(
    "INSERT INTO messages(id,number,kind,body,html,created_at) VALUES('reply',?,'inbound',?,?,2)",
  )
    .bind(number, gmailText, gmailHtml)
    .run()
  const note = await app.request(
    origin + '/actions/note',
    {
      method: 'POST',
      headers: { origin },
      body: new URLSearchParams({
        number: String(number),
        body: 'メモ\n> 引用のように見える行',
      }),
    },
    env,
  )
  expect(note.status).toBe(303)
})
afterAll(() => platform?.dispose())

it('F01-AC32 F01-AC33: folds the quote of a reply from the other side and shows operator text as written', async () => {
  const page = await app.request(origin + '/conversation/' + number, {}, env)
  expect(page.status).toBe(200)
  const html = await page.text()
  const folds = html.match(/<details class="quoted-reply">/g) ?? []
  expect(folds).toHaveLength(1)
  const fold = html.indexOf('<details class="quoted-reply">')
  expect(html.indexOf('テスト返信２（ユーザーから）')).toBeLessThan(fold)
  const folded = html.slice(fold, html.indexOf('</details>', fold))
  expect(folded).toContain('<summary>引用を表示</summary>')
  expect(folded).toContain('2026年12月16日(水) 17:51')
  expect(folded).toContain('&gt; テスト返信')
  expect(html).toContain('&gt; 引用のように見える行')
})

it('F01-AC34: folds the quote of an HTML reply in the mail frame', async () => {
  const frame = await app.request(origin + '/mail/reply', {}, env)
  expect(frame.status).toBe(200)
  const html = await frame.text()
  expect(html).toContain(
    '<details class="quoted-reply"><summary>引用を表示</summary><blockquote>テスト返信</blockquote></details>',
  )
  expect(html.indexOf('テスト返信２')).toBeLessThan(
    html.indexOf('<details class="quoted-reply">'),
  )
  expect(html).toContain('2026年12月16日(水) 17:51')
})
