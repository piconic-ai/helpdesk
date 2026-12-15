import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import { applyMigrations, testPlatform } from '../../../tests/platform'
import { ingest } from '../inbound/inbound-usecase'
import { inboundJob } from '../inbound/job'
import { deliverReply, queueReply, undoReply } from './reply-usecase'
import { startConversation } from './start-usecase'
import { StartConversationError } from './start'

let local: Awaited<ReturnType<typeof testPlatform>>
const actor = { kind: 'operator', id: 'staff@example.org' } as const
const mailbox = 'help@example.org'
const input = {
  product: 'slide',
  actor,
  contact: 'reader@example.org',
  contactName: 'Reader',
  subject: 'Name',
  body: 'Hello',
  now: 100,
}
const domains = ['example.org']
const start = (id: string) =>
  startConversation(local, { ...input, id }, domains)

beforeAll(async () => {
  local = await testPlatform((file) => file < '0034')
  const { DB } = local
  await DB.batch([
    DB.prepare("INSERT INTO operators VALUES (?,'agent')").bind(actor.id),
    DB.prepare(
      "INSERT INTO products VALUES ('slide','Slide'),('empty','Empty'),('other','Other')",
    ),
    DB.prepare(
      "INSERT INTO product_members VALUES ('slide',?,'agent'),('empty',?,'agent')",
    ).bind(actor.id, actor.id),
    DB.prepare(
      "INSERT INTO mailboxes VALUES ('z@example.net','slide'),(?,'slide'),('other@example.org','other')",
    ).bind(mailbox),
    DB.prepare(
      "UPDATE product_ticket_prefixes SET prefix='SLD' WHERE product='slide'",
    ),
    DB.prepare(
      "INSERT INTO conversations(product,mailbox,contact,subject,status,origin,created_at) VALUES('other','other@example.org','old@example.org','Legacy','open','form',1)",
    ),
    DB.prepare(
      "INSERT INTO messages(id,number,kind,body,created_at) VALUES ('old',1,'inbound','Original',1)",
    ),
  ])
  await applyMigrations(DB, (file) => file.startsWith('0034'))
})
afterAll(async () => local?.dispose())

it('F21-AC2 Given a populated database when migrating then existing messages, references and search survive', async () => {
  const { DB } = local
  expect(
    await DB.prepare(`SELECT c.origin,c.reference,m.body FROM referenced_conversations c
    JOIN messages m USING(number) JOIN conversation_search s ON s.rowid=c.number
    JOIN message_search t ON t.rowid=m.search_rowid WHERE s.subject MATCH 'legacy' AND t.body MATCH 'original'`).first(),
  ).toEqual({
    origin: 'form',
    reference: 'AAAAC-1',
    body: 'Original',
  })
  expect((await DB.prepare('PRAGMA foreign_key_check').all()).results).toEqual(
    [],
  )
})

it('F21-AC2 F21-AC3 F21-AC7 F21-AC8 Given a member when starting twice then one numbered pending inquiry is scheduled and delivered once', async () => {
  const { DB } = local
  const result = await start('first')
  const { number, id } = result
  expect(await start('first')).toEqual(result)
  expect(
    (
      await DB.prepare(`SELECT number,origin,status,kind,contact_name,ticket_number,reference
    FROM referenced_conversations WHERE product='slide'`).all()
    ).results,
  ).toEqual([
    {
      number,
      origin: 'operator',
      status: 'pending',
      kind: 'inquiry',
      contact_name: 'Reader',
      ticket_number: 1,
      reference: 'SLD-1',
    },
  ])
  const approval = { kind: 'operator', by: actor.id }
  expect(
    (
      await DB.prepare(
        'SELECT id,kind,delivery,approval FROM messages WHERE number=?',
      )
        .bind(number)
        .all()
    ).results,
  ).toEqual([
    {
      id,
      kind: 'outbound',
      delivery: 'queued',
      approval: JSON.stringify(approval),
    },
  ])
  expect(
    (
      await DB.prepare(
        'SELECT kind,actor,payload FROM events WHERE number=? ORDER BY id',
      )
        .bind(number)
        .all()
    ).results,
  ).toEqual([
    {
      kind: 'conversation_opened',
      actor: JSON.stringify(actor),
      payload: JSON.stringify({ origin: 'operator' }),
    },
    {
      kind: 'reply_queued',
      actor: JSON.stringify(actor),
      payload: JSON.stringify({ message: id, approval }),
    },
  ])
  const send = vi.fn(async () => ({ messageId: 'sent@example.org' }))
  const env = { ...local, EMAIL: { send } }
  expect(await deliverReply(env, id, input.now)).toBe(10)
  expect(send).not.toHaveBeenCalled()
  await Promise.all([
    deliverReply(env, id, 10100),
    deliverReply(env, id, 10100),
  ])
  expect(send).toHaveBeenCalledTimes(1)
  expect(send).toHaveBeenCalledWith({
    from: mailbox,
    to: input.contact,
    text: input.body,
    subject: 'Name [SLD-1]',
    headers: {},
  })
})

