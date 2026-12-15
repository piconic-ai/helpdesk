import { z } from 'zod'
import {
  actorSchema,
  addressSchema,
  instantSchema,
} from '../conversations/state'
import { operatorApproval } from './approval'

const startSchema = z.object({
  id: z.string().min(1),
  product: z.string().min(1),
  contact: addressSchema,
  contactName: z
    .string()
    .regex(/^[^\r\n]*$/)
    .trim()
    .max(200)
    .optional(),
  subject: z
    .string()
    .regex(/^[^\r\n]*$/)
    .trim()
    .min(1)
    .max(200),
  body: z.string().trim().min(1).max(131072),
  actor: actorSchema,
  now: instantSchema,
})
export type StartInput = z.input<typeof startSchema>

const reasons = {
  invalid_input: 'Check the conversation details.',
  contact: 'Enter a valid email address.',
  contactName: 'Enter a contact name of at most 200 characters.',
  subject: 'Enter a single-line subject of 1 to 200 characters.',
  body: 'Enter a message of 1 to 131072 characters.',
  operator_required: 'Only a human operator can start a conversation.',
  not_a_member: 'You do not have access to this project.',
  no_mailbox: 'This project has no mailbox.',
  sending_domain: 'The mailbox domain is not configured for sending.',
  archived: 'This project is archived.',
  id_conflict: 'This request ID has already been used.',
}

export class StartConversationError extends Error {
  constructor(readonly reason: keyof typeof reasons) {
    super(reasons[reason])
  }
}

export function parseStart(input: StartInput) {
  const result = startSchema.safeParse(input)
  if (!result.success) {
    const field = result.error.issues[0].path[0]
    throw new StartConversationError(
      field === 'contact' ||
        field === 'contactName' ||
        field === 'subject' ||
        field === 'body'
        ? field
        : 'invalid_input',
    )
  }
  const { actor, id, ...fields } = result.data
  if (actor.kind !== 'operator')
    throw new StartConversationError('operator_required')
  return {
    ...fields,
    id: 'start/' + id,
    actor,
    approval: operatorApproval(actor),
  }
}
