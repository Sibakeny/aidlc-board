// What comes next for the person, in one line. The page says it at its top in
// every state the project can be in: whose move it is, and the one thing to do.

import type { Approvals, Progress, SetupState } from './types'

/** Whether the work is over. The state file still names the stage it ended on; nothing of the work is "now" any more. */
export function over(work: Progress): boolean {
  return work.current.status === 'Completed' || work.current.status === 'Archived'
}

/** Whether the work was set aside (AI-DLC's park): AI-DLC does nothing more with it until the person comes back to it. */
export function parked(work: Progress): boolean {
  return !over(work) && work.parked
}

/** The piece of work AI-DLC is on and has not ended; none when there is no such work. */
export function inHand(records: Progress[] | null): Progress | null {
  return records?.find((record) => record.active && !over(record)) ?? null
}

/** Whose move it is: the person's, AI-DLC's, or nobody's. */
export type Turn = 'you' | 'aidlc' | 'none'

/** What a button of the line does: shows the chat, or writes the message that asks AI-DLC to go on. */
export type Lead = 'chat' | 'continue'

export interface Next {
  turn: Turn
  /** Whose move it is, or how the work stands, in a few words. */
  mark: string
  title: string
  detail: string
  leads: Lead[]
}

export interface Known {
  /** How AI-DLC is set up in the project; null while that is read, or when it could not be. */
  setup: SetupState | null
  /** The project's pieces of work; null until they are read. */
  records: Progress[] | null
  /** What the work in hand waits for; null when nothing is known. */
  waiting: Approvals | null
  /** Whether a chat of the project is in a turn; null when that is not known. */
  running: boolean | null
}

/**
 * The next thing, from what the page has read. Null while too little is read to say.
 * What waits for the person comes first, then the work in hand, then how AI-DLC is set up:
 * a card on the page can be answered whatever else is so.
 */
export function nextStep({ setup, records, waiting, running }: Known): Next | null {
  const count = waiting?.approvals.length ?? 0
  if (count > 0) {
    return {
      turn: 'you',
      mark: 'あなたの番',
      title: count === 1 ? '下の 1 件に答えてください。' : `下の ${count} 件に、上から順に答えてください。`,
      detail: '答えると、AI-DLC が先へ進みます。',
      leads: [],
    }
  }
  if (records === null) return null
  const work = inHand(records)
  if (work) {
    // A chat in a turn comes before work set aside: asked to go on, AI-DLC is at work before it takes the mark away, and is not asked twice.
    if (running === true) {
      return { turn: 'aidlc', mark: 'AI-DLC の番', title: '今は、AI-DLC が進めています。', detail: 'あなたの番になると、ここに出ます。', leads: ['chat'] }
    }
    if (parked(work)) {
      return { turn: 'you', mark: '止めてあります', title: 'この作業は、いったん止めてあります。', detail: '進んだところは残っています。続きを頼むと、そこから進みます。', leads: ['continue'] }
    }
    if (running === false) {
      return {
        turn: 'you',
        mark: '止まっています',
        title: 'AI-DLC は今、動いていません。',
        detail: '「対話」で、AI-DLC が何か聞いていないかを見てください。聞いていなければ、続きを頼むと先へ進みます。',
        leads: ['chat', 'continue'],
      }
    }
    return { turn: 'none', mark: '待ちなし', title: '今、あなたを待っているものはありません。', detail: 'AI-DLC の動きは「対話」で見られます。', leads: ['chat'] }
  }
  if (!setup) return null
  if (!setup.cli.found) {
    return { turn: 'none', mark: '準備', title: 'この機械に AI-DLC のツール（aidlc）がありません。', detail: 'aidlc を入れてから、プロジェクトを選び直してください。', leads: [] }
  }
  if (setup.installed === null) {
    return { turn: 'none', mark: '準備', title: 'このプロジェクトに AI-DLC が入っているかどうかを読めませんでした。', detail: '少し待って、プロジェクトを選び直してください。', leads: [] }
  }
  if (!setup.installed) {
    return { turn: 'you', mark: 'あなたの番', title: 'まず、このプロジェクトに AI-DLC を入れます。', detail: '下で、使うツールを選んでください。書きこむ内容を見てから入れられます。', leads: [] }
  }
  if (running === true) {
    return { turn: 'aidlc', mark: 'AI-DLC の番', title: 'このプロジェクトのチャットが動いています。', detail: 'AI-DLC を始めたところなら、記録ができると、ここに進みぐあいが出ます。', leads: ['chat'] }
  }
  const start = '下の「作りたいもの」に書いて、「AI-DLC を始める」を押してください。'
  if (records.some((record) => record.active)) {
    return { turn: 'none', mark: '完了', title: 'この作業は終わりました。', detail: `次に作りたいものがあれば、${start}`, leads: [] }
  }
  return { turn: 'you', mark: 'あなたの番', title: '作りたいものを書いて、AI-DLC を始めます。', detail: start, leads: [] }
}
