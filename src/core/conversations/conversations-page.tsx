import { navigation } from '../../ui/console-shell'
import { embeddingPage } from '../intakes/intake'
import { threadUrl } from './inbox-location'
import {
  nextThreadAction,
  threadTimeline,
  timelineChange,
  timelineLabel,
} from './timeline'
import { ReplyComposer } from '@/components/ReplyComposer'
import type { Child } from 'hono/jsx'
import { ActionMenu, Popover, ActionLink, Input } from '../../ui/controls'
import {
  DetailPage,
  FormSection,
  AttributeRow,
  ActionBar,
  Message,
  Notice,
} from '../../ui/patterns'
import { mailDocument, quotedReplyFold } from '../../ui/mail-page'
import { foldTrailingQuote } from './quoted-html'
import { splitQuotedReply } from './quoted-reply'
import {
  AttachmentList,
  MessageAuthor,
  MessageText,
  QuotedReply,
  StepLink,
  ThreadPanel,
  ThreadPanelTrigger,
  ThreadSubject,
  ThreadToolbar,
  ReplyArea,
  ThreadTimeline,
  ThreadActivity,
  TimelineEntry,
  TimelineFold,
  DraftReference,
  NextThreadStep,
} from '../../ui/thread-parts'
import {
  Delivery,
  channelIcon,
  attachmentIcon,
  LabelDot,
} from '../../ui/inbox-parts'
import { ContactAvatar } from '../../ui/operator-identity'
import { ProductMark } from '../../ui/product-mark'
import { adjacentOpen } from './inbox-location'
import { actorIdentity } from '../operators/identity-page'
import { actorSchema } from './state'
import type {
  ConsoleFrame,
  inboxMetadata,
  threadFiles,
} from './console-usecase'
import {
  shell,
  action,
  badge,
  noteLabel,
  stamp,
  selectedView,
  statuses,
} from './console-page'
import type { Result } from './inbox-page'
import type { pendingReplyUndos } from '../outbound/reply-usecase'
import { replySubject, senderLabel } from '../outbound/compose'
import {
  assignment,
  labelPicker,
  draftReview,
  threadNotice,
  replyUndoForm,
} from './thread-controls-page'
export { inboxPage } from './inbox-page'

export { shell } from './console-page'
type Names = ConsoleFrame['operators']
type Details = Result<'get'>
type Files = Awaited<ReturnType<typeof threadFiles>>
function deliveryNotice(held: boolean, failure: string | null) {
  if (held)
    return (
      <Notice kind="info">
        相手から新しいメッセージが届いたため、送信を止めました。下書きを確認してください。
      </Notice>
    )
  return failure ? <Notice kind="error">{failure}</Notice> : null
}
function message(
  m: Details['messages'][number],
  data: Details,
  files: Files,
  name: string,
  names: Names,
  now: number,
  held: boolean,
  schedule?: Child,
) {
  const c = data.conversation
  const draft = m.delivery === 'draft' || m.delivery === 'awaiting_approval'
  const canSend =
    c.kind === 'inquiry' &&
    (c.status.kind === 'open' || c.status.kind === 'pending')
  return (
    <Message
      kind={m.kind}
      entry={'message/' + m.id}
      revision={JSON.stringify([
        Boolean(m.body),
        Boolean(m.html),
        files.length,
        m.delivery,
        m.reason,
        held,
        Boolean(schedule),
        (draft || m.delivery === 'failed') && canSend,
        data.uncertain.includes(m.id),
      ])}
      header={
        <>
          <h2>{messageHeading(m.kind, name, c.contact)}</h2>
          {stamp(m.created_at, now)}
        </>
      }
    >
      <MessageAuthor id={'message-author-' + m.id}>
        {m.kind === 'inbound' ? (
          <code>{c.contact}</code>
        ) : (
          <span>{actorIdentity(m.actor, names, m.approval)}</span>
        )}
        {m.delivery && <Delivery state={m.delivery} />}
      </MessageAuthor>
      {m.body && (!draft || !canSend) && messageText(m.kind, m.body)}
      {m.html && (
        <>
          <iframe
            sandbox="allow-scripts"
            data-mail-frame=""
            title="HTML メール"
            src={'/mail/' + encodeURIComponent(m.id)}
          />
        </>
      )}
      {attachmentList(files)}
      {deliveryNotice(held, m.reason)}
      {schedule}
      {canSend &&
        m.delivery === 'failed' &&
        !data.uncertain.includes(m.id) &&
        action(
          'retry',
          '再送',
          <Input type="hidden" name="id" value={m.id} />,
          c.number,
        )}
      {draft && draftReview(m.id, c.number, m.body || '', canSend)}
    </Message>
  )
}
function messageHeading(
  kind: Details['messages'][number]['kind'],
  label: string,
  contact: string,
) {
  return kind === 'inbound' ? (
    <>
      <ContactAvatar name={label} email={contact} />
      相手 · {label}
    </>
  ) : kind === 'note' ? (
    noteLabel
  ) : (
    '返信'
  )
}

