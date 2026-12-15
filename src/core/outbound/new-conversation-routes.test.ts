import { afterAll, beforeAll, expect, it } from 'vitest'
import { testPlatform } from '../../../tests/platform'
import { operatorRoutes } from '../operations/operations-routes'

let local: Awaited<ReturnType<typeof testPlatform>>
const operator = 'staff@example.org'
const origin = 'http://localhost'
const draft = {
  product: 'slide',
  contact: 'reader@example.org',
  contactName: '森',
  subject: 'お知らせ',
  body: 'こんにちは。\n<本文>',
}
beforeAll(async () => {
  local = await testPlatform()
  const { DB } = local
  await DB.batch([
    DB.prepare("INSERT INTO operators VALUES (?,'agent')").bind(operator),
    DB.prepare(
      "INSERT INTO products VALUES ('slide','Slide'),('desk','Desk'),('empty','Empty'),('secret','Private project')",
    ),
    DB.prepare(
      "INSERT INTO product_members VALUES ('slide',?1,'agent'),('desk',?1,'agent'),('empty',?1,'agent')",
    ).bind(operator),
    DB.prepare(
      "INSERT INTO mailboxes VALUES ('z@example.net','slide'),('help@example.org','slide'),('desk@example.net','desk'),('private@example.org','secret')",
    ),
    DB.prepare(
      "UPDATE product_ticket_prefixes SET prefix='SLD' WHERE product='slide'",
    ),
    DB.prepare(
      "INSERT INTO product_senders(product,name,minimum_reply_delay) VALUES ('slide','窓口',60)",
    ),
  ])
})
afterAll(async () => local?.dispose())
function request(path: string, fields?: Record<string, string>) {
  return operatorRoutes.request(
    origin + path,
    fields
      ? {
          method: 'POST',
          headers: { origin },
          body: new URLSearchParams(fields),
        }
      : {},
    {
      ...local,
      LOCAL_OPERATOR: operator,
      ENVIRONMENT: 'local',
      SENDING_DOMAINS: ' example.com, EXAMPLE.ORG ',
    },
  )
}
const count = () =>
  local.DB.prepare('SELECT count(*) AS total FROM conversations').first<number>(
    'total',
  )

it('F21-AC1 Given a filtered inbox when opening the composer then only eligible projects appear with the current sender selected', async () => {
  expect(await (await request('/?product=slide')).text()).toContain(
    'href="/new?product=slide"',
  )
  const html = await (await request('/new?product=slide')).text()
  const select = html.match(
    /<select name="product"[^>]*>[\s\S]*?<\/select>/,
  )?.[0]
  expect(select).toMatch(/value="slide" selected/)
  expect(select).toContain('Desk')
  expect(select).not.toContain('Empty')
  expect(html).not.toContain('Private project')
  expect(html).toContain('窓口 &lt;help@example.org&gt;')
  expect(await (await request('/new')).text()).toMatch(/value="desk" selected/)
})

it('F21-AC1 F21-AC5 F21-AC8 Given a new form when submitted twice then one thread shows its operator and undo restores an editable draft without inbound mail', async () => {
  const form = await (await request('/new')).text()
  const id = form.match(/name="id" value="([a-f0-9-]{36})"/)?.[1]
  expect(id).toBeTruthy()
  const before = await count()
  const post = () => request('/new', { ...draft, id: id! })
  const first = await post()
  expect(first.status).toBe(303)
  const path = first.headers.get('location')!
  expect(path).toMatch(/^\/conversation\/\d+\?notice=reply$/)
  expect((await post()).headers.get('location')).toBe(path)
  expect(await count()).toBe(before! + 1)
  const thread = await (await request(path)).text()
  expect(thread).toContain('運営から始めた')
  expect(thread).toMatch(/staff<\/span>\s*<span>が会話を始めました/)
  expect(thread).toContain('送信予定の通知')
  expect(thread).toContain('取り消す')
  expect(thread).toContain('value="start/' + id + '"')
  expect(thread).toContain('reader@example.org')
  expect(thread).toContain('← 受信箱')
  const number = path.split('/')[2].split('?')[0]
  const undo = await request('/actions/undoReply', {
    id: 'start/' + id,
    number,
  })
  expect(undo.status).toBe(303)
  const restored = await (await request(undo.headers.get('location')!)).text()
  expect(restored).toMatch(
    /<textarea[^>]*>こんにちは。\n&lt;本文&gt;<\/textarea>/,
  )
})

