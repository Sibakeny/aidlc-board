// The person's chats on a project: starting AI-DLC in a new one from what the
// person wants to build, finding the ones there are, and answering in one.
//
// The words go to a chat of the person's, as their own message, and nowhere
// else: not to this app's backend, and so never into a command.

import type { AppApi, ChatLaunchOptions, HostSessionSendResult } from '@kirocrew/app-sdk'
import { ANSWER_WAY, outcome } from './approvals'

export const MAX_WISH_LENGTH = 4000
const BEGUN = 'aidlc-board:chat:'

/** One of the person's chats, as the dashboard's list of them tells it. */
export interface Chat {
  key: string
  /** The title the dashboard shows, or '' when the chat has none yet. */
  title: string
  /** A turn is going on. */
  running: boolean
  /** It waits on something only the dashboard's own chat page shows: a change to approve, a guide, a sign-in. A question card is not one: the embed draws it. */
  elsewhere: boolean
}

/** Sends a message to one of the person's chats, in their name, without leaving the page. */
export type Send = (key: string, message: string) => Promise<HostSessionSendResult>

/** How a start went, and the chat it went to. */
export interface Begun {
  key: string
  /**
   * `sent`: the wish is in the chat, and the page stays as it is.
   * `unsure`: nothing proves the wish arrived. The page stays.
   * `unsent`: the chat is there, empty: the wish did not get into it. The next start opens another.
   * `opened`: the dashboard's own chat page was asked to send it, so the dashboard moves there.
   * `draft`: the chat is not known to be on the folder, so the wish waits in the composer of the dashboard's chat page.
   */
  how: 'sent' | 'unsure' | 'unsent' | 'opened' | 'draft'
  /** Why the dashboard refused the wish, when it says. */
  reason?: string
}

export interface Chats {
  /**
   * Open a new chat on the project's folder and send the wish there, without
   * leaving the page where the dashboard lets a page send. The wish is sent only
   * to a chat known to be on that folder. `scope` is the scope the project has
   * chosen, which the message names.
   */
  begin(project: string, wish: string, scope?: string | null): Promise<Begun>
  /** The person's chats on the project's folder, the one that moved last first. */
  list(project: string): Promise<Chat[]>
  /** The chat this page began or answered in on the project last, when this browser remembers one. */
  begun(project: string): string | null
  /** Remember the chat as the one this page answered in last, so it is the one shown next. */
  answered(project: string, key: string): void
  /** Move the dashboard to the chat's own page. */
  open(key: string): void
}

/** What a chat is called on the page. */
export const chatName = (chat: Chat) => chat.title || '無題のチャット'

export { ANSWER_WAY }

/** The shape of a scope's name, as AI-DLC and this app's backend take it. */
const SCOPE = /^[a-z][a-z0-9-]{0,39}$/

/** The scope as the message may name it, or null: a name in any other shape is left out of the message. */
export function namedScope(scope: string | null | undefined): string | null {
  return typeof scope === 'string' && SCOPE.test(scope) ? scope : null
}

/**
 * The message that asks for AI-DLC, with the wish as the person wrote it, last.
 * It names the scope the project has chosen: a request in words does not get
 * the project's default scope by itself, AI-DLC proposes one instead.
 */
export function opening(wish: string, scope?: string | null): string {
  const plan = namedScope(scope)
  return `AI-DLC を始めてください。${plan ? `スコープは「${plan}」で進めてください。` : ''}${ANSWER_WAY}\n\n作りたいもの:\n\n${wish.trim()}`
}

/** A folder path without the slashes at its end, so `/work/demo/` and `/work/demo` are one folder. */
function folder(path: string): string {
  return path.replace(/[\\/]+$/, '') || path
}

/** When a chat last moved, in milliseconds, as far as its row says; 0 when it does not. */
function moved(row: Record<string, unknown>): number {
  for (const stamp of [row.last_activity_ts, row.created]) {
    const time = typeof stamp === 'number' ? stamp : typeof stamp === 'string' && stamp ? Number(stamp) || Date.parse(stamp) : 0
    // A time in seconds and one in milliseconds are told apart by their size.
    if (Number.isFinite(time) && time > 0) return time < 1e11 ? time * 1000 : time
  }
  return 0
}

export function chats(api: Pick<AppApi, 'get' | 'post'>, openChat: (options?: ChatLaunchOptions) => void, send?: Send): Chats {
  return {
    async begin(project, wish, scope) {
      const message = opening(wish, scope)
      // The dashboard's own route for a new chat. It checks the folder as it checks one the person picks.
      const chat = await api.post<{ key?: unknown; project?: unknown }>('/api/chat/slots', { project })
      if (typeof chat?.key !== 'string' || !chat.key) throw new Error('the dashboard did not open a chat')
      const key = chat.key
      // A dashboard that does not read `project` still gives the chat a folder: its own default.
      if (typeof chat.project !== 'string' || folder(chat.project) !== folder(project)) {
        openChat({ slotKey: key, message, autoSend: false })
        return { key, how: 'draft' }
      }
      const remember = () => {
        try {
          window.localStorage.setItem(BEGUN + folder(project), key)
        } catch {
          // Remembering which chat was begun here is a convenience; the chat is found in the list without it.
        }
      }
      if (!send) {
        // An older dashboard: only its own chat page can send, and it shows that page.
        remember()
        openChat({ slotKey: key, message })
        return { key, how: 'opened' }
      }
      // Sent at once, to the chat the dashboard has just said is on the folder, and never to a chat
      // opened by an earlier start: a send to a key whose chat is gone makes the dashboard open one
      // again under that key, on no folder.
      let came: ReturnType<typeof outcome>
      let reason: string | undefined
      try {
        const result = await send(key, message)
        came = outcome(result.status)
        reason = result.reason
      } catch {
        // Nothing says whether it left.
        came = 'unsure'
      }
      if (came === 'sent' || came === 'unsure') {
        remember()
        return { key, how: came }
      }
      return { key, how: 'unsent', ...(reason ? { reason } : {}) }
    },
    async list(project) {
      // The dashboard's own list of the person's chats. Each row names the folder its chat is on.
      const rows = await api.get<unknown>('/api/chat/slots')
      if (!Array.isArray(rows)) throw new Error('the dashboard gave no list of chats')
      const here = rows.filter(
        (row): row is Record<string, unknown> & { key: string } =>
          typeof row === 'object' && row !== null && typeof row.key === 'string' && row.key !== '' && typeof row.project === 'string' && folder(row.project) === folder(project),
      )
      return here
        .map((row, index) => ({ row, index, time: moved(row) }))
        .sort((a, b) => b.time - a.time || a.index - b.index)
        .map(({ row }) => ({
          key: row.key,
          title: typeof row.title === 'string' ? row.title : '',
          running: row.running === true,
          elsewhere: row.needs_full_chat === true,
        }))
    },
    begun(project) {
      try {
        return window.localStorage.getItem(BEGUN + folder(project))
      } catch {
        return null
      }
    },
    answered(project, key) {
      try {
        window.localStorage.setItem(BEGUN + folder(project), key)
      } catch {
        // As for a chat begun here: without the memory the chat is still in the list.
      }
    },
    open(key) {
      openChat({ slotKey: key })
    },
  }
}