function changeSummary(
  event: Details['events'][number],
  names: Names,
  colors: ConsoleFrame['labelColors'],
) {
  const text = timelineChange(event, names)
  const name = timelineLabel(event)
  return name ? (
    <>
      <LabelDot label={name} colors={colors} />
      {text}
    </>
  ) : (
    text
  )
}
function attachmentList(files: Files) {
  if (!files.length) return null
  return (
    <AttachmentList>
      {files.map((f) => (
        <li>
          <a
            href={'/attachment?key=' + encodeURIComponent(f.key)}
            download={f.filename}
          >
            {attachmentIcon(f)} {f.filename}
          </a>
          {f.size !== undefined && <small>{fileSize(f.size)}</small>}
        </li>
      ))}
    </AttachmentList>
  )
}
function fileSize(bytes: number) {
  if (bytes < 1024) return bytes + ' B'
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB'
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB'
}
function changeStatus(number: number, event: string, label: string) {
  return action(
    'status',
    label,
    <Input type="hidden" name="event" value={event} />,
    number,
  )
}
function threadActions(c: Details['conversation'], snooze: Child) {
  if (c.kind !== 'inquiry') return null
  const state = c.status.kind
  return (
    <>
      {(state === 'open' || state === 'pending') &&
        changeStatus(c.number, 'closed', '完了にする')}
      {state === 'closed' && changeStatus(c.number, 'reopened', '再開する')}
      {state === 'spam' &&
        changeStatus(c.number, 'unmarked_spam', '迷惑メールを解除')}
      <ActionMenu id="thread-actions" label="その他の操作">
        {snooze}
        {state === 'pending' &&
          changeStatus(c.number, 'reopened', '未対応に戻す')}
        {state !== 'spam' &&
          changeStatus(c.number, 'marked_spam', '迷惑メールにする')}
      </ActionMenu>
    </>
  )
}
function statusPicker(c: Details['conversation']) {
  const current = c.status.kind
  if (c.kind !== 'inquiry') return badge(current)
  return (
    <Popover id="thread-status" label={badge(current)}>
      <p>現在の状態 · {badge(current)}</p>
      {(current === 'open' || current === 'pending') &&
        changeStatus(c.number, 'closed', '完了にする')}
      {(current === 'closed' || current === 'pending') &&
        changeStatus(c.number, 'reopened', '未対応に戻す')}
      {current === 'spam'
        ? changeStatus(c.number, 'unmarked_spam', '迷惑メールを解除')
        : changeStatus(c.number, 'marked_spam', '迷惑メールにする')}
    </Popover>
  )
}
const eventLabels: Record<string, string> = {
  conversation_opened: '会話を開始',
  message_received: 'メールを受信',
  reply_undone: '返信の送信を取り消し',
  reply_held: '相手から新しいメッセージが届いたため、送信を止めました。',
  reply_discarded: '下書きを破棄',
  reply_drafted: '下書きを作成',
  reply_queued: '返信を送信待ちに変更',
  reply_sent: '返信を送信',
  reply_failed: '返信の送信に失敗',
  reply_approved: '返信を承認',
  reply_retried: '返信を再送',
  status_changed: '状態を変更',
  assigned: '担当者を変更',
  label_changed: 'ラベルを変更',
  note_added: '内部メモを追加',
  reply_awaiting_approval: '下書きの承認を依頼',
  feedback_converted: '問い合わせに変更',
  feedback_reviewed: 'フィードバックの確認状況を変更',
  'issues.linked': '課題に紐づけ',
}
function eventActor(actor: string, names: Names) {
  try {
    const result = actorSchema.safeParse(JSON.parse(actor))
    return result.success ? actorIdentity(result.data, names) : '記録なし'
  } catch {
    return '記録なし'
  }
}
function pageAtIntake(events: Details['events']) {
  const intake = events.find((event) => event.kind === 'conversation_opened')
  if (!intake) return
  try {
    return embeddingPage(JSON.parse(intake.payload)?.sourcePage)
  } catch {
    return
  }
}
function threadContext(
  data: Details,
  panels: Child,
  productName: string,
  frame: ConsoleFrame,
) {
  const sourcePage = pageAtIntake(data.events)
  return (
    <ThreadPanel context={data.conversation.reference + ' · ' + productName}>
      {sourcePage && (
        <FormSection title="チャットを開いたページ">
          <p>{sourcePage}</p>
        </FormSection>
      )}
      {panels}
      <FormSection title="この相手の問い合わせ">
        {data.history.length ? (
          data.history.map((r) => (
            <p>
              <a data-context-link="" href={'/conversation/' + r.number}>
                <code>{r.reference}</code> {r.subject}
              </a>
            </p>
          ))
        ) : (
          <p>ほかの問い合わせはありません。</p>
        )}
      </FormSection>
    </ThreadPanel>
  )
}
function timelineView(
  data: Details,
  frame: ConsoleFrame,
  render: (m: Details['messages'][number]) => Child,
  pending: ReadonlySet<string>,
) {
  const rows = threadTimeline(data.messages, data.events)
  type Row = Exclude<(typeof rows)[number], { kind: 'fold' }>
  function entry(row: Row) {
    if (row.kind === 'message') {
      if (!pending.has(row.value.id)) return render(row.value)
      return (
        <DraftReference id={row.value.id}>
          {stamp(row.value.created_at, frame.now)}
        </DraftReference>
      )
    }
    const e = row.value
    return (
      <TimelineEntry id={e.id}>
        {eventActor(e.actor, frame.operators)}{' '}
        <span>
          {changeSummary(e, frame.operators, frame.labelColors) ??
            eventLabels[e.kind] ??
            e.kind}
        </span>{' '}
        {stamp(e.at, frame.now)}
      </TimelineEntry>
    )
  }
  return (
    <ThreadTimeline>
      {rows.map((row) =>
        row.kind === 'fold' ? (
          <TimelineFold count={row.count}>{row.items.map(entry)}</TimelineFold>
        ) : (
          entry(row)
        ),
      )}
    </ThreadTimeline>
  )
}
function inboxBackLink(search: string, email: string) {
  if (!search)
    return (
      <ActionLink href="/" variant="ghost">
        ← 受信箱
      </ActionLink>
    )
  const view = selectedView(
    Object.fromEntries(new URLSearchParams(search)),
    email,
  )
  return (
    <ActionLink href={'/?' + search} variant="ghost">
      ← {statuses[view] ?? '受信箱'}
    </ActionLink>
  )
}

