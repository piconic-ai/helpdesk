// A plain-text reply either shows as written, or splits into the new text and
// the quoted history that mail clients append to it.
export type QuotedReply =
  | { kind: 'whole'; text: string }
  | { kind: 'folded'; text: string; quote: string }

const quotedLine = /^\s*>/
const blankLine = /^\s*$/
// "On ... wrote:", "... <name@example.com>:", "... のメッセージ:", "... 書きました:"
const attributionLine =
  /(?:\bwrote|\bwrites)\s*:\s*$|書きました\s*[:：]\s*$|のメッセージ\s*[:：]\s*$|<[^<>\s]+@[^<>\s]+>\s*[:：]\s*$/i
const originalMessageLine =
  /^\s*-{2,}\s*(?:Original Message|元のメッセージ)\s*-{2,}\s*$/i

// Only the quote at the end is folded. Text written between or after quoted
// lines stays visible, and a mail that is nothing but a quote is shown whole.
export function splitQuotedReply(body: string): QuotedReply {
  const lines = body.split(/\r?\n/)
  const start = quoteStart(lines)
  if (start === null) return { kind: 'whole', text: body }
  const text = lines.slice(0, start).join('\n').trimEnd()
  if (text === '') return { kind: 'whole', text: body }
  return { kind: 'folded', text, quote: lines.slice(start).join('\n').trim() }
}

function quoteStart(lines: string[]) {
  const marker = lines.findIndex((line) => originalMessageLine.test(line))
  if (marker >= 0) return skipBlankLinesAbove(lines, marker)
  let first = lines.length
  while (
    first > 0 &&
    (blankLine.test(lines[first - 1]) || quotedLine.test(lines[first - 1]))
  )
    first--
  if (!lines.slice(first).some((line) => quotedLine.test(line))) return null
  return first - attributionLines(lines, first)
}

function skipBlankLinesAbove(lines: string[], index: number) {
  let start = index
  while (start > 0 && blankLine.test(lines[start - 1])) start--
  return start
}

// A client wraps a long attribution after "<" or at the start of "On ...".
const wrappedHead = /^\s*On\s|<\s*$/i

// The line above the quote that names its author, which a client may wrap.
function attributionLines(lines: string[], first: number) {
  const last = lines[first - 1]
  if (last === undefined) return 0
  const before = lines[first - 2]
  if (
    before !== undefined &&
    wrappedHead.test(before) &&
    attributionLine.test(before + ' ' + last)
  )
    return 2
  return attributionLine.test(last) ? 1 : 0
}
