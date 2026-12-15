import { expect, it } from 'vitest'
import { parseStart, StartConversationError } from './start'
import { composeReply, replyEnvelopeSchema } from './compose'

const input = {
  id: 'one',
  product: 'slide',
  actor: { kind: 'operator', id: 'staff@example.org' },
  contact: ' Reader@example.org ',
  subject: ' Name ',
  body: ' Hello ',
  now: 1,
} as const

it.each([
  ['bad address', { contact: 'invalid' }, 'contact'],
  ['multiple addresses', { contact: 'a@example.org,b@example.org' }, 'contact'],
  ['CRLF', { subject: 'Name\r\nBcc: other@example.org' }, 'subject'],
  ['trailing LF', { subject: 'Name\n' }, 'subject'],
  ['leading CR', { subject: '\rName' }, 'subject'],
  ['blank subject', { subject: ' ' }, 'subject'],
  ['long subject', { subject: 'x'.repeat(201) }, 'subject'],
  ['empty body', { body: ' \n ' }, 'body'],
  ['long body', { body: 'x'.repeat(131073) }, 'body'],
  [
    'agent',
    { actor: { kind: 'agent', id: 'bot', onBehalfOf: input.actor.id } },
    'operator_required',
  ],
  [
    'extension',
    { actor: { kind: 'extension', id: 'bot' } },
    'operator_required',
  ],
  ['system', { actor: { kind: 'system' } }, 'operator_required'],
] as const)(
  'F21-AC9 Given %s when parsing a start then it is refused',
  (_, change, reason) => {
    expect(() => parseStart({ ...input, ...change })).toThrowError(
      new StartConversationError(reason),
    )
  },
)

it('F21-AC9 Given padded maximum lengths when parsed then the trimmed values are accepted', () => {
  const subject = 's'.repeat(200)
  const body = 'x'.repeat(131072)
  expect(
    parseStart({ ...input, subject: ' ' + subject, body: body + ' ' }),
  ).toMatchObject({
    subject,
    body,
    contact: 'reader@example.org',
  })
})

it('F21-AC3 Given an existing thread when composing a reply then the original subject and headers are unchanged', () => {
  const reply = replyEnvelopeSchema.parse({
    mailbox: 'help@example.org',
    contact: input.contact,
    reference: 'SLD-1',
    subject: 'Re: Name [SLD-1]',
    body: 'Thanks!',
    in_reply_to: '<a@example.org>',
    refs: '<b@example.org>',
  })
  expect(composeReply(reply)).toEqual({
    from: 'help@example.org',
    to: 'reader@example.org',
    subject: 'Re: Name [SLD-1]',
    text: 'Thanks!',
    headers: {
      'In-Reply-To': '<a@example.org>',
      References: '<b@example.org> <a@example.org>',
    },
  })
})
