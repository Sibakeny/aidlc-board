import { describe, expect, it } from 'vitest'
import { inHand, nextStep, over, parked, type Known } from '../src/next'
import type { AnswersApproval, Progress } from '../src/types'
import { APPROVALS, APPROVALS_WITH_PLAN, PROGRESS, SETUP, WAITING } from './sample'

const [NOW, OLDER] = PROGRESS
const NONE = { ...APPROVALS, approvals: [] }
const work = (changes: Partial<Progress>): Progress => ({ ...NOW, ...changes })
const ended = work({ current: { ...NOW.current, status: 'Completed' } })
/** What the page knows of a project with work in hand and nothing that waits, with some of it changed. */
const known = (changes: Partial<Known> = {}): Known => ({ setup: SETUP.chosen, records: PROGRESS, waiting: NONE, running: null, told: false, started: false, ...changes })
const said = (changes: Partial<Known> = {}) => {
  const next = nextStep(known(changes))
  return next && [next.turn, next.mark, next.title, next.leads]
}

describe('the work in hand', () => {
  it('is the one AI-DLC is on, unless it is over', () => {
    expect(inHand(PROGRESS)).toBe(NOW)
    expect(inHand([ended, OLDER])).toBeNull()
    expect(inHand([{ ...NOW, active: false }, OLDER])).toBeNull()
    expect(inHand([])).toBeNull()
    expect(inHand(null)).toBeNull()
  })

  it('is over when completed or put away, and set aside only while it is not over', () => {
    expect([over(NOW), over(ended), over(work({ current: { ...NOW.current, status: 'Archived' } }))]).toEqual([false, true, true])
    expect([parked(NOW), parked(work({ parked: true })), parked({ ...ended, parked: true })]).toEqual([false, true, false])
  })
})

