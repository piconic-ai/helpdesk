import { describe, expect, it } from 'vitest'
import { foldTrailingQuote } from './quoted-html'

const wrap = (inner: string) => '<fold>' + inner + '</fold>'
const fold = (html: string) => foldTrailingQuote(html, wrap)

describe('F01-AC34: folding the quote at the end of an HTML reply', () => {
  it('folds the quote of a sanitized Gmail reply and keeps the attribution visible', () => {
    const html =
      '<div>テスト返信２</div><br><div><div>2026年12月16日(水) 17:51 &lt;a@example.org&gt;:<br></div><blockquote>テスト返信</blockquote></div>'
    expect(fold(html)).toBe(
      '<div>テスト返信２</div><br><div><div>2026年12月16日(水) 17:51 &lt;a@example.org&gt;:<br></div>' +
        wrap('<blockquote>テスト返信</blockquote>') +
        '</div>',
    )
  })

  it('folds a nested quote as one block', () => {
    const html =
      '<p>OK</p><blockquote>a<blockquote>b</blockquote>c</blockquote>'
    expect(fold(html)).toBe(
      '<p>OK</p>' +
        wrap('<blockquote>a<blockquote>b</blockquote>c</blockquote>'),
    )
  })

  it('folds only the last quote and leaves an earlier inline quote visible', () => {
    const html =
      '<blockquote>q1</blockquote><p>answer</p><blockquote>q2</blockquote>'
    expect(fold(html)).toBe(
      '<blockquote>q1</blockquote><p>answer</p>' +
        wrap('<blockquote>q2</blockquote>'),
    )
  })

  it('leaves the mail alone when the sender wrote after the quote', () => {
    const html = '<blockquote>q</blockquote><p>answer below</p>'
    expect(fold(html)).toBe(html)
  })

  it('leaves the mail alone when the quote is all there is', () => {
    for (const html of [
      '<blockquote>q</blockquote>',
      '<div><br><blockquote>q</blockquote></div>',
    ])
      expect(fold(html)).toBe(html)
  })

  it('leaves mail without a quote, and escaped text that spells a quote tag, alone', () => {
    for (const html of [
      '',
      '<p>plain</p>',
      '<p>a &lt;blockquote&gt;b&lt;/blockquote&gt;</p>',
    ])
      expect(fold(html)).toBe(html)
  })

  it('leaves unbalanced markup alone', () => {
    for (const html of [
      '<p>a</p><blockquote>q',
      '<p>a</p>q</blockquote>',
      '<p>a</p><blockquote>q</blockquote></blockquote>',
    ])
      expect(fold(html)).toBe(html)
  })
})
