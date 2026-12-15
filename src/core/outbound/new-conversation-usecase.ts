import { z } from 'zod'
import { openingMailboxes } from '../conversations/console-store'
import type { ConsoleFrame } from '../conversations/console-usecase'
import type { Context } from '../operations/catalog-usecase'
import { can } from '../operators/project-access'
import { sendingDomains } from '../settings/console-settings-usecase'
import { defaultReplyDelay, sendDelay } from '../settings/reply-delay'
import { senderLabel } from './compose'
import { StartConversationError } from './start'
import { startConversation } from './start-usecase'

export async function openingProjects(ctx: Context, frame: ConsoleFrame) {
  const projects = frame.products.filter(
    (p) => can(ctx.operator, 'work', p.id).allowed,
  )
  const mailboxes = await openingMailboxes(
    ctx.env.DB,
    projects.map((p) => p.id),
  )
  const person = frame.operators.find((p) => p.email === ctx.operator.email)
  return projects.flatMap((p) => {
    const address = mailboxes.get(p.id)
    if (!address) return []
    const name = senderLabel(
      p.senderName,
      p.showOperator ? person?.displayName : null,
    )
    return [
      {
        id: p.id,
        name: p.name,
        prefix: p.ticketPrefix,
        sender: name ? name + ' <' + address + '>' : address,
        delay: sendDelay(
          person?.replyDelay ?? defaultReplyDelay,
          p.minimumReplyDelay,
        ),
      },
    ]
  })
}

export const openingDraft = z.object({
  id: z.string().catch(''),
  product: z.string().catch(''),
  contact: z.string().catch(''),
  contactName: z.string().optional().default(''),
  subject: z.string().catch(''),
  body: z.string().catch(''),
})
export type OpeningDraft = z.infer<typeof openingDraft>

export function sendOpening(ctx: Context, draft: OpeningDraft) {
  if (!z.uuid().safeParse(draft.id).success)
    throw new StartConversationError('invalid_input')
  return startConversation(
    ctx.env,
    { ...draft, actor: ctx.actor, now: ctx.now },
    sendingDomains(ctx.env.SENDING_DOMAINS),
  )
}