function replyReceipt(
  query: ConsoleFrame['query'],
  number: number,
  holds: Awaited<ReturnType<typeof pendingReplyUndos>>,
) {
  const own = holds.find((hold) => hold.canManage)
  if (
    own &&
    (!query.notice ||
      ['reply', 'replyAndClose', 'approve'].includes(query.notice))
  )
    return replyUndoForm(number, own, true)
  return threadNotice(query.notice, number, query.undoId)
}

function threadAttributes(
  data: Details,
  frame: ConsoleFrame,
  productName: string,
) {
  const c = data.conversation
  const activity =
    data.messages.findLast((m) => m.delivery === 'failed') ??
    data.messages.findLast((m) => m.delivery === 'awaiting_approval') ??
    data.messages.at(-1)
  return (
    <AttributeRow>
      <code data-ticket-reference="">{c.reference}</code>
      <ProductMark
        product={{ id: c.product, name: productName }}
        size="heading"
      />
      {c.origin === 'operator' ? (
        <span>運営から始めた</span>
      ) : (
        channelIcon(c.origin)
      )}
      <div
        data-thread-part="status"
        data-version={c.kind + '/' + c.status.kind}
      >
        {statusPicker(c)}
      </div>
      <div
        data-thread-part="assignee"
        data-version={JSON.stringify(
          c.kind === 'inquiry' ? c.assignment : null,
        )}
      >
        {c.kind === 'inquiry' && assignment(c, frame)}
      </div>
      <div
        data-thread-part="labels"
        data-version={JSON.stringify([data.labels, frame.labels])}
      >
        {labelPicker(
          c.number,
          data.labels,
          frame.labels,
          frame.labelColors,
          frame.labelDirectory,
        )}
      </div>
      <div
        data-thread-part="activity"
        data-version={JSON.stringify([activity?.id, activity?.delivery])}
      >
        {activity && <ThreadActivity message={activity} />}
      </div>
    </AttributeRow>
  )
}

