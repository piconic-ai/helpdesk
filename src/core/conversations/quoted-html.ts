const quoteTag = /<(\/?)blockquote>/g
const onlyClosings = /^(?:\s|<\/[a-z0-9]+>|<br\s*\/?>)*$/i
const label = '<details class="quoted-reply"><summary>引用を表示</summary>'

// Takes HTML that has already been sanitized: a blockquote never has
// attributes there, and text cannot contain a literal "<".
// Folds the last top-level blockquote when nothing but closing tags follows
// it, and leaves the mail alone when the quote is all there is.
export function foldTrailingQuote(html: string) {
  const span = lastTopLevelQuote(html)
  if (span === null) return html
  const before = html.slice(0, span.start)
  const after = html.slice(span.end)
  if (!onlyClosings.test(after) || !hasText(before)) return html
  return (
    before + label + html.slice(span.start, span.end) + '</details>' + after
  )
}

function lastTopLevelQuote(html: string) {
  let depth = 0
  let open = 0
  let last: { start: number; end: number } | null = null
  for (const tag of html.matchAll(quoteTag)) {
    if (tag[1] === '') {
      if (depth === 0) open = tag.index
      depth++
    } else {
      depth--
      if (depth < 0) return null
      if (depth === 0) last = { start: open, end: tag.index + tag[0].length }
    }
  }
  return depth === 0 ? last : null
}

function hasText(html: string) {
  return html.replace(/<[^>]*>/g, '').trim() !== ''
}