it.each([
  ['contact', 'bad', 400, '正しい形式で1件だけ'],
  ['product', 'secret', 403, '担当しているプロジェクト'],
  ['product', 'desk', 400, '送信ドメインが未設定'],
  ['product', 'empty', 400, '窓口がありません'],
] as const)(
  'F21-AC9 Given %s=%s when submitting then status %i explains %s and preserves the draft without creating a conversation',
  async (field, value, status, message) => {
    const before = await count()
    const fields = { ...draft, id: crypto.randomUUID(), [field]: value }
    const response = await request('/new', fields)
    expect(response.status).toBe(status)
    const html = await response.text()
    const invalid = html.match(
      /<label[^>]*>[^<]*<(?:input|select)[^>]*aria-invalid="true"[\s\S]*?<\/label>/,
    )?.[0]
    expect(invalid).toContain('name="' + field + '"')
    expect(invalid).toContain('class="field-error"')
    expect(invalid).toContain(message)
    expect(html).not.toContain('Private project')
    expect(html).not.toContain('private@example.org')
    expect(html).toContain('value="' + fields.contact + '"')
    expect(html).toContain('value="森"')
    expect(html).toContain('value="お知らせ"')
    expect(html).toMatch(
      /<textarea[^>]*>こんにちは。\n&lt;本文&gt;<\/textarea>/,
    )
    expect(await count()).toBe(before)
  },
)

it('F21-AC1 Given a used form when the recipient changes then a conflict preserves the new draft and refreshes the form ID', async () => {
  const id = crypto.randomUUID()
  expect((await request('/new', { ...draft, id })).status).toBe(303)
  const response = await request('/new', {
    ...draft,
    id,
    contact: 'another@example.org',
  })
  expect(response.status).toBe(409)
  const html = await response.text()
  expect(html).toContain('別の送信に使われました')
  expect(html).toContain('value="another@example.org"')
  expect(html).not.toContain('value="' + id + '"')
})

it.each([
  ['contactName', '名'.repeat(201), '200文字以内'],
  ['contactName', '森\r\nBcc: x@example.net', '改行せず'],
  ['subject', '   ', '件名は改行せず'],
  ['body', '   ', '本文は空白だけにせず'],
] as const)(
  'F21-AC1 Given an invalid %s when submitting then the field explains how to correct it',
  async (field, value, message) => {
    const response = await request('/new', {
      ...draft,
      id: crypto.randomUUID(),
      [field]: value,
    })
    expect(response.status).toBe(400)
    const html = await response.text()
    const label = html.match(
      /<label[^>]*>[^<]*<(?:input|textarea)[^>]*aria-invalid="true"[\s\S]*?<\/label>/,
    )?.[0]
    expect(label).toContain('name="' + field + '"')
    expect(label).toContain(message)
  },
)

it('F21-AC9 Given an archived project when submitting then the project field explains it and no conversation is stored', async () => {
  const { DB } = local
  await DB.batch([
    DB.prepare("INSERT INTO products VALUES ('old','Old')"),
    DB.prepare("INSERT INTO product_members VALUES ('old',?,'agent')").bind(
      operator,
    ),
    DB.prepare("INSERT INTO mailboxes VALUES ('old@example.org','old')"),
    DB.prepare(
      "UPDATE product_lifecycle SET archived_at=1 WHERE product='old'",
    ),
  ])
  const before = await count()
  const response = await request('/new', {
    ...draft,
    product: 'old',
    id: crypto.randomUUID(),
  })
  expect(response.status).toBe(400)
  expect(await response.text()).toContain('アーカイブされています')
  expect(await count()).toBe(before)
})
