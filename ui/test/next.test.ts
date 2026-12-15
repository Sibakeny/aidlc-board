import { describe, expect, it } from 'vitest'
import { inHand, nextStep, over, parked, type Known } from '../src/next'
import type { Progress } from '../src/types'
import { APPROVALS, APPROVALS_WITH_PLAN, PROGRESS, SETUP } from './sample'

const [NOW, OLDER] = PROGRESS
const NONE = { ...APPROVALS, approvals: [] }
const work = (changes: Partial<Progress>): Progress => ({ ...NOW, ...changes })
const ended = work({ current: { ...NOW.current, status: 'Completed' } })
/** What the page knows of a project with work in hand and nothing that waits, with some of it changed. */
const known = (changes: Partial<Known> = {}): Known => ({ setup: SETUP.chosen, records: PROGRESS, waiting: NONE, running: null, ...changes })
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
      detail: '「対話」で、AI-DLC が何か聞いていないかを見てください。聞いていなければ、続きを頼むと先へ進みます。',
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
    expect(said({ running: null })).toEqual(['none', '待ちなし', '今、あなたを待っているものはありません。', ['chat']])
  })

  it('is not said before the work is read, or without work before the set-up is', () => {
    expect(nextStep(known({ records: null }))).toBeNull()
    expect(nextStep(known({ records: [], setup: null }))).toBeNull()
    expect(said({ records: PROGRESS, setup: null })?.[1]).toBe('待ちなし') // work in hand says enough
  })

  it('is to get the tool, or to set AI-DLC up, where there is no work and no AI-DLC', () => {
    expect(said({ records: [], setup: SETUP.missing })).toEqual(['none', '準備', 'この機械に AI-DLC のツール（aidlc）がありません。', []])
    expect(said({ records: [], setup: SETUP.unread })).toEqual(['none', '準備', 'このプロジェクトに AI-DLC が入っているかどうかを読めませんでした。', []])
    expect(said({ records: [], setup: SETUP.absent })).toEqual(['you', 'あなたの番', 'まず、このプロジェクトに AI-DLC を入れます。', []])
  })

  it('is to write what to build, where AI-DLC is set up and no work is in hand', () => {
    const start = '下の「作りたいもの」に書いて、「AI-DLC を始める」を押してください。'
    expect(nextStep(known({ records: [], running: false }))).toEqual({ turn: 'you', mark: 'あなたの番', title: '作りたいものを書いて、AI-DLC を始めます。', detail: start, leads: [] })
    expect(said({ records: [{ ...NOW, active: false }], running: null })?.[2]).toBe('作りたいものを書いて、AI-DLC を始めます。') // work AI-DLC is not on
    expect(nextStep(known({ records: [ended, OLDER], running: false }))).toEqual({ turn: 'none', mark: '完了', title: 'この作業は終わりました。', detail: `次に作りたいものがあれば、${start}`, leads: [] })
  })

  it('is to wait where a chat is in a turn and no work is written yet: AI-DLC may have just begun', () => {
    expect(said({ records: [], running: true })).toEqual(['aidlc', 'AI-DLC の番', 'このプロジェクトのチャットが動いています。', ['chat']])
    expect(said({ records: [], running: true, setup: SETUP.absent })?.[1]).toBe('あなたの番') // without AI-DLC a chat at work is not AI-DLC
  })
})