export function conversationPage(
  data: Details,
  panels: {
    related: Child
    snooze: Child
    canned: Child
    feedback: Child
    issueSuggestion?: Child
  },
  frame: ConsoleFrame,
  metadata: Awaited<ReturnType<typeof inboxMetadata>>,
  files: Files,
  articles: { title: string; url: string; excerpt?: string }[] = [],
  holds: Awaited<ReturnType<typeof pendingReplyUndos>> = [],
  offerToWrite = false,
  partial = false,
) {
  const c = data.conversation
  const reference = c.reference
  const schedules = new Map(
    holds.map((h) => [h.id, replyUndoForm(c.number, h)]),
  )
  const held = new Set(
    data.events
      .filter((e) => e.kind === 'reply_held')
      .map((e) => JSON.parse(e.payload).message),
  )
  const product = frame.products.find((p) => p.id === c.product)
  const sender = senderLabel(
    product?.senderName,
    product?.showOperator
      ? frame.operators.find((p) => p.email === frame.operator.email)
          ?.displayName
      : null,
  )
  const names = frame.operators
  const info = metadata.get(c.number)
  const reply = c.kind === 'inquiry' && c.status.kind !== 'spam'
  const { next, previous } = adjacentOpen(frame.openNumbers, c.number)
  const search = frame.query.inbox ?? ''
  const renderMessage = (m: Details['messages'][number]) =>
    message(
      m,
      data,
      files.filter((f) => f.message === m.id),
      info?.name || c.contact || '匿名',
      names,
      frame.now,
      m.delivery === 'draft' && held.has(m.id),
      schedules.get(m.id),
    )
  const drafts =
    reply && c.status.kind !== 'closed'
      ? data.messages.filter(
          (m) => m.delivery === 'draft' || m.delivery === 'awaiting_approval',
        )
      : []
  const main = (
    <DetailPage
      title={<ThreadSubject>{c.subject}</ThreadSubject>}
      contact={c.contact}
      toolbar={
        <ThreadToolbar>
          {inboxBackLink(search, frame.operator.email)}
          <ActionBar>
            <div
              data-thread-part="feedback"
              data-version={c.kind + '/' + c.status.kind}
            >
              {panels.feedback}
            </div>
            <a data-mobile-reply-link="" href="#reply-area">
              {reply ? '返信欄へ' : 'メモ欄へ'}
            </a>
            <ThreadPanelTrigger />
            <div
              data-thread-part="actions"
              data-version={c.kind + '/' + c.status.kind}
            >
              {threadActions(c, panels.snooze)}
            </div>
            <StepLink
              previous
              href={previous ? threadUrl(previous, search) : undefined}
            />
            <StepLink href={next ? threadUrl(next, search) : undefined} />
          </ActionBar>
        </ThreadToolbar>
      }
      attributes={threadAttributes(data, frame, info?.productName ?? c.product)}
      aside={threadContext(
        data,
        panels.related,
        product?.name ?? c.product,
        frame,
      )}
    >
      {panels.issueSuggestion}
      {timelineView(
        data,
        frame,
        renderMessage,
        new Set(drafts.map((m) => m.id)),
      )}
      <ReplyArea templates={panels.canned} noteOnly={!reply}>
        <NextThreadStep>
          {nextThreadAction(c.status.kind, data.messages, frame.now)}
        </NextThreadStep>
        {drafts.map(renderMessage)}
        <div data-thread-part="receipt">
          {replyReceipt(frame.query, c.number, holds)}
        </div>
        {offerToWrite && (
          <form
            id="reply-article-candidate"
            method="post"
            action="/actions/articles.suggest"
            hidden
          >
            <input type="hidden" name="number" value={c.number} />
            <input type="hidden" name="topic" value={c.subject} />
          </form>
        )}
        {!partial && (
          <ReplyComposer
            number={c.number}
            mailbox={sender ? sender + ' <' + c.mailbox + '>' : c.mailbox}
            contact={c.contact}
            noteOnly={!reply}
            closed={c.status.kind === 'closed'}
            subject={replySubject(c.subject, reference)}
            hasCanned={Boolean(panels.canned)}
            articles={articles}
            offerToWrite={offerToWrite}
          />
        )}
      </ReplyArea>
    </DetailPage>
  )
  if (partial)
    return (
      <html>
        <head>
          <title>
            {'(' + frame.counts.open + ') ' + c.subject + ' · Helpdesk'}
          </title>
        </head>
        <body
          data-thread-number={c.number}
          data-thread-closed={String(c.status.kind === 'closed')}
        >
          <aside id="navigation">{navigation(frame)}</aside>
          {main}
        </body>
      </html>
    )
  return shell(c.subject, main, frame)
}
// Only mail from the other side is folded; what operators wrote is shown as is.
function messageText(kind: string, body: string) {
  const reply =
    kind === 'inbound'
      ? splitQuotedReply(body)
      : ({ kind: 'whole', text: body } as const)
  return reply.kind === 'whole' ? (
    <MessageText>{reply.text}</MessageText>
  ) : (
    <>
      <MessageText>{reply.text}</MessageText>
      <QuotedReply>{reply.quote}</QuotedReply>
    </>
  )
}
export function htmlMailPage(html: string, nonce: string) {
  return mailDocument(foldTrailingQuote(html, quotedReplyFold), nonce)
}
