// The words a person sends to their chat to answer what AI-DLC waits for.
//
// AI-DLC takes an answer only as the person's own message in the chat where it
// asked. This page writes that message for them to read, change and send: each
// names what it answers, so in a chat that waits on something else it is not
// taken for an answer to that.

import type { Approval, AskedApproval, GateApproval, Way } from './types'
import { stageName } from './words'

export const MAX_REPLY_LENGTH = 4000

/** One answer a person can give to what waits. */
export interface Reply {
  /** What the button says. */
  label: string
  /** The message as it is first written for the person. */
  words: string
  /** The message is not sent as it is: the person has to say what to change. */
  wordsNeeded: boolean
  /** What to write into the message, when that is not what to change. */
  hint?: string
  /** Which chat the message is for, where not every chat of the project will do: said where there are chats to choose from. */
  where?: string
  /** What to do where no chat of the project will do: said whatever chats there are. */
  elsewhere?: Typed
}

/** A sentence with something to type in it. What is typed is shown as one piece: a line never ends inside it. */
export interface Typed {
  before: string
  typed: string
  after: string
}

/**
 * How questions are answered from this page: in AI-DLC's question files, which
 * the page writes. AI-DLC asks which way once for a piece of work, unless the
 * request has said already, and takes a change of way whenever the person says
 * so. The words in brackets are AI-DLC's own name for the way.
 */
export const ANSWER_WAY = "質問には、質問ファイルに直接書いて答えます（I'll edit the file）。"

/** What tells AI-DLC, which waits for such a word, that the answers are in the file. */
export const ANSWERS_WRITTEN = '質問ファイルに答えを書きました。ファイルの答えを読んで、続けてください（done）。'

/**
 * What asks AI-DLC to go on with the work in hand, where it stands still: set aside, or stopped with nothing asked.
 * AI-DLC reads where the work is from its own records, so the message says no more. It does not name the work:
 * among several pieces of work AI-DLC takes a name for a wish to change to that work, and stops there.
 * The words go on with the work only in a chat that ran AI-DLC for it: each chat keeps the work it is on,
 * and a chat that never ran AI-DLC takes them for plain talk.
 */
export const CONTINUE: Reply = {
  label: '続きを頼む',
  words: 'AI-DLC の続きをお願いします。',
  wordsNeeded: false,
  where: '送り先は、この作業で AI-DLC を動かしていたチャットにしてください。',
  elsewhere: { before: '新しいチャットで続けるときは、そこで「', typed: '/aidlc --resume', after: '」と打ちます。' },
}

/** AI-DLC's three ways to answer, by its own labels, in the page's words. The first is the one this page is made for. */
const WAYS: Array<{ choice: string; label: string; means: string }> = [
  { choice: "I'll edit the file", label: 'この画面で答える', means: '質問ファイルに直接書いて答えます' },
  { choice: 'Guide me', label: 'チャットで 1 問ずつ答える', means: 'チャットで 1 問ずつ聞いてください' },
  { choice: 'Chat', label: 'チャットで話して決める', means: 'チャットで話しながら決めます' },
]

/** The two answers to "do these answers look correct?", by AI-DLC's own labels. */
const LOOKS_CORRECT = 'Looks correct'
const REQUEST_CHANGES = 'Request changes'

const same = (one: string, other: string) => one.trim().replace(/’/g, "'").toLowerCase() === other.toLowerCase()

/** A stage in a message: the page's name for it with AI-DLC's own beside it, so that the person and AI-DLC both know which it is. */
export function staged(stage: string, unit = ''): string {
  const known = stageName(stage)
  return `「${known === stage ? stage : `${known}（${stage}）`}」${unit ? `（ユニット ${unit}）` : ''}`
}

/**
 * What to write when asking for changes at an approval of several stages, the first of which is `first`.
 * AI-DLC reads from the person's words which unit and stage to take again; with neither named, the change is to the first stage.
 * Under a document the page writes both into the message itself, which is the easier way: the hint names the button that leads there.
 */
export function togetherHint(first: string): string {
  return `どのユニットの、どの段階を、どう直すかを書き足してください。書けば、そこからやり直します。書かなければ、「${stageName(first)}」の直しになります。「文書を読む」で開いた文書の下で頼むと、ユニットと段階が文に入ります。`
}

/** The stages an approval of several is about, in the page's words, for the line under the heading. */
export function togetherLine(stages: string[]): string {
  return `承認も直しの頼みも、この ${stages.length} つの段階にまとめて効きます: ${stages.map((stage) => `「${stageName(stage)}」`).join('')}`
}

/** The stages one approval answers together, the gate's own among them; none when the approval is of its own stage only. */
export function together(gate: GateApproval): string[] {
  // A backend from before this was read says nothing: the gate is then of its own stage, as it was.
  return gate.together && gate.together.length > 1 ? gate.together : []
}

/** What tells one thing that waits from another on the page. */
export function approvalId(approval: Approval): string {
  switch (approval.kind) {
    case 'gate':
      return `gate:${approval.stage}:${approval.unit}`
    case 'plan':
      return `plan:${approval.stage}:${approval.units.join(',')}`
    case 'ask':
      // A question asked later is another question, though of the same stage and kind.
      return `ask:${approval.stage}:${approval.unit}:${approval.type}:${approval.asked}`
    case 'answers':
      return `answers:${approval.stage}:${approval.unit}`
    case 'chat':
      return `chat:${approval.type}:${approval.stage}`
  }
}

