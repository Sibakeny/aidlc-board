// Starting AI-DLC from what a person wants to build.
//
// The words go to a chat of the person's, as their own message, and nowhere
// else: not to this app's backend, and so never into a command.

import type { AppApi, ChatLaunchOptions } from '@kirocrew/app-sdk'

export const MAX_WISH_LENGTH = 4000

export interface Chats {
  /**
   * Open a new chat on the project's folder and send the wish there.
   * Resolves to `sent`, or to `draft` when the chat did not get the project:
   * the message then waits in the composer for the person to send.
   */
  begin(project: string, wish: string): Promise<'sent' | 'draft'>
}

/** The message that asks for AI-DLC, with the wish as the person wrote it. */
export function opening(wish: string): string {
  return `AI-DLC を始めてください。作りたいもの:\n\n${wish.trim()}`
}

export function chats(api: Pick<AppApi, 'post'>, openChat: (options?: ChatLaunchOptions) => void): Chats {
  return {
    async begin(project, wish) {
      // The dashboard's own route for a new chat. It checks the folder as it checks one the person picks.
      const chat = await api.post<{ key?: unknown; project?: unknown }>('/api/chat/slots', { project })
      if (typeof chat?.key !== 'string' || !chat.key) throw new Error('the dashboard did not open a chat')
      const onProject = typeof chat.project === 'string' && chat.project !== ''
      openChat({ slotKey: chat.key, message: opening(wish), ...(onProject ? {} : { autoSend: false }) })
      return onProject ? 'sent' : 'draft'
    },
  }
}
