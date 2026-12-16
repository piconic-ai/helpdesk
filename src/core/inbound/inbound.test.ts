import { contactInfo } from '../intakes/intake-store'
import { readFile } from 'node:fs/promises'
import { expect, beforeAll, afterAll, it } from 'vitest'
import { applyMigrations } from '../../../tests/platform'
import { extensionModeSQL } from '../../../tests/extension-mode'
import { Miniflare, convertV4MiniflareOptions } from 'miniflare'
import type { InboundEnv } from './bindings-store'
import { deleteContent, drainDeleted } from '../retention/retention-store'

let runtime: Miniflare
let env: InboundEnv
const fixtures = new URL('./fixtures/', import.meta.url)
beforeAll(async () => {
  runtime = new Miniflare(
    convertV4MiniflareOptions({
      modules: [
        {
          type: 'ESModule',
          path: 'ingress.mjs',
          contents: await readFile('tests/mail-ingress-worker.mjs', 'utf8'),
        },
        {
          type: 'ESModule',
          path: 'worker.js',
          contents: await readFile(
            '.cloudflare/output/v1/workers/default/bundle/index.js',
            'utf8',
          ),
        },
      ],
      compatibilityDate: '2026-11-03',
      compatibilityFlags: ['nodejs_compat'],
      assets: {
        binding: 'ASSETS',
        directory: './public',
        run_worker_first: false,
        routerConfig: { has_user_worker: true },
      },
      email: { send_email: [{ name: 'EMAIL' }] },
      d1Databases: ['DB'],
      r2Buckets: ['RAW'],
      queueProducers: { JOBS: 'inbound' },
      queueConsumers: { inbound: { maxBatchSize: 10, maxBatchTimeout: 0 } },
    }),
  )
  env = await runtime.getBindings<InboundEnv>()
  await applyMigrations(env.DB)
  for (const sql of extensionModeSQL(
    process.env.HELPDESK_TEST_EXTENSIONS,
    'operator@example.com',
  ))
    await env.DB.prepare(sql).run()
  for (const name of ['first', 'second']) {
    await env.DB.prepare('INSERT INTO products VALUES (?,?)')
      .bind(name, name)
      .run()
    await env.DB.prepare('INSERT INTO mailboxes VALUES (?,?)')
      .bind(name + '@example.org', name)
      .run()
  }
})
afterAll(async () => runtime?.dispose())

async function deliver(
  raw: string,
  mailbox = 'first',
  from = 'reader@example.org',
) {
  const response = await runtime.dispatchFetch('http://test.local/mail', {
    method: 'POST',
    body: raw,
    headers: {
      'X-Envelope-From': from,
      'X-Envelope-To': mailbox + '@example.org',
    },
  })
  expect(response.status, await response.text()).toBe(202)
}
const fixture = (name: string) =>
  readFile(new URL(name + '.eml', fixtures), 'utf8')
const count = async (table: string) =>
  env.DB.prepare(
    'SELECT count(*) AS n FROM ' +
      table +
      (table === 'messages' ? " WHERE kind='inbound'" : ''),
  ).first<number>('n')
const waitCount = (table: string, n: number) =>
  expect.poll(() => count(table), { timeout: 8000 }).toBe(n)
const status = (number: number) =>
  env.DB.prepare('SELECT status FROM conversations WHERE number=?')
    .bind(number)
    .first('status')

it('F01-AC1 F01-AC2 F01-AC3 F01-AC8 F01-AC10 assigns distinct numbers and decodes the MIME inside workerd', async () => {
  const raw = await fixture('iso-2022-jp')
  await Promise.all([
    deliver(raw),
    deliver(raw),
    deliver(raw, 'second'),
    deliver(await fixture('shift_jis')),
  ])
  await waitCount('messages', 3)
  const rows = await env.DB.prepare(
    "SELECT product,subject,body FROM conversations JOIN messages USING(number) WHERE messages.kind='inbound' ORDER BY product",
  ).all()
  expect(
    rows.results.map((r) => [r.product, r.subject, String(r.body).trim()]),
  ).toEqual(
    ['first', 'first', 'second'].map((p) => [
      p,
      '手続きの質問',
      '確認をお願いします。',
    ]),
  )
  await expect.poll(async () => (await env.RAW.list()).objects.length).toBe(3)
})