/** The message that tells AI-DLC the answers are written; it names the way first unless AI-DLC is known to use it already. */
export function told(way: Way | null): string {
  return way === 'file' ? ANSWERS_WRITTEN : `${ANSWER_WAY}${ANSWERS_WRITTEN}`
}

/** Whether the choices are only the letters or numbers of the choices in the question file. */
export function byLetter(choices: string[]): boolean {
  return choices.length > 0 && choices.every((choice) => /^[A-Za-z0-9]$/.test(choice.trim()))
}

/** The first line of AI-DLC's question, short enough to name it in an answer. */
function named(question: string): string {
  const line = question.trim().split('\n')[0].trim()
  return line.length > 60 ? `${line.slice(0, 60)}…` : line
}

function asked(approval: AskedApproval, way: Way | null): Reply[] {
  if (approval.type === 'answer-mode') {
    const known = WAYS.filter((one) => approval.choices.some((choice) => same(choice, one.choice))).map((one) => ({
      label: one.label,
      words: `質問への答え方: ${one.choice}（${one.means}）。`,
      wordsNeeded: false,
    }))
    const others = approval.choices.filter((choice) => !WAYS.some((one) => same(choice, one.choice)))
    return [...known, ...others.map((choice) => ({ label: choice, words: `質問への答え方: ${choice}`, wordsNeeded: false }))]
  }
  if (approval.type === 'summary-confirmation') {
    const what = `${staged(approval.stage, approval.unit)}の答えのまとめ`
    return approval.choices.map((choice) => {
      if (same(choice, LOOKS_CORRECT)) return { label: 'この答えで作る', words: `${what}: ${LOOKS_CORRECT}（この内容で作ってください）。`, wordsNeeded: false }
      if (same(choice, REQUEST_CHANGES)) return { label: '答えを直してもらう', words: `${what}: ${REQUEST_CHANGES}（直してほしいところ）:\n\n`, wordsNeeded: true }
      return { label: choice, words: `${what}: ${choice}`, wordsNeeded: false }
    })
  }
  const what = approval.question.trim() ? `「${named(approval.question)}」への答え` : `${staged(approval.stage)}の問いへの答え`
  const own: Reply = { label: '自分の言葉で答える', words: `${what}:\n\n`, wordsNeeded: true, hint: '答えを、文に書き足してください。' }
  // Letters say nothing without the question file's words: the answers are written there, and AI-DLC is told to read them.
  if (byLetter(approval.choices)) return [{ label: '「質問」に書いた答えを使ってもらう', words: told(way), wordsNeeded: false }, own]
  return [...approval.choices.map((choice) => ({ label: choice, words: `${what}: ${choice}`, wordsNeeded: false })), own]
}

/**
 * The answers to offer for what waits. A stage's gate takes AI-DLC's two; a code plan and a question
 * asked in the chat take the ones AI-DLC wrote; written answers take the word that they are written.
 * A question only the chat shows has none: it is answered there.
 */
export function replies(approval: Approval, way: Way | null = null): Reply[] {
  switch (approval.kind) {
    case 'gate': {
      // One approval of several stages names each of them: AI-DLC and the person both see what the answer covers.
      const all = together(approval).length > 0
      const what = all ? together(approval).map((stage) => staged(stage)).join('、') : staged(approval.stage, approval.unit)
      return [
        { label: '承認する', words: `${what}を${all ? 'まとめて' : ''}承認します（Approve）。`, wordsNeeded: false },
        { label: '直しを頼む', words: `${what}に直しをお願いします（Request Changes）。\n\n`, wordsNeeded: true, ...(all ? { hint: togetherHint(approval.stage) } : {}) },
      ]
    }
    case 'plan': {
      const what = `コードの計画${approval.units.length ? `（${approval.units.join('、')}）` : ''}`
      return approval.choices.map((choice) => ({ label: choice, words: `${what}への答え: ${choice}`, wordsNeeded: false }))
    }
    case 'ask':
      return asked(approval, way)
    case 'answers':
      // While an answer is still to be written there is nothing to tell AI-DLC.
      return approval.open > 0 ? [] : [{ label: '答え終えたと伝える', words: told(way), wordsNeeded: false }]
    case 'chat':
      return []
  }
}

/** What the card of a thing that waits is called. */
export function approvalTitle(approval: Approval): string {
  switch (approval.kind) {
    case 'gate':
      return together(approval).length > 0 ? `「${stageName(approval.stage)}」など ${together(approval).length} つの段階の承認` : `「${stageName(approval.stage)}」の承認`
    case 'plan':
      return 'コードの計画の承認'
    case 'ask':
      return approval.type === 'answer-mode' ? '質問への答え方' : approval.type === 'summary-confirmation' ? `「${stageName(approval.stage)}」の答えの確認` : 'AI-DLC からの問い'
    case 'answers':
      return approval.open > 0 ? `「${stageName(approval.stage)}」の質問` : `「${stageName(approval.stage)}」の質問に答え終えた`
    case 'chat':
      return 'チャットでの確認'
  }
}

/** Whether the message says more than what it was first written as. */
export function saysMore(message: string, reply: Reply): boolean {
  return message.trim() !== reply.words.trim()
}

export type Outcome = 'sent' | 'refused' | 'unsure' | 'failed'

/** A message went to this chat (`sent`), or may have (`unsure`): the page shows the chat. */
export type Answered = (key: string, came: 'sent' | 'unsure') => void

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
