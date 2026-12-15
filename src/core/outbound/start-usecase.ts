import { can } from '../operators/project-access'
import { replyDelayFor } from './reply-hold-store'
import { notify, type QueueEnv } from './reply-usecase'
import { parseStart, StartConversationError, type StartInput } from './start'
import { insertStart, startContext } from './start-store'

export async function startConversation(
  env: QueueEnv,
  input: StartInput,
  sendingDomains: readonly string[],
) {
  const command = parseStart(input)
  const { actor, product, id } = command
  const operator = await startContext(env.DB, actor.id, product)
  if (!operator || !can(operator, 'work', product).allowed)
    throw new StartConversationError('not_a_member')
  const { mailbox } = operator
  if (!mailbox) throw new StartConversationError('no_mailbox')
  if (!sendingDomains.includes(mailbox.split('@')[1]))
    throw new StartConversationError('sending_domain')

  const delay = await replyDelayFor(env.DB, actor.id, { product })
  const { number, created } = await insertStart(env.DB, {
    ...command,
    mailbox,
    holdUntil: command.now + delay * 1000,
  })
  if (created) await notify(env, id, delay)
  return { number, id }
}
