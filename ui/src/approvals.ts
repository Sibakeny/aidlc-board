// The words a person sends to their chat to answer what AI-DLC waits for.
//
// AI-DLC takes an approval only as the person's own message in the chat where it
// asked. This page writes that message for them to read, change and send: each
// names the stage (and the unit) it answers, so in a chat that waits on something
// else it is not taken for an answer to that.

import type { Approval } from './types'

export const MAX_REPLY_LENGTH = 4000

/** One answer a person can give to an approval. */
export interface Reply {
  /** What the button says. */
  label: string
  /** The message as it is first written for the person. */
  words: string
  /** The message is not sent as it is: the person has to say what to change. */
  wordsNeeded: boolean
}

/** What tells one approval from another on the page. */
export function approvalId(approval: Approval): string {
  return approval.kind === 'gate' ? `gate:${approval.stage}:${approval.unit}` : `plan:${approval.stage}:${approval.units.join(',')}`
}

/** The answers to offer for an approval. A stage's gate takes AI-DLC's two; a code plan takes the ones AI-DLC wrote. */
export function replies(approval: Approval): Reply[] {
  if (approval.kind === 'gate') {
    const what = `「${approval.stage}」${approval.unit ? `（ユニット ${approval.unit}）` : ''}`
    return [
      { label: '承認する', words: `${what}を承認します（Approve）。`, wordsNeeded: false },
      { label: '直しを頼む', words: `${what}に直しをお願いします（Request Changes）。\n\n`, wordsNeeded: true },
    ]
  }
  const what = `コードの計画${approval.units.length ? `（${approval.units.join('、')}）` : ''}`
  return approval.choices.map((choice) => ({ label: choice, words: `${what}への答え: ${choice}`, wordsNeeded: false }))
}

/** Whether the message says more than what it was first written as. */
export function saysMore(message: string, reply: Reply): boolean {
  return message.trim() !== reply.words.trim()
}

export type Outcome = 'sent' | 'refused' | 'unsure' | 'failed'

/**
 * What the dashboard's word about a send comes to. Only `transport-error` proves the
 * message did not leave, so anything else that is not a plain yes or no is `unsure`:
 * sending again could say the same thing twice.
 */
export function outcome(status: string): Outcome {
  if (status === 'dispatched' || status === 'queued') return 'sent'
  if (status === 'refused') return 'refused'
  return status === 'transport-error' ? 'failed' : 'unsure'
}
