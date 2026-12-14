// The parts of the Kiro Crew dashboard's SDK this app uses.
//
// The dashboard provides both modules at run time and serves their full
// declarations at /vendor/kirocrew-app-sdk.d.ts. These are the same shapes,
// cut down to what is imported here.

declare module '@kirocrew/app-sdk' {
  import type { ComponentType, RefObject } from 'react'

  export interface AppApi {
    get<T = unknown>(path: string, init?: RequestInit): Promise<T>
    post<T = unknown>(path: string, body?: unknown, init?: RequestInit): Promise<T>
  }

  /** An HTTP failure from AppApi; `body` is the unparsed response text. */
  export interface AppApiError extends Error {
    readonly status: number
    readonly body: string
  }

  export function useAppApi(): AppApi

  export interface ProjectPickerProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    onSelect: (path: string) => void
    anchorRef?: RefObject<HTMLElement | null>
    startPath?: string
  }

  export interface ChatLaunchOptions {
    /** An existing chat. Without it a new one is started. */
    slotKey?: string
    /** Sent as the person's message, unless `autoSend` is false: then it waits in the composer. */
    message?: string
    autoSend?: boolean
  }

  /** Moves the dashboard to the chat page. */
  export function useChatLauncher(): { openChat: (options?: ChatLaunchOptions) => void }

  /** Missing on a dashboard older than SDK level 7. */
  export const APP_SDK_LEVEL: number | undefined
  export const ProjectPicker: ComponentType<ProjectPickerProps> | undefined
}

declare module '@kirocrew/app-sdk/ui' {
  import type {
    ButtonHTMLAttributes,
    ForwardRefExoticComponent,
    HTMLAttributes,
    InputHTMLAttributes,
    NamedExoticComponent,
    ReactNode,
    RefAttributes,
  } from 'react'

  export const Btn: ForwardRefExoticComponent<
    ButtonHTMLAttributes<HTMLButtonElement> & { danger?: boolean; primary?: boolean; busy?: boolean } & RefAttributes<HTMLButtonElement>
  >
  export const Input: ForwardRefExoticComponent<InputHTMLAttributes<HTMLInputElement> & RefAttributes<HTMLInputElement>>
  export function Badge(
    props: { variant: 'ok' | 'err' | 'warn' | 'aim' | 'muted'; children: ReactNode } & Omit<HTMLAttributes<HTMLSpanElement>, 'children'>,
  ): JSX.Element
  export function PageHeader(props: { title: ReactNode; subtitle?: string; actions?: ReactNode }): JSX.Element
  /**
   * Draws Markdown through the dashboard's own sanitizer; raw HTML in the text is not run.
   * `readOnlyCode`: a code block can be copied, and has no button that runs it on this machine.
   */
  export const MarkdownRenderer: NamedExoticComponent<{ content: string; readOnlyCode?: boolean }>
}
