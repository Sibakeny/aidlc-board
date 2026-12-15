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
  /** A message went from the page to a chat, and the turn it began has not been seen to end. */
  told: boolean
  /** The page started new work in a chat that is still there, and AI-DLC has not written a record of it. */
  started: boolean
}

/**
 * The next thing, from what the page has read. Null while too little is read to say.
 * A message the page just sent comes first, then what waits for the person, then the work in hand,
 * then how AI-DLC is set up: a card on the page can be answered whatever else is so.
 */
export function nextStep({ setup, records, waiting, running, told, started }: Known): Next | null {
  // The page sent a message, and its chat is in a turn. What waited for it is answered, though the records do not say so until the turn has ended.
  // The line does not say that AI-DLC is reading the message: sent while a turn went on, it is read once that turn is over.
  if (told && running === true) {
    return { turn: 'aidlc', mark: 'AI-DLC の番', title: '送りました。あとは AI-DLC が進めます。', detail: 'あなたの番になると、ここに出ます。', leads: ['chat'] }
  }
  const waits = waiting?.approvals ?? []
  const count = waits.length
  if (count > 0) {
    // The one thing that waits is the stage's question file: the line says which of its two steps is next. What the step leads to is said by the card under the line, once.
    const file = count === 1 && waits[0].kind === 'answers' ? waits[0] : null
    if (file) {
      return file.open > 0
        ? { turn: 'you', mark: 'あなたの番', title: `残りの質問 ${file.open} 件に答えてください。`, detail: '下の「質問を開く」から答えられます。', leads: [] }
        : { turn: 'you', mark: 'あなたの番', title: '下の 1 件を、AI-DLC に伝えてください。', detail: '伝えると、AI-DLC が先へ進みます。', leads: [] }
    }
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
        detail: '「対話」で、何か聞かれていないかを見てください。聞かれていなければ、「続きを頼む」で先へ進みます。',
        leads: ['chat', 'continue'],
      }
    }
    return { turn: 'none', mark: '待つものなし', title: '今、あなたを待っているものはありません。', detail: 'AI-DLC の動きは「対話」で見られます。', leads: ['chat'] }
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
  // Nothing on the page shows that start yet, and AI-DLC may have asked something in the chat: without this line the person would be told to start again.
  if (started && running === false) {
    return {
      turn: 'you',
      mark: '止まっています',
      title: '始めたチャットは今、動いていません。',
      detail: '「対話」で、何か聞かれていないかを見てください。記録ができると、ここに進みぐあいが出ます。',
      leads: ['chat'],
    }
  }
  const start = '下の「作りたいもの」に書いて、「AI-DLC を始める」を押してください。'
  if (records.some((record) => record.active)) {
    return { turn: 'none', mark: '完了', title: 'この作業は終わりました。', detail: `次に作りたいものがあれば、${start}`, leads: [] }
  }
  // The line names the place; under it comes what the person may not know: how little is needed to begin.
  const little = '1 つの文でかまいません。くわしいことは、あとで AI-DLC が質問します。'
  const unset = !setup.problems.includes('flags') && setup.scope.value === null
  return { turn: 'you', mark: 'あなたの番', title: '下の「作りたいもの」に書いて、AI-DLC を始めます。', detail: unset ? `${little}スコープは、決めなくても始められます。` : little, leads: [] }
}
