// The person's chats on a project: starting AI-DLC in a new one from what the
// person wants to build, finding the ones there are, and answering in one.
//
// The words go to a chat of the person's, as their own message, and nowhere
// else: not to this app's backend, and so never into a command.

import type { AppApi, ChatLaunchOptions } from '@kirocrew/app-sdk'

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

export interface Chats {
  /**
   * Open a new chat on the project's folder and send the wish there.
   * Resolves to `sent`, or to `draft` when the chat is not known to be on that
   * folder: the message then waits in the composer for the person to send.
   */
  begin(project: string, wish: string): Promise<'sent' | 'draft'>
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

/** The message that asks for AI-DLC, with the wish as the person wrote it. */
export function opening(wish: string): string {
  return `AI-DLC を始めてください。作りたいもの:\n\n${wish.trim()}`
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

export function chats(api: Pick<AppApi, 'get' | 'post'>, openChat: (options?: ChatLaunchOptions) => void): Chats {
  return {
    async begin(project, wish) {
      // The dashboard's own route for a new chat. It checks the folder as it checks one the person picks.
      const chat = await api.post<{ key?: unknown; project?: unknown }>('/api/chat/slots', { project })
      if (typeof chat?.key !== 'string' || !chat.key) throw new Error('the dashboard did not open a chat')
      // A dashboard that does not read `project` still gives the chat a folder: its own default.
      const onProject = typeof chat.project === 'string' && folder(chat.project) === folder(project)
      try {
        if (onProject) window.localStorage.setItem(BEGUN + folder(project), chat.key)
      } catch {
        // Remembering which chat was begun here is a convenience; the chat is found in the list without it.
      }
      openChat({ slotKey: chat.key, message: opening(wish), ...(onProject ? {} : { autoSend: false }) })
      return onProject ? 'sent' : 'draft'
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
