import { Textarea } from '../../ui/controls'
import { NewConversation } from '@/components/NewConversation'
import { shell } from '../conversations/console-page'
import type { ConsoleFrame } from '../conversations/console-usecase'
import { EditPage } from '../../ui/patterns'
import type { openingProjects, OpeningDraft } from './new-conversation-usecase'
import type { StartConversationError } from './start'

const errors = {
  contact: [
    'contact',
    '宛先のメールアドレスを確認し、正しい形式で1件だけ入力してください。',
  ],
  contactName: [
    'contactName',
    '宛先の名前は改行せず、200文字以内で入力してください。',
  ],
  subject: ['subject', '件名は改行せず、1〜200文字で入力してください。'],
  body: ['body', '本文は空白だけにせず、1〜131,072文字で入力してください。'],
  not_a_member: [
    'product',
    'このプロジェクトでは送信できません。担当しているプロジェクトを選んでください。',
  ],
  no_mailbox: [
    'product',
    '窓口がありません。窓口のあるプロジェクトを選んでください。',
  ],
  archived: [
    'product',
    'このプロジェクトはアーカイブされています。別のプロジェクトを選んでください。',
  ],
  sending_domain: [
    'product',
    '窓口の送信ドメインが未設定です。管理者に設定を依頼してください。',
  ],
  id_conflict: [
    'form',
    'このフォームは別の送信に使われました。受信箱で送信結果を確認してから、もう一度お試しください。',
  ],
  invalid_input: [
    'form',
    '送信に必要な情報が不足しています。プロジェクトと入力内容を確認して、もう一度お試しください。',
  ],
  operator_required: [
    'form',
    '運営者だけが会話を始められます。運営者としてログインし直してください。',
  ],
} as const satisfies Record<
  StartConversationError['reason'],
  readonly [keyof OpeningDraft | 'form', string]
>

export function newConversationPage(
  frame: ConsoleFrame,
  projects: Awaited<ReturnType<typeof openingProjects>>,
  draft: OpeningDraft,
  reason?: StartConversationError['reason'],
  remembered = false,
) {
  const title = '新しい会話'
  const [field, message] = reason ? errors[reason] : ['', '']
  return shell(
    title,
    <EditPage title={title} back={{ href: '/', label: '受信箱' }}>
      <NewConversation
        projects={projects}
        draft={draft}
        remembered={remembered}
        errorField={field}
        error={message}
      >
        <Textarea
          name="body"
          rows={8}
          required
          maxlength={131072}
          aria-invalid={field === 'body'}
        >
          {draft.body}
        </Textarea>
      </NewConversation>
    </EditPage>,
    frame,
  )
}