it('F01-AC4 F01-AC5 F01-AC6 F01-AC23 F01-AC26 F01-AC27 threads only the same contact and mailbox', async () => {
  const raw = await fixture('question')
  await deliver(raw)
  const originalNumber = () =>
    env.DB.prepare(
      "SELECT number FROM messages WHERE message_id='<question@example.org>'",
    ).first<number>('number')
  await expect
    .poll(originalNumber, { timeout: 8000 })
    .toEqual(expect.any(Number))
  const number = await originalNumber()
  if (!number) throw new Error('Missing thread')
  const send = async (
    id: string,
    headers: string,
    from = 'reader@example.org',
  ) => {
    await deliver(
      raw
        .replace('reader@example.org', from)
        .replace('<question@example.org>', '<' + id + '@example.org>')
        .replace('Subject: Question 📨', headers),
      'first',
      from,
    )
    const query = () =>
      env.DB.prepare('SELECT number FROM messages WHERE message_id=?')
        .bind('<' + id + '@example.org>')
        .first('number')
    await expect.poll(query, { timeout: 8000 }).toEqual(expect.any(Number))
    return query()
  }
  for (const [id, hint] of [
    ['irt', 'In-Reply-To: <question@example.org>'],
    ['refs', 'References: <question@example.org>'],
    ['subject', 'Subject: Re: [#' + number + ']'],
  ]) {
    await env.DB.prepare(
      "UPDATE conversations SET status='closed',closed_at=1 WHERE number=?",
    )
      .bind(number)
      .run()
    expect(await send(id, hint)).toBe(number)
    expect(await status(number)).toBe('open')
  }
  const beforeMove = await contactInfo(env.DB, number)
  await env.DB.prepare(
    "UPDATE conversations SET product='second' WHERE number=?",
  )
    .bind(number)
    .run()
  const afterMove = await contactInfo(env.DB, number)
  expect(
    await send('old-prefix', 'Subject: Re: [' + beforeMove.reference + ']'),
  ).toBe(number)
  expect(
    await send('new-prefix', 'Subject: Re: [' + afterMove.reference + ']'),
  ).toBe(number)
  expect(
    await send(
      'foreign-prefix',
      'Subject: Re: [' + beforeMove.reference + ']',
      'other@example.org',
    ),
  ).not.toBe(number)
  expect(
    await send(
      'different',
      'In-Reply-To: <irt@example.org>',
      'other@example.org',
    ),
  ).not.toBe(number)
  expect(
    await send(
      'foreign-subject',
      'Subject: Re: [#' + number + ']',
      'other@example.org',
    ),
  ).not.toBe(number)
  await env.DB.prepare("UPDATE conversations SET status='spam' WHERE number=?")
    .bind(number)
    .run()
  expect(await send('to-spam', 'In-Reply-To: <irt@example.org>')).toBe(number)
  expect(await status(number)).toBe('spam')
  await env.DB.prepare(
    "UPDATE conversations SET status='pending' WHERE number=?",
  )
    .bind(number)
    .run()
  expect(
    await send(
      'automatic',
      'In-Reply-To: <irt@example.org>\r\nAuto-Submitted: auto-replied',
    ),
  ).toBe(number)
  expect(await status(number)).toBe('pending')
  await env.DB.prepare(`INSERT INTO messages(id,number,kind,delivery,approval,provider_id,created_at,actor,sent_at)
    VALUES ('outgoing',?,'outbound','sent','{"kind":"operator","by":"staff"}','<outbound@example.org>',0,'{"kind":"operator","id":"staff"}',1)`)
    .bind(number)
    .run()
  await deliver(await fixture('bounce'), 'first', '')
  await expect
    .poll(() =>
      env.DB.prepare("SELECT delivery FROM messages WHERE id='outgoing'").first(
        'delivery',
      ),
    )
    .toBe('failed')
  expect(await status(number)).toBe('pending')
  expect(
    await send('human-again', 'In-Reply-To: <irt@example.org>').then(() =>
      status(number),
    ),
  ).toBe('open')
}, 30000)