it('F21-AC2 Given a held opening when undone then the conversation and editable body remain', async () => {
  const { id, number } = await start('undo')
  expect(await undoReply(local, { id, actor, now: 101 })).toEqual({
    number,
    body: input.body,
    restoredDraft: id,
  })
  expect(
    await local.DB.prepare(
      'SELECT body,delivery FROM messages JOIN conversations USING(number) WHERE id=?',
    )
      .bind(id)
      .first(),
  ).toEqual({ body: input.body, delivery: 'awaiting_approval' })
})

it.each([input.contact, 'stranger@example.org'])(
  'F21-AC6 Given a sent opening when %s replies by Message-ID then only the original contact reopens it',
  async (from) => {
    const { DB } = local
    const { id, number } = await start(from)
    const messageId = crypto.randomUUID() + '@example.org'
    const send = vi.fn(async () => ({ messageId }))
    const env = { ...local, EMAIL: { send } }
    await deliverReply(env, id, 10100)
    const job = inboundJob.parse({
      kind: 'inbound',
      rawKey: 'raw/' + crypto.randomUUID(),
      from,
      to: mailbox,
      receivedAt: 11000,
    })
    await local.RAW.put(
      job.rawKey,
      [
        'From: ' + from,
        'To: ' + mailbox,
        'Subject: Changed',
        'Message-ID: <customer@example.org>',
        'In-Reply-To: <' + messageId + '>',
        '',
        'Thank you',
      ].join('\r\n'),
    )
    await ingest(local, job)
    const received = await DB.prepare(
      "SELECT number FROM messages WHERE raw_key=? AND kind='inbound'",
    )
      .bind(job.rawKey)
      .first<number>('number')
    expect(received).toBeGreaterThan(0)
    const same = from === input.contact
    expect(received === number).toBe(same)
    expect(
      await DB.prepare('SELECT status FROM conversations WHERE number=?')
        .bind(number)
        .first('status'),
    ).toBe(same ? 'open' : 'pending')
    if (same) {
      const reply = await queueReply(local, {
        number,
        actor,
        body: 'Follow-up',
        now: 12000,
      })
      await deliverReply(env, reply.id, 12000)
      expect(send).toHaveBeenLastCalledWith(
        expect.objectContaining({
          subject: expect.stringMatching(/^Re: Name \[SLD-\d+\]$/),
        }),
      )
    }
  },
)

it.each([
  ['other', domains, 'not_a_member'],
  ['empty', domains, 'no_mailbox'],
  ['slide', ['example.net'], 'sending_domain'],
  ['slide', [], 'sending_domain'],
] as const)(
  'F21-AC9 Given project %s and domains %j when starting then refuse with %s',
  async (product, allowed, reason) => {
    await expect(
      startConversation(local, { ...input, id: reason, product }, allowed),
    ).rejects.toThrowError(new StartConversationError(reason))
  },
)

it('F21-AC9 Given an archived project when starting then the operator gets a reason and nothing is stored', async () => {
  const { DB } = local
  await DB.batch([
    DB.prepare("INSERT INTO products VALUES ('gone','Gone')"),
    DB.prepare("INSERT INTO product_members VALUES ('gone',?,'agent')").bind(
      actor.id,
    ),
    DB.prepare("INSERT INTO mailboxes VALUES ('gone@example.org','gone')"),
    DB.prepare(
      "UPDATE product_lifecycle SET archived_at=50 WHERE product='gone'",
    ),
  ])
  await expect(
    startConversation(
      local,
      { ...input, product: 'gone', id: 'archived' },
      domains,
    ),
  ).rejects.toMatchObject({ reason: 'archived' })
  expect(
    await DB.prepare(
      "SELECT count(*) AS n FROM conversations WHERE product='gone'",
    ).first(),
  ).toEqual({ n: 0 })
})

it.each([
  ['subject', { subject: 'Another subject' }],
  ['body', { body: 'Another body' }],
  ['contactName', { contactName: 'Someone else' }],
])(
  'F21-AC7 Given a used form id when the %s changed then it is a conflict instead of a silent success',
  async (_, change) => {
    const first = await start('edited-' + _)
    await expect(
      startConversation(
        local,
        { ...input, ...change, id: 'edited-' + _ },
        domains,
      ),
    ).rejects.toMatchObject({ reason: 'id_conflict' })
    expect(await start('edited-' + _)).toEqual(first)
  },
)

it.each([
  ['a line break in the name', 'Reader\r\nBcc: x@example.net'],
  ['a name that is not text', new File(['x'], 'x.txt')],
])(
  'F21-AC9 Given %s when starting then it is rejected as a contact name',
  async (_, contactName) => {
    await expect(
      startConversation(
        local,
        { ...input, contactName: contactName as string, id: 'name-' + _ },
        domains,
      ),
    ).rejects.toMatchObject({ reason: 'contactName' })
  },
)
