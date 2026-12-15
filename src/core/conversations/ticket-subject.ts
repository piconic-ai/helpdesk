export const ticketSubjectTag = /\[(?:#|([A-Z]{2,5})-)([1-9]\d*)\]/

export function replySubject(
  subject: string,
  reference: string,
  opening = false,
) {
  const clean = subject
    .replace(/[\r\n]+/g, ' ')
    .replace(new RegExp(ticketSubjectTag.source, 'g'), '')
    .replace(/^re:\s*/i, '')
    .trim()
  return `${opening ? '' : 'Re: '}${clean} [${reference}]`
}
