import { expect, it } from 'vitest'
import { NewConversation } from '@/components/NewConversation'
import { ticketPrefixSchema } from '../src/core/conversations/ticket-reference'

it('F21-AC4 Given a restored draft when rendering the preview then the selected sender, recipient, opening subject and escaped body match the email', async () => {
  const html = await (
    <NewConversation
      draft={{
        id: crypto.randomUUID(),
        product: 'slide',
        contact: 'reader@example.org',
        contactName: '森',
        subject: 'Re: お知らせ [ABC-12]',
        body: '<b>本文</b>',
      }}
      projects={[
        {
          id: 'slide',
          name: 'Slide',
          sender: 'サポート <help@example.org>',
          prefix: ticketPrefixSchema.parse('SLD'),
          delay: 30,
        },
      ]}
      remembered={false}
      errorField=""
      error=""
    >
      <textarea name="body" />
    </NewConversation>
  ).toString()
  const preview = html.match(
    /<section[^>]*hidden[^>]*>([\s\S]*?)<\/section>/,
  )?.[1]
  expect(preview).toContain('サポート &lt;help@example.org&gt;')
  expect(preview).toContain('森 &lt;reader@example.org&gt;')
  expect(preview).toContain('お知らせ [SLD-…]')
  expect(preview).not.toContain('Re:')
  expect(preview).toContain('&lt;b&gt;本文&lt;/b&gt;')
  expect(preview).toContain('問い合わせ番号は送信時に決まります。')
})
