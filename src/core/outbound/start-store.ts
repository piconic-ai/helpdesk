import { z } from 'zod'
import { addressSchema, numberSchema } from '../conversations/state'
import { membershipJson, storedOperator } from '../operators/operators-store'
import { queueWrites, replyStatement } from './reply-store'
import { StartConversationError, type parseStart } from './start'

export async function startContext(
  db: D1Database,
  email: string,
  product: string,
) {
  const row = await db
    .prepare(`SELECT o.email,o.role,${membershipJson} AS memberships,
    (SELECT address FROM mailboxes WHERE product=? ORDER BY address LIMIT 1) AS mailbox
    FROM operators o WHERE o.email=?`)
    .bind(product, email)
    .first()
  return storedOperator
    .extend({ mailbox: addressSchema.nullable() })
    .nullable()
    .parse(row)
}

export async function insertStart(
  db: D1Database,
  input: ReturnType<typeof parseStart> & { mailbox: string; holdUntil: number },
) {
  const actor = JSON.stringify(input.actor)
  try {
    const [conversation] = await db.batch([
      db
        .prepare(`INSERT INTO conversations(product,mailbox,contact,contact_name,subject,kind,origin,status,created_at)
        VALUES(?,?,?,?,?,'inquiry','operator','pending',?) RETURNING number`)
        .bind(
          input.product,
          input.mailbox,
          input.contact,
          input.contactName || null,
          input.subject,
          input.now,
        ),
      replyStatement(db, { ...input, number: null }, null),
      db
        .prepare(`INSERT INTO events(number,kind,actor,payload,at)
        SELECT number,'conversation_opened',?,json_object('origin','operator'),? FROM messages WHERE id=?`)
        .bind(actor, input.now, input.id),
      ...queueWrites(db, { ...input, restoreDraft: true }, crypto.randomUUID()),
    ])
    return {
      ...z.object({ number: numberSchema }).parse(conversation.results[0]),
      created: true,
    }
  } catch (error) {
    // A duplicate message ID rolls back the entire batch, including ticket allocation.
    const existing = await db
      .prepare(`SELECT c.number,c.product,c.contact,c.contact_name AS contactName,c.subject,m.body,m.actor FROM messages m
      JOIN conversations c USING(number) WHERE m.id=? AND c.origin='operator'`)
      .bind(input.id)
      .first()
    if (!existing) {
      // The archive trigger is the single source of truth for archived projects.
      if (String(error).includes('Project is archived'))
        throw new StartConversationError('archived')
      throw error
    }
    // A reused form ID with different content must not look like a success.
    if (
      existing.product !== input.product ||
      existing.contact !== input.contact ||
      existing.contactName !== (input.contactName || null) ||
      existing.subject !== input.subject ||
      existing.body !== input.body ||
      existing.actor !== actor
    )
      throw new StartConversationError('id_conflict')
    return { number: numberSchema.parse(existing.number), created: false }
  }
}