describe('the next thing', () => {
  it('is to answer what waits, whatever else is so', () => {
    expect(nextStep(known({ waiting: APPROVALS }))).toEqual({ turn: 'you', mark: 'あなたの番', title: '下の 1 件に答えてください。', detail: '答えると、AI-DLC が先へ進みます。', leads: [] })
    expect(said({ waiting: APPROVALS_WITH_PLAN })?.[2]).toBe('下の 2 件に、上から順に答えてください。')
    // A card can be answered while a chat is in a turn, before the work is read, and where the set-up could not be read.
    expect(said({ waiting: APPROVALS, running: true, records: null, setup: null })?.[1]).toBe('あなたの番')
  })

  it('names the step the stage\'s question file is at, where that file is the one thing that waits', () => {
    const open = WAITING.open.approvals[0] as AnswersApproval
    expect(nextStep(known({ waiting: WAITING.open, running: false }))).toEqual({
      turn: 'you',
      mark: 'あなたの番',
      title: '残りの質問 1 件に答えてください。',
      detail: '下の「質問を開く」から答えられます。',
      leads: [],
    })
    // Not that AI-DLC stands still and may be asked to go on: it waits for these answers.
    expect(said({ waiting: WAITING.open, running: false })?.[3]).toEqual([])
    expect(said({ waiting: { ...WAITING.open, approvals: [{ ...open, open: 3 }] } })?.[2]).toBe('残りの質問 3 件に答えてください。')
    expect(nextStep(known({ waiting: WAITING.answers }))).toEqual({ turn: 'you', mark: 'あなたの番', title: '下の 1 件を、AI-DLC に伝えてください。', detail: '伝えると、AI-DLC が先へ進みます。', leads: [] })
    // With something else beside it, the cards say which is which.
    expect(said({ waiting: { ...WAITING.answers, approvals: [...WAITING.answers.approvals, ...APPROVALS.approvals] } })?.[2]).toBe('下の 2 件に、上から順に答えてください。')
  })

  it('is to wait once the page sent a message and its turn goes on, though what it answered still waits in the records', () => {
    const reading = { turn: 'aidlc', mark: 'AI-DLC の番', title: '送りました。あとは AI-DLC が進めます。', detail: 'あなたの番になると、ここに出ます。', leads: ['chat'] }
    expect(nextStep(known({ waiting: APPROVALS, running: true, told: true }))).toEqual(reading)
    expect(nextStep(known({ records: null, setup: null, running: true, told: true }))).toEqual(reading) // a new chat was begun: nothing is written yet
    // Only while the turn is seen to go on.
    expect(said({ waiting: APPROVALS, running: false, told: true })?.[1]).toBe('あなたの番')
    expect(said({ waiting: APPROVALS, running: null, told: true })?.[1]).toBe('あなたの番')
  })

  it('is to wait while a chat of the project is in a turn', () => {
    expect(nextStep(known({ running: true }))).toEqual({ turn: 'aidlc', mark: 'AI-DLC の番', title: '今は、AI-DLC が進めています。', detail: 'あなたの番になると、ここに出ます。', leads: ['chat'] })
    // Also for work set aside: the person may have asked for it to go on, and AI-DLC has yet to take the mark away.
    expect(said({ running: true, records: [work({ parked: true })] })?.[1]).toBe('AI-DLC の番')
  })

  it('is to look at the chat and ask AI-DLC to go on, when the work stands still with nothing asked', () => {
    expect(nextStep(known({ running: false }))).toEqual({
      turn: 'you',
      mark: '止まっています',
      title: 'AI-DLC は今、動いていません。',
      detail: '「対話」で、何か聞かれていないかを見てください。聞かれていなければ、「続きを頼む」で先へ進みます。',
      leads: ['chat', 'continue'],
    })
  })

  it('is to ask AI-DLC to go on with work that was set aside', () => {
    for (const running of [false, null]) {
      expect(nextStep(known({ running, records: [work({ parked: true })] }))).toEqual({
        turn: 'you',
        mark: '止めてあります',
        title: 'この作業は、いったん止めてあります。',
        detail: '進んだところは残っています。続きを頼むと、そこから進みます。',
        leads: ['continue'],
      })
    }
  })

  it('claims nothing about AI-DLC where the chats could not be read', () => {
    expect(said({ running: null })).toEqual(['none', '待つものなし', '今、あなたを待っているものはありません。', ['chat']])
  })

  it('is not said before the work is read, or without work before the set-up is', () => {
    expect(nextStep(known({ records: null }))).toBeNull()
    expect(nextStep(known({ records: [], setup: null }))).toBeNull()
    expect(said({ records: PROGRESS, setup: null })?.[1]).toBe('待つものなし') // work in hand says enough
  })

  it('is to get the tool, or to set AI-DLC up, where there is no work and no AI-DLC', () => {
    expect(said({ records: [], setup: SETUP.missing })).toEqual(['none', '準備', 'この機械に AI-DLC のツール（aidlc）がありません。', []])
    expect(said({ records: [], setup: SETUP.unread })).toEqual(['none', '準備', 'このプロジェクトに AI-DLC が入っているかどうかを読めませんでした。', []])
    expect(said({ records: [], setup: SETUP.absent })).toEqual(['you', 'あなたの番', 'まず、このプロジェクトに AI-DLC を入れます。', []])
  })

  it('is to write what to build, where AI-DLC is set up and no work is in hand', () => {
    const start = '下の「作りたいもの」に書いて、「AI-DLC を始める」を押してください。'
    const little = '1 つの文でかまいません。くわしいことは、あとで AI-DLC が質問します。'
    // The line names the place; under it is what the line does not say.
    expect(nextStep(known({ records: [], running: false }))).toEqual({ turn: 'you', mark: 'あなたの番', title: '下の「作りたいもの」に書いて、AI-DLC を始めます。', detail: little, leads: [] })
    // No scope is chosen: the long box of settings does not have to be gone through first.
    expect(nextStep(known({ records: [], setup: SETUP.fresh }))?.detail).toBe(`${little}スコープは、決めなくても始められます。`)
    expect(nextStep(known({ records: [], setup: { ...SETUP.fresh, problems: ['flags'] } }))?.detail).toBe(little) // not read is not "not chosen"
    expect(said({ records: [{ ...NOW, active: false }], running: null })?.[2]).toBe('下の「作りたいもの」に書いて、AI-DLC を始めます。') // work AI-DLC is not on
    expect(nextStep(known({ records: [ended, OLDER], running: false }))).toEqual({ turn: 'none', mark: '完了', title: 'この作業は終わりました。', detail: `次に作りたいものがあれば、${start}`, leads: [] })
  })

  it('is to look at the chat new work was started in, where that chat stands still and no work is written yet', () => {
    const look = { turn: 'you', mark: '止まっています', title: '始めたチャットは今、動いていません。', detail: '「対話」で、何か聞かれていないかを見てください。記録ができると、ここに進みぐあいが出ます。', leads: ['chat'] }
    expect(nextStep(known({ records: [], running: false, started: true }))).toEqual(look)
    expect(nextStep(known({ records: [ended], running: false, started: true }))).toEqual(look)
    // A chat in a turn, one that could not be read, and work in hand are told of as before.
    expect(said({ records: [], running: true, started: true })?.[1]).toBe('AI-DLC の番')
    expect(said({ records: [], running: null, started: true })?.[1]).toBe('あなたの番')
    expect(said({ running: false, started: true })?.[2]).toBe('AI-DLC は今、動いていません。')
    expect(said({ records: [], running: false, started: true, setup: SETUP.absent })?.[2]).toBe('まず、このプロジェクトに AI-DLC を入れます。')
  })

  it('is to wait where a chat is in a turn and no work is written yet: AI-DLC may have just begun', () => {
    expect(said({ records: [], running: true })).toEqual(['aidlc', 'AI-DLC の番', 'このプロジェクトのチャットが動いています。', ['chat']])
    expect(said({ records: [], running: true, setup: SETUP.absent })?.[1]).toBe('あなたの番') // without AI-DLC a chat at work is not AI-DLC
  })
})
