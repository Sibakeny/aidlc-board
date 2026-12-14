// A stand-in for what the Kiro Crew dashboard gives an app at run time:
// `@kirocrew/app-sdk` and `@kirocrew/app-sdk/ui`. Only what the app uses.

import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react'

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

export function ProjectPicker({ open, onSelect }: { open: boolean; onSelect: (path: string) => void }) {
  return open ? (
    <button type="button" onClick={() => onSelect('/work/picked')}>
      pick /work/picked
    </button>
  ) : null
}

export const Btn = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & { primary?: boolean; danger?: boolean; busy?: boolean }>(
  function Btn({ primary: _primary, danger: _danger, busy, type = 'button', onClick, ...rest }, ref) {
    // Like the dashboard's button: a busy one stays focusable and refuses its own press.
    return <button ref={ref} type={type} aria-busy={busy || undefined} aria-disabled={busy || undefined} onClick={busy ? undefined : onClick} {...rest} />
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
