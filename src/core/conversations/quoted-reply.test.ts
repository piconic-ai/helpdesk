import { describe, expect, it } from 'vitest'
import { splitQuotedReply } from './quoted-reply'

describe('F01-AC32 F01-AC33: folding the quote at the end of a plain-text reply', () => {
  it('folds a Gmail quote with its Japanese attribution line, as stored for a real reply', () => {
    const body =
      'テスト返信２（ユーザーから）\r\n\r\n2026年12月16日(水) 17:51 <helpdesk-test@slide.community>:\r\n\r\n> テスト返信\r\n'
    expect(splitQuotedReply(body)).toEqual({
      kind: 'folded',
      text: 'テスト返信２（ユーザーから）',
      quote:
        '2026年12月16日(水) 17:51 <helpdesk-test@slide.community>:\n\n> テスト返信',
    })
  })

  it('folds an English attribution that the client wrapped over two lines', () => {
    const body =
      'Thanks!\n\nOn Wed, Dec 16, 2026 at 5:51 PM Support Team <\nhelp@example.org> wrote:\n\n> Hello\n> there\n'
    expect(splitQuotedReply(body)).toEqual({
      kind: 'folded',
      text: 'Thanks!',
      quote:
        'On Wed, Dec 16, 2026 at 5:51 PM Support Team <\nhelp@example.org> wrote:\n\n> Hello\n> there',
    })
  })

  it('folds Apple Mail and Thunderbird attributions', () => {
    for (const line of [
      '2026/12/16 17:51、Support <help@example.org> のメッセージ:',
      'Support さんは書きました:',
    ])
      expect(splitQuotedReply('了解です。\n\n' + line + '\n> 本文\n')).toEqual({
        kind: 'folded',
        text: '了解です。',
        quote: line + '\n> 本文',
      })
  })

  it('folds nested quote levels together', () => {
    const body = 'OK\n\nOn Mon, A wrote:\n> B wrote:\n>> first\n> second\n'
    expect(splitQuotedReply(body)).toEqual({
      kind: 'folded',
      text: 'OK',
      quote: 'On Mon, A wrote:\n> B wrote:\n>> first\n> second',
    })
  })

  it('folds everything after an Outlook original-message line, quoted or not', () => {
    const body =
      'Please see below.\n\n-----Original Message-----\nFrom: Support\nSubject: Hello\n\nHi there'
    expect(splitQuotedReply(body)).toEqual({
      kind: 'folded',
      text: 'Please see below.',
      quote:
        '-----Original Message-----\nFrom: Support\nSubject: Hello\n\nHi there',
    })
  })

  it('leaves an inline reply visible and folds only the last quote', () => {
    const body = '> Is it free?\nYes, it is.\n> Can I stop?\n'
    expect(splitQuotedReply(body)).toEqual({
      kind: 'folded',
      text: '> Is it free?\nYes, it is.',
      quote: '> Can I stop?',
    })
  })

  it('does not fold when the sender wrote below the quote', () => {
    const body = 'On Mon, A wrote:\n> question\nanswer below\n'
    expect(splitQuotedReply(body)).toEqual({ kind: 'whole', text: body })
  })

  it('does not fold a mail that is only a quote, with or without attribution', () => {
    for (const body of ['> only', 'On Mon, A wrote:\n> only\n', '\n\n> only'])
      expect(splitQuotedReply(body)).toEqual({ kind: 'whole', text: body })
  })

  it('does not fold plain text that merely looks like an attribution', () => {
    for (const body of [
      '',
      'お世話になっております:\n本文です',
      'He wrote: hello',
      'The format is a<b>c:\nfine',
      'a > b is true\n\n\n',
    ])
      expect(splitQuotedReply(body)).toEqual({ kind: 'whole', text: body })
  })
})
