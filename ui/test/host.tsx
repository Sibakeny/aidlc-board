// A stand-in for what the Kiro Crew dashboard gives an app at run time:
// `@kirocrew/app-sdk` and `@kirocrew/app-sdk/ui`. Only what the app uses.

import { forwardRef, useLayoutEffect, type ButtonHTMLAttributes, type ReactNode } from 'react'

export const APP_SDK_LEVEL = 7

export interface FakeApi {
  get: (path: string) => Promise<unknown>
  post: (path: string, body?: unknown) => Promise<unknown>
}

let api: FakeApi | null = null

export function setApi(next: FakeApi | null): void {
  api = next
}

export function useAppApi(): FakeApi {
  if (!api) throw new Error('the test did not set an api')
  return api
}

/** What the dashboard says about the app. */
function appInfo() {
  return { name: 'aidlc-board', version: '9.8.7', permissions: { api: [], events: [] } }
}

/** A dashboard that has the hook, or one that lacks it. */
export let useAppInfo: typeof appInfo | undefined = appInfo

export function setAppInfo(there: boolean): void {
  useAppInfo = there ? appInfo : undefined
}

export interface Launch {
  slotKey?: string
  message?: string
  autoSend?: boolean
}

/** What the page asked the dashboard's chat to open, oldest first. */
export const launches: Launch[] = []

export function useChatLauncher(): { openChat: (options?: Launch) => void } {
  return { openChat: (options = {}) => void launches.push(options) }
}

export interface SendResult {
  status: string
  reason?: string
}

/** What the page sent to the person's chats through the dashboard, oldest first, with every argument it gave. */
export const sends: unknown[][] = []

/** The dashboard's side of a send, for a test to set: whether the app may send, and what a send comes to. */
export const hostSessions: { may: boolean; answer: (key: string, message: string) => SendResult | Promise<SendResult> } = {
  may: true,
  answer: () => ({ status: 'dispatched' }),
}

function sessions() {
  return {
    sessions: null, // the app does not ask for the list's paths
    can: { sessions: false, send: hostSessions.may, decide: false, create: false },
    send: async (...given: unknown[]): Promise<SendResult> => {
      sends.push(given)
      return hostSessions.answer(given[0] as string, given[1] as string)
    },
  }
}

/** A dashboard that has the hook, or an older one that lacks it. */
export let useHostSessions: typeof sessions | undefined = sessions

export function setHostSessions(there: boolean): void {
  useHostSessions = there ? sessions : undefined
}

export interface EmbedRead {
  at: number
  running: boolean
}

/** The chats the page has an embed for now, by key: what each was asked to hide, and a way to tell it a read landed. */
export const embeds = new Map<string, { hide: readonly string[]; read: (read: EmbedRead) => void; status: (state: 'opening' | 'shown' | 'failed' | 'gone') => void }>()

/** The real one draws the chat's transcript and message box. Here it says which chat it was given. */
export function ChatEmbed({
  slotKey,
  hide = [],
  onRead,
  onStatus,
}: {
  slotKey: string
  startAtBottom?: boolean
  hide?: readonly string[]
  composerMaxHeight?: number
  onRead?: (read: EmbedRead) => void
  onStatus?: (status: { state: 'opening' | 'shown' | 'failed' | 'gone' }) => void
}) {
  // Known from the moment it is on the page, so a test that sees it can speak to it.
  useLayoutEffect(() => {
    embeds.set(slotKey, { hide, read: (read) => onRead?.(read), status: (state) => onStatus?.({ state }) })
    return () => void embeds.delete(slotKey)
  })
  return <div data-chat-embed={slotKey} />
}

export function ProjectPicker({ open, onSelect }: { open: boolean; onSelect: (path: string) => void }) {
  return open ? (
    <button type="button" onClick={() => onSelect('/work/picked')}>
      pick /work/picked
    </button>
  ) : null
}

export const Btn = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & { primary?: boolean; danger?: boolean; busy?: boolean }>(
  function Btn({ primary, danger: _danger, busy, type = 'button', onClick, ...rest }, ref) {
    // Like the dashboard's button: a busy one stays focusable and refuses its own press. `data-primary` marks the one made to stand out.
    return <button ref={ref} type={type} data-primary={primary || undefined} aria-busy={busy || undefined} aria-disabled={busy || undefined} onClick={busy ? undefined : onClick} {...rest} />
  },
)

export function Badge({ variant, children }: { variant: string; children: ReactNode }) {
  return <span data-variant={variant}>{children}</span>
}

export function PageHeader({ title, subtitle, actions }: { title: ReactNode; subtitle?: string; actions?: ReactNode }) {
  return (
    <header>
      <h1>{title}</h1>
      {subtitle ? <p>{subtitle}</p> : null}
      {actions}
    </header>
  )
}

/** The real one draws Markdown through the dashboard's sanitizer, and gives a code block a Run button unless `readOnlyCode`. Here the text is shown as it is. */
export function MarkdownRenderer({ content, readOnlyCode }: { content: string; readOnlyCode?: boolean }) {
  return (
    <div data-markdown data-code={readOnlyCode ? 'copy-only' : 'runnable'}>
      {content}
    </div>
  )
}