it('F01-AC7 F01-AC9 keeps unparseable sources for operators and drops unregistered recipients', async () => {
  const before = await count('messages')
  const raw = await fixture('unparseable')
  await deliver(raw)
  await waitCount('inbound_failures', 1)
  const key = await env.DB.prepare(
    'SELECT raw_key FROM inbound_failures',
  ).first<string>('raw_key')
  expect(await (await env.RAW.get(key!))?.text()).toBe(raw)
  await deliver(await fixture('question'), 'missing')
  await deliver((await fixture('unparseable')).replace('malformed', 'invalid'))
  await waitCount('inbound_failures', 2)
  expect(await count('messages')).toBe(before)
}, 30000)

it.each(['before', 'after'])(
  'recovers an interrupted enqueue %s queue acceptance',
  async (interrupted) => {
    const id = '<queue-' + interrupted + '@example.org>'
    const raw = (await fixture('question')).replace(
      '<question@example.org>',
      id,
    )
    const response = await runtime.dispatchFetch('http://test.local/mail', {
      method: 'POST',
      body: raw,
      headers: {
        'X-Envelope-From': 'reader@example.org',
        'X-Envelope-To': 'first@example.org',
        'X-Test-Queue': interrupted,
      },
    })
    expect(response.status).toBe(202)
    expect((await runtime.dispatchFetch('http://test.local/cron')).status).toBe(
      204,
    )
    await expect
      .poll(
        async () =>
          env.DB.prepare(
            'SELECT count(*) AS n FROM messages WHERE message_id=?',
          )
            .bind(id)
            .first('n'),
        { timeout: 8000 },
      )
      .toBe(1)
    const key = await env.DB.prepare(
      'SELECT raw_key FROM messages WHERE message_id=?',
    )
      .bind(id)
      .first<string>('raw_key')
    expect(await (await env.RAW.get(key!))?.text()).toBe(raw)
  },
)

it('F01-AC29 erases archived mail awaiting queue recovery', async () => {
  const contact = 'pending@example.org'
  const raw = (await fixture('question')).replace('reader@example.org', contact)
  const response = await runtime.dispatchFetch('http://test.local/mail', {
    method: 'POST',
    body: raw,
    headers: {
      'X-Envelope-From': contact,
      'X-Envelope-To': 'first@example.org',
      'X-Test-Queue': 'before',
    },
  })
  expect(response.status, await response.text()).toBe(202)
  const key = await env.DB.prepare(
    'SELECT raw_key FROM inbound_jobs WHERE sender=?',
  )
    .bind(contact)
    .first<string>('raw_key')
  expect(await (await env.RAW.get(key!))?.text()).toBe(raw)
  // A consumer may have uploaded an attachment before it committed the message.
  const attachment = key!.replace('raw/', 'attachments/') + '/0'
  await env.RAW.put(attachment, 'private attachment')
  await deleteContent(env.DB, { contact })
  await drainDeleted(env.DB, env.RAW)
  expect((await runtime.dispatchFetch('http://test.local/cron')).status).toBe(
    204,
  )
  expect(await env.RAW.get(key!)).toBeNull()
  expect(await env.RAW.get(attachment)).toBeNull()
  expect(
    await env.DB.prepare('SELECT raw_key FROM inbound_jobs WHERE sender=?')
      .bind(contact)
      .first(),
  ).toBeNull()
  expect(
    await env.DB.prepare('SELECT number FROM conversations WHERE contact=?')
      .bind(contact)
      .first(),
  ).toBeNull()
})

it('F01-AC29 erases unparseable mail with a mixed-case envelope sender', async () => {
  await deliver(await fixture('unparseable'), 'first', 'Failure@EXAMPLE.ORG')
  const rawKey = () =>
    env.DB.prepare('SELECT raw_key FROM inbound_failures WHERE sender=?')
      .bind('Failure@EXAMPLE.ORG')
      .first<string>('raw_key')
  await expect.poll(rawKey).toEqual(expect.any(String))
  const key = await rawKey()
  await deleteContent(env.DB, { contact: 'failure@example.org' })
  await drainDeleted(env.DB, env.RAW)
  expect(await rawKey()).toBeNull()
  expect(await env.RAW.get(key!)).toBeNull()
})
