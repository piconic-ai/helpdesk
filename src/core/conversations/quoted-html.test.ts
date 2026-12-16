import { describe, expect, it } from 'vitest'
import { foldTrailingQuote } from './quoted-html'

const fold = (inner: string) =>
  '<details class="quoted-reply"><summary>引用を表示</summary>' +
  inner +
  '</details>'

describe('F01-AC34: folding the quote at the end of an HTML reply', () => {
  it('folds the quote of a sanitized Gmail reply and keeps the attribution visible', () => {
    const html =
      '<div>テスト返信２</div><br><div><div>2026年12月16日(水) 17:51 &lt;a@example.org&gt;:<br></div><blockquote>テスト返信</blockquote></div>'
    expect(foldTrailingQuote(html)).toBe(
      '<div>テスト返信２</div><br><div><div>2026年12月16日(水) 17:51 &lt;a@example.org&gt;:<br></div>' +
        fold('<blockquote>テスト返信</blockquote>') +
        '</div>',
    )
  })

  it('folds a nested quote as one block', () => {
    const html =
      '<p>OK</p><blockquote>a<blockquote>b</blockquote>c</blockquote>'
    expect(foldTrailingQuote(html)).toBe(
      '<p>OK</p>' +
        fold('<blockquote>a<blockquote>b</blockquote>c</blockquote>'),
    )
  })

  it('folds only the last quote and leaves an earlier inline quote visible', () => {
    const html =
      '<blockquote>q1</blockquote><p>answer</p><blockquote>q2</blockquote>'
    expect(foldTrailingQuote(html)).toBe(
      '<blockquote>q1</blockquote><p>answer</p>' +
        fold('<blockquote>q2</blockquote>'),
    )
  })

  it('leaves the mail alone when the sender wrote after the quote', () => {
    const html = '<blockquote>q</blockquote><p>answer below</p>'
    expect(foldTrailingQuote(html)).toBe(html)
  })

  it('leaves the mail alone when the quote is all there is', () => {
    for (const html of [
      '<blockquote>q</blockquote>',
      '<div><br><blockquote>q</blockquote></div>',
    ])
      expect(foldTrailingQuote(html)).toBe(html)
  })

  it('leaves mail without a quote, and escaped text that spells a quote tag, alone', () => {
    for (const html of [
      '',
      '<p>plain</p>',
      '<p>a &lt;blockquote&gt;b&lt;/blockquote&gt;</p>',
    ])
      expect(foldTrailingQuote(html)).toBe(html)
  })

  it('leaves unbalanced markup alone', () => {
    for (const html of [
      '<p>a</p><blockquote>q',
      '<p>a</p>q</blockquote>',
      '<p>a</p><blockquote>q</blockquote></blockquote>',
    ])
      expect(foldTrailingQuote(html)).toBe(html)
  })
})
