'use client'

import { createMemo, createSignal, onMount } from '@barefootjs/client'
import type { Child } from 'hono/jsx'
import { replySubject } from '../src/core/conversations/ticket-subject'
import {
  recentProjectsKeyPrefix,
  rememberedProject,
} from '../src/core/outbound/remembered-project'
import type {
  OpeningDraft,
  openingProjects,
} from '../src/core/outbound/new-conversation-usecase'

interface NewConversationProps {
  children: Child
  projects: Awaited<ReturnType<typeof openingProjects>>
  draft: OpeningDraft
  // True when the server only guessed the project, so the browser may replace it.
  remembered: boolean
  errorField: string
  error: string
}

export function NewConversation(props: NewConversationProps) {
  const [product, setProduct] = createSignal(props.draft.product)
  const [contact, setContact] = createSignal(props.draft.contact)
  const [contactName, setContactName] = createSignal(props.draft.contactName)
  const [subject, setSubject] = createSignal(props.draft.subject)
  const [body, setBody] = createSignal(props.draft.body)
  const [preview, setPreview] = createSignal(false)
  const [sending, setSending] = createSignal(false)
  const project = createMemo(() =>
    props.projects.find((p) => p.id === product()),
  )
  const recipient = createMemo(() =>
    contactName().trim()
      ? contactName().trim() + ' <' + contact().trim().toLowerCase() + '>'
      : contact().trim().toLowerCase(),
  )
  const title = createMemo(() =>
    replySubject(subject().trim(), (project()?.prefix ?? '') + '-…', true),
  )

  onMount(() => {
    // A page restored by Back/Forward keeps its disabled buttons otherwise.
    window.addEventListener('pageshow', (event) => {
      if (event.persisted) setSending(false)
    })
    if (!props.remembered) return
    const owner = document.querySelector(
      '[data-project-history]',
    ) as HTMLElement | null
    if (!owner?.dataset.projectHistory) return
    let stored: string | null = null
    try {
      stored = localStorage.getItem(
        recentProjectsKeyPrefix + owner.dataset.projectHistory,
      )
    } catch {}
    const id = rememberedProject(
      stored,
      props.projects.map((p) => p.id),
    )
    if (!id) return
    setProduct(id)
  })

  return (
    <form
      method="post"
      action="/new"
      data-layout="stack"
      data-gap="md"
      aria-busy={sending()}
      onSubmit={(event) => {
        if (sending()) event.preventDefault()
        else setSending(true)
      }}
    >
      <input type="hidden" name="id" value={props.draft.id} />
      <p
        className="banner-error"
        role="alert"
        hidden={props.errorField !== 'form'}
      >
        {props.error}
      </p>
      <label>
        プロジェクト
        <select
          name="product"
          required
          aria-invalid={props.errorField === 'product'}
          onChange={(event) => setProduct(event.target.value)}
        >
          <option value="" disabled selected={!product()}>
            プロジェクトを選択
          </option>
          {props.projects.map((p) => (
            <option key={p.id} value={p.id} selected={p.id === product()}>
              {p.name}
            </option>
          ))}
        </select>
        {props.errorField === 'product' && (
          <span className="field-error" role="alert">
            {props.error}
          </span>
        )}
      </label>
      <p hidden={props.projects.length > 0}>
        送信できる窓口がありません。管理者にプロジェクトの担当と窓口の設定を確認してください。
      </p>
      <p className="composer-addresses" hidden={!project()}>
        差出人: <code>{project()?.sender}</code>
      </p>
      <label>
        宛先のメールアドレス
        <input
          type="email"
          name="contact"
          required
          value={props.draft.contact}
          aria-invalid={props.errorField === 'contact'}
          onInput={(event) => setContact(event.target.value)}
        />
        {props.errorField === 'contact' && (
          <span className="field-error" role="alert">
            {props.error}
          </span>
        )}
      </label>
      <label>
        宛先の名前（任意）
        <input
          type="text"
          name="contactName"
          maxlength={200}
          value={props.draft.contactName}
          aria-invalid={props.errorField === 'contactName'}
          onInput={(event) => setContactName(event.target.value)}
        />
        {props.errorField === 'contactName' && (
          <span className="field-error" role="alert">
            {props.error}
          </span>
        )}
      </label>
      <label>
        件名
        <input
          type="text"
          name="subject"
          required
          maxlength={200}
          value={props.draft.subject}
          aria-invalid={props.errorField === 'subject'}
          onInput={(event) => setSubject(event.target.value)}
        />
        {props.errorField === 'subject' && (
          <span className="field-error" role="alert">
            {props.error}
          </span>
        )}
      </label>
      {/* Render the textarea on the server so hydration markers stay outside its value. */}
      <label
        onInput={(event) => {
          if (event.target instanceof HTMLTextAreaElement)
            setBody(event.target.value)
        }}
      >
        本文
        {props.children}
        {props.errorField === 'body' && (
          <span className="field-error" role="alert">
            {props.error}
          </span>
        )}
      </label>
      <p className="composer-addresses" hidden={!project()}>
        送信すると、宛先の1人との会話が始まります。送信を確定してから
        {project()?.delay}秒間は、会話画面で取り消せます。
      </p>
      <section
        className="settings-card reply-preview"
        aria-label="送信内容のプレビュー"
        hidden={!preview() || !project()}
      >
        <h2>送信内容のプレビュー</h2>
        <dl>
          <dt>差出人</dt>
          <dd>
            <code>{project()?.sender}</code>
          </dd>
          <dt>宛先</dt>
          <dd>
            <code>{recipient()}</code>
          </dd>
          <dt>件名</dt>
          <dd>{title()}</dd>
        </dl>
        <p className="composer-addresses">
          問い合わせ番号は送信時に決まります。
        </p>
        <pre className="message-body">{body().trim()}</pre>
      </section>
      <div data-layout="cluster" data-gap="sm">
        <a className="button-quiet" data-discard-draft="" href="/">
          キャンセル
        </a>
        <button
          className="button-quiet"
          type="button"
          aria-expanded={preview()}
          disabled={!project() || sending()}
          onClick={() => setPreview(!preview())}
        >
          {preview() ? '編集に戻る' : 'プレビュー'}
        </button>
        <button
          className="button-primary"
          type="submit"
          disabled={!project() || sending()}
        >
          {sending() ? '送信中…' : '送信'}
        </button>
      </div>
    </form>
  )
}
