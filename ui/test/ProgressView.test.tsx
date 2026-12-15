import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from '../src/App'
import { ProgressView } from '../src/ProgressView'
import { board, type Board } from '../src/api'
import type { Progress, Stage } from '../src/types'
import { setApi } from './host'
import { PROGRESS, SETUP } from './sample'

afterEach(() => {
  cleanup()
  setApi(null)
  window.localStorage.clear()
})

const PROJECT = '/work/demo'
const [NOW, OLDER] = PROGRESS

function refusal(status: number, error: string) {
  return Object.assign(new Error(`API ${status}`), { name: 'AppApiError', status, body: JSON.stringify({ error, message: error }) })
}

/** An answer the test sends when it chooses to. */
function later<T>() {
  let send!: (value: T) => void
  const promise = new Promise<T>((resolve) => {
    send = resolve
  })
  return { promise, send }
}

/**
 * The view on a backend that gives `answers`, one for each time it is asked; the last one from then on.
 * `again` tells the view that the work may have moved on, as the page does when its button at the top is pressed.
 */
function view(...answers: Array<Progress[] | Error | Promise<Progress[]>>) {
  let asked = 0
  const progress = vi.fn(async (_project: string) => {
    const answer = answers[Math.min(asked++, answers.length - 1)]
    if (answer instanceof Error) throw answer
    return answer
  })
  const onFound = vi.fn()
  const backend = { progress } as unknown as Board
  let turn = 0
  const drawn = render(<ProgressView project={PROJECT} board={backend} again={turn} onFound={onFound} />)
  const again = () => drawn.rerender(<ProgressView project={PROJECT} board={backend} again={++turn} onFound={onFound} />)
  return { progress, onFound, again, ...drawn }
}

const section = () => screen.findByRole('region', { name: '進みぐあい' })
const stage = (name: string) => screen.getByText(name, { selector: '.ab-stage-slug' }).closest('li') as HTMLElement
const badge = (within_: HTMLElement) => within_.querySelector('[data-variant]') as HTMLElement
/** The phases of the row of steps, and what is drawn of each: its name and standing, and its steps. */
const phases = () => [...screen.getByRole('list', { name: 'フェーズ' }).children] as HTMLElement[]
const head = (phase: HTMLElement) => phase.querySelector('.ab-steps-head') as HTMLElement
const steps = (within_: ParentNode = document) => [...within_.querySelectorAll('.ab-step')] as HTMLElement[]
const mark = (step: HTMLElement) => step.querySelector('.ab-step-dot')?.textContent
/** The phases the list of stages is drawn under. (The list itself, a `details`, is a group too.) */
const groups = (shown: HTMLElement) => within(shown.querySelector('details') as HTMLElement).getAllByRole('group')
/** A piece of work like the sample's, with some of it changed. */
const work = (changes: Partial<Progress>): Progress => ({ ...NOW, ...changes })
const staged = (name: string, changes: Partial<Stage>): Stage[] => NOW.stages.map((one) => (one.name === name ? { ...one, ...changes } : one))

describe('the row of steps', () => {
  it('has a step for each stage that is counted, under its phase, and none for a stage left out or skipped', async () => {
    view(PROGRESS)
    await section()
    expect(phases().map((phase) => steps(phase).length)).toEqual([0, 3, 8, 7, 0])
    expect(steps()).toHaveLength(NOW.counts.planned)
    expect(phases().map((phase) => phase.querySelector('ol')?.getAttribute('aria-label') ?? null)).toEqual([null, '構想の段階', '要件と設計の段階', '作るの段階', null])
    const said = steps().map((step) => step.textContent).join('|')
    for (const left of ['市場の調査', 'ラフなモックアップ', '記録の用意']) expect(said).not.toContain(left)
  })

  it('ticks the stages that are done, numbers the others, and keeps every name for a reader that cannot see', async () => {
    view(PROGRESS)
    await section()
    expect(steps().map(mark)).toEqual(['✓', '✓', '✓', '✓', '5', '6', '7', '8', '9', '10', '11', '12', '13', '14', '15', '16', '17', '18'])
    expect(steps().map((step) => step.dataset.step)).toEqual([...Array(4).fill('done'), 'now', ...Array(13).fill('todo')])
    expect(steps().every((step) => step.querySelector('.ab-step-dot')?.getAttribute('aria-hidden') === 'true')).toBe(true)
    const [first, , , , , next] = steps()
    expect([first.querySelector('.ab-hidden')?.textContent, first.title]).toEqual(['やりたいことの聞き取り（済み）', 'やりたいことの聞き取り（済み）'])
    expect([next.querySelector('.ab-hidden')?.textContent, next.title]).toEqual(['ユーザーストーリー（これから）', 'ユーザーストーリー（これから）'])
  })

  it('writes out the stage the work is on, with how it stands', async () => {
    view(PROGRESS)
    await section()
    const now = steps().filter((step) => step.getAttribute('aria-current') === 'step')
    expect(now).toHaveLength(1)
    expect(now[0].textContent).toBe('5要件の整理承認待ち')
    expect([badge(now[0]).textContent, badge(now[0]).dataset.variant]).toEqual(['承認待ち', 'warn'])
    expect(now[0].querySelector('.ab-hidden')).toBeNull() // the name is on the page
    expect(phases()[2].contains(now[0])).toBe(true)
  })

  it('moves on with the work', async () => {
    const stages = NOW.stages.map((one): Stage => (one.name === 'requirements-analysis' ? { ...one, state: 'completed' } : one.name === 'user-stories' ? { ...one, state: 'in-progress' } : one))
    view([work({ stages, current: { ...NOW.current, stage: 'user-stories', next: 'refined-mockups' }, counts: { planned: 18, completed: 5 } })])
    const shown = await section()
    expect(steps().map(mark).slice(0, 7)).toEqual(['✓', '✓', '✓', '✓', '✓', '6', '7'])
    expect(steps().find((step) => step.getAttribute('aria-current') === 'step')?.textContent).toBe('6ユーザーストーリー進行中')
    expect(shown.querySelector('[data-next]')?.textContent).toBe('次は「くわしい画面案」です。')
  })

  it('has a step for the stage the work is on also when that stage is not counted', async () => {
    const stages = NOW.stages.map((one): Stage => (one.name === 'state-init' ? { ...one, state: 'in-progress' } : one.phase === 'initialization' ? one : { ...one, state: one.state === 'skipped' ? 'skipped' : 'pending' }))
    view([work({ stages, current: { ...NOW.current, phase: 'initialization', stage: 'state-init', next: 'intent-capture' }, counts: { planned: 18, completed: 0 } })])
    await section()
    expect(phases().map((phase) => steps(phase).length)).toEqual([1, 3, 8, 7, 0])
    expect(steps(phases()[0])[0].textContent).toBe('•記録の用意進行中') // no number: it is not one of the 18
    expect(steps().slice(1).map(mark)).toEqual(Array.from({ length: 18 }, (_, index) => String(index + 1)))
  })

  it('marks no step when the file names no current stage, and shows the phases alone when it lists no stage', async () => {
    const first = view([work({ current: { ...NOW.current, stage: '' } })])
    await section()
    expect(steps().filter((step) => step.getAttribute('aria-current'))).toEqual([])
    expect(steps()).toHaveLength(18)
    first.unmount()

    view([work({ stages: [], counts: { planned: 0, completed: 0 } })])
    await section()
    expect(phases().map((phase) => head(phase).textContent)).toEqual(['準備済み', '構想済み', '要件と設計進行中', '作るこれから', '運用やらない'])
    expect(steps()).toEqual([])
  })

  it('draws names from the file as text', async () => {
    const name = '<img src=x onerror=alert(1)>'
    const stages: Stage[] = [{ phase: '<b>p</b>', name, state: 'in-progress', plan: 'execute' }]
    view([work({ stages, phases: [], current: { ...NOW.current, phase: '<b>p</b>', stage: name, next: '' }, counts: { planned: 1, completed: 0 } })])
    const shown = await section()
    expect(shown.querySelector('img, b')).toBeNull()
    expect(head(phases()[0]).textContent).toBe('<b>p</b>')
    expect(steps()[0].textContent).toBe(`1${name}進行中`)
  })
})

describe('work that was set aside', () => {
  const notice = (shown: HTMLElement) => shown.querySelector('[data-parked]')?.textContent

  it('says that it is set aside, that nothing is lost, and how to go on', async () => {
    view([work({ parked: true })])
    const shown = await section()
    // The sample's stage waits for approval: the answer to that is the one next step, and it moves the work on.
    expect(notice(shown)).toBe('この作業は、いったん止めてあります（AI-DLC の park）。進んだところは残っています。「あなたを待っているもの」で承認するか直しを頼むと、そこから続きます。')
    // Nothing is said to be going on: not in the sentence, the row of steps or the list.
    expect(shown.querySelector('[data-now]')?.textContent).toMatch(/^今は「要件の整理」/)
    expect(shown.querySelector('[data-now]')?.textContent).not.toContain('進めています')
    expect([...shown.querySelectorAll('[data-variant]')].map((one) => one.textContent)).not.toContain('進行中')
  })

  it('says of a stage in work that it is stopped', async () => {
    view([work({ parked: true, stages: staged('requirements-analysis', { state: 'in-progress' }) })])
    const shown = await section()
    expect(shown.querySelector('[data-now]')?.textContent).toBe('今は「要件の整理」を止めています。 次は「ユーザーストーリー」です。')
    expect(badge(steps().find((step) => step.dataset.step === 'now') as HTMLElement).textContent).toBe('止めています')
    expect(badge(stage('requirements-analysis')).textContent).toBe('止めています')
    expect(notice(shown)).toBe('この作業は、いったん止めてあります（AI-DLC の park）。進んだところは残っています。続けるときは、「対話」で「AI-DLC の続きをお願いします」と頼んでください。')
  })

  it('says nothing of it for work that goes on, is over, or comes from a backend that does not tell', async () => {
    const first = view([work({ parked: false })])
    expect(notice(await section())).toBeUndefined()
    first.unmount()
    const second = view([work({ parked: true, current: { ...NOW.current, status: 'Completed' } })])
    expect(notice(await section())).toBeUndefined()
    second.unmount()
    const { parked: _none, ...older } = NOW
    view([older as Progress])
    expect(notice(await section())).toBeUndefined()
  })
})

describe('work taken one unit at a time', () => {
  // AI-DLC keeps the current stage on the first of the per-unit stages, the next stage on the second, and the boxes of the later ones open.
  const BLOCK = ['functional-design', 'nfr-requirements', 'nfr-design', 'infrastructure-design', 'code-generation']
  const stages = NOW.stages.map((one): Stage => (one.phase !== 'construction' ? (one.state === 'skipped' || one.plan !== 'execute' ? one : { ...one, state: 'completed' }) : one.name === 'functional-design' ? { ...one, state: 'in-progress' } : one))
  const done = stages.filter((one) => one.state === 'completed' && one.phase !== 'initialization').length
  const walking = (unit: Progress['unit'], stage = unit?.stage ?? '') =>
    work({ stages, unit, walk: { stages: BLOCK, stage }, current: { ...NOW.current, phase: 'construction', stage: 'functional-design', next: 'nfr-requirements' }, counts: { planned: 18, completed: done } })

  it('draws those stages as one step, named after the stage the unit is on', async () => {
    view([walking({ name: 'u2-booking', stage: 'code-generation', state: 'in-progress' })])
    const shown = await section()
    const own = steps(phases()[3])
    expect(own.map((step) => step.dataset.step)).toEqual(['now', 'todo', 'todo']) // five stages, one step; then the two after them
    expect(own[0].textContent).toBe('12-16コードを書くu2-booking進行中') // the five numbers the step stands for
    expect(own[0].getAttribute('aria-current')).toBe('step')
    expect(own.slice(1).map(mark)).toEqual(['17', '18']) // the numbers after them stay those of the list
    expect(steps().filter((step) => step.getAttribute('aria-current'))).toHaveLength(1)
    expect(shown.querySelector('[data-now]')?.textContent).toBe('今は、ユニット「u2-booking」の「コードを書く」を進めています。')
  })

  it('says that the unit\'s stage is stopped when the work was set aside', async () => {
    view([{ ...walking({ name: 'u2-booking', stage: 'code-generation', state: 'in-progress' }), parked: true }])
    const shown = await section()
    expect(steps(phases()[3])[0].textContent).toBe('12-16コードを書くu2-booking止めています')
    expect(shown.querySelector('[data-now]')?.textContent).toBe('今は、ユニット「u2-booking」の「コードを書く」を止めています。')
    expect(shown.querySelector('[data-parked]')).not.toBeNull()
  })

  it('does not say what comes next from the file, whose line stays on the second of those stages', async () => {
    view([walking({ name: 'u2-booking', stage: 'code-generation', state: 'in-progress' })])
    expect((await section()).querySelector('[data-next]')).toBeNull()
  })

  it('marks in the list the stage the unit is on, and says of each of those stages that it is done by unit', async () => {
    view([walking({ name: 'u2-booking', stage: 'code-generation', state: 'in-progress' })])
    const shown = await section()
    expect([...shown.querySelectorAll('.ab-stage[aria-current="step"]')]).toEqual([stage('code-generation')])
    expect(BLOCK.map((name) => [badge(stage(name)).textContent, badge(stage(name)).dataset.variant])).toEqual(BLOCK.map(() => ['ユニットごと', 'aim']))
    expect(badge(stage('build-and-test')).textContent).toBe('これから')
    expect(shown.textContent).not.toContain('今のユニット') // the sentence names it
  })

  it('says that a unit is stopped', async () => {
    view([walking({ name: 'u2-booking', stage: 'nfr-requirements', state: 'paused' })])
    const shown = await section()
    expect(shown.querySelector('[data-now]')?.textContent).toBe('今は、ユニット「u2-booking」の「品質の要件」を止めています。')
    const now = steps(phases()[3])[0]
    expect([now.textContent, badge(now).dataset.variant]).toEqual(['12-16品質の要件u2-booking止めています', 'warn'])
  })

  it('claims no stage when the file names no unit, or a unit and no stage of those', async () => {
    // Between a unit's steps the work may wait for a person at the unit's checkpoint: the page does not say that it is going on.
    const first = view([walking(null)])
    const shown = await section()
    expect(shown.querySelector('[data-now]')?.textContent).toBe('今は、ユニットごとの段階の途中です。どのユニットのどこかは、この画面では分かりません。')
    // The box of the file's current stage says "in progress": it is not the unit's, and is not repeated.
    expect([steps(phases()[3])[0].textContent, badge(steps(phases()[3])[0]).dataset.variant]).toEqual(['12-16ユニットごとの段階途中', 'muted'])
    expect(shown.querySelector('.ab-stage[aria-current]')).toBeNull()
    expect(shown.querySelector('[data-next]')).toBeNull()
    first.unmount()

    view([walking({ name: 'u2-booking', stage: 'Something Else', state: 'in-progress' }, '')])
    const again = await section()
    expect(again.querySelector('[data-now]')?.textContent).toBe('今は、ユニット「u2-booking」の、ユニットごとの段階の途中です。')
    expect(steps(phases()[3])[0].textContent).toBe('12-16ユニットごとの段階u2-booking途中')
    expect(again.textContent).not.toContain('今のユニット') // the sentence names it
  })

  it('says that the stage whose box says so waits for approval, or is put right, and claims no more', async () => {
    // Once every unit is through, AI-DLC may ask for one approval of all those stages, on the first, or of that one alone: the box does not say which.
    for (const [state, sentence, words] of [
      ['awaiting-approval', '今は、ユニットごとの段階「機能の設計」の承認を待っています。', '承認待ち'],
      ['revising', '今は、ユニットごとの段階「機能の設計」を直しています。', '直し中'],
    ] as const) {
      const waiting = walking(null)
      const drawn = view([{ ...waiting, stages: waiting.stages.map((one) => (one.name === 'functional-design' ? { ...one, state } : one)) }])
      const shown = await section()
      expect(shown.querySelector('[data-now]')?.textContent).toBe(sentence)
      const now = steps(phases()[3])[0]
      expect([now.textContent, badge(now).dataset.variant]).toEqual([`12-16機能の設計${words}`, 'warn'])
      // The list shows the box that asks, and marks it: the card under the progress names that stage.
      expect([...shown.querySelectorAll('.ab-stage[aria-current="step"]')]).toEqual([stage('functional-design')])
      expect(BLOCK.map((name) => badge(stage(name)).textContent)).toEqual([words, 'ユニットごと', 'ユニットごと', 'ユニットごと', 'ユニットごと'])
      // Every unit may be through by then: the list does not say that it cannot tell which are.
      expect(shown.querySelector('[data-by-unit]')?.textContent).toBe('番号 12-16 の段階は、ユニットごとに順に通ります。')
      expect(shown.querySelector('[data-next]')).toBeNull()
      expect(shown.textContent).not.toContain('今のユニット')
      drawn.unmount()
    }
  })

  it('names the unit of the file beside a stage that asks, without saying the asking is about that unit', async () => {
    const waiting = walking({ name: 'u2-booking', stage: 'functional-design', state: 'in-progress' })
    view([{ ...waiting, stages: waiting.stages.map((one) => (one.name === 'functional-design' ? { ...one, state: 'awaiting-approval' as const } : one)) }])
    const shown = await section()
    expect(shown.querySelector('[data-now]')?.textContent).toBe('今は、ユニットごとの段階「機能の設計」の承認を待っています。')
    expect(steps(phases()[3])[0].textContent).toBe('12-16機能の設計承認待ち')
    // Put right after a change was asked for, a unit is at a stage of its own again: the file's unit and its stage are both said.
    expect([...shown.querySelectorAll('p')].map((one) => one.textContent)).toContain('今のユニット: u2-booking（機能の設計）')
  })

  it('says the same of a single stage the work came back to', async () => {
    const back = stages.map((one): Stage => (BLOCK.includes(one.name) ? { ...one, state: one.name === 'code-generation' ? 'revising' : 'completed' } : one))
    view([work({ stages: back, unit: null, walk: { stages: ['code-generation'], stage: '' }, current: { ...NOW.current, phase: 'construction', stage: 'code-generation', next: 'build-and-test' }, counts: { planned: 18, completed: done + 4 } })])
    const shown = await section()
    expect(shown.querySelector('[data-now]')?.textContent).toBe('今は、ユニットごとの段階「コードを書く」を直しています。')
    expect(steps(phases()[3])[4].textContent).toBe('16コードを書く直し中')
    expect(shown.querySelector('[data-by-unit]')?.textContent).toBe('番号 16 の段階は、ユニットごとに通ります。')
  })

  it('says in the list, once, that those stages are gone through by unit', async () => {
    const first = view([walking({ name: 'u2-booking', stage: 'code-generation', state: 'in-progress' })])
    const shown = await section()
    const notes = [...shown.querySelectorAll('[data-by-unit]')]
    expect(notes.map((note) => note.textContent)).toEqual(['番号 12-16 の段階は、ユニットごとに順に通ります。どのユニットが済んだかは、この画面では分かりません。'])
    expect(groups(shown)[3].contains(notes[0])).toBe(true)
    first.unmount()

    view(PROGRESS)
    expect((await section()).querySelector('[data-by-unit]')).toBeNull()
  })

  it('goes through one stage only when the work came back to it, the done ones staying done', async () => {
    const back = stages.map((one): Stage => (BLOCK.includes(one.name) ? { ...one, state: one.name === 'code-generation' ? 'in-progress' : 'completed' } : one))
    view([work({ stages: back, unit: null, walk: { stages: ['code-generation'], stage: '' }, current: { ...NOW.current, phase: 'construction', stage: 'code-generation', next: 'build-and-test' }, counts: { planned: 18, completed: done + 4 } })])
    const shown = await section()
    const own = steps(phases()[3])
    expect(own.map((step) => step.dataset.step)).toEqual(['done', 'done', 'done', 'done', 'now', 'todo', 'todo'])
    expect(own[4].textContent).toBe('16コードを書く途中')
    expect(shown.querySelector('[data-by-unit]')?.textContent).toBe('番号 16 の段階は、ユニットごとに通ります。どのユニットが済んだかは、この画面では分かりません。')
    expect(badge(stage('functional-design')).textContent).toBe('済み')
  })

  it('draws the stages one by one again before and after them, and once the work is over', async () => {
    const first = view([work({ walk: null })])
    await section()
    expect(steps(phases()[3]).map(mark)).toEqual(['12', '13', '14', '15', '16', '17', '18'])
    first.unmount()

    view([{ ...walking({ name: 'u2-booking', stage: 'code-generation', state: 'in-progress' }), current: { ...NOW.current, phase: 'construction', stage: 'functional-design', next: 'nfr-requirements', status: 'Completed' } }])
    const shown = await section()
    expect(steps(phases()[3])).toHaveLength(7)
    expect(shown.querySelector('.ab-step[aria-current], .ab-stage[aria-current]')).toBeNull()
    expect(badge(stage('code-generation')).textContent).toBe('これから')
  })

  it('draws the stages one by one for an answer that says nothing about it', async () => {
    const { walk: _none, ...older } = NOW
    view([older as Progress])
    const shown = await section()
    expect(steps(phases()[3]).map(mark)).toEqual(['12', '13', '14', '15', '16', '17', '18'])
    expect(shown.querySelector('[data-next]')?.textContent).toBe('次は「ユーザーストーリー」です。')
    expect(shown.querySelector('[data-by-unit]')).toBeNull()
  })

  it('draws the names of the unit and its stage as text', async () => {
    const name = '<img src=x onerror=alert(1)>'
    view([walking({ name, stage: 'code-generation', state: 'in-progress' })])
    const shown = await section()
    expect(shown.querySelector('img')).toBeNull()
    expect(steps(phases()[3])[0].textContent).toContain(name)
  })
})

describe('the numbers of the stages', () => {
  const numbers = (shown: HTMLElement) => new Map([...shown.querySelectorAll('.ab-stage')].map((row) => [row.querySelector('.ab-stage-slug')?.textContent ?? row.querySelector('.ab-stage-name')?.textContent, row.querySelector('.ab-stage-number')?.textContent]))

  it('are the same in the list as in the row of steps, and a stage that is not counted has none', async () => {
    view(PROGRESS)
    const listed = numbers(await section())
    expect([...listed.values()].filter(Boolean)).toEqual(Array.from({ length: 18 }, (_, index) => String(index + 1)))
    // The step in hand is the fifth of the row, and so it is in the list; the one after it is the sixth in both.
    expect([listed.get('requirements-analysis'), listed.get('user-stories')]).toEqual(['5', '6'])
    expect(steps().map(mark).slice(4, 6)).toEqual(['5', '6'])
    expect([listed.get('state-init'), listed.get('market-research')]).toEqual(['', ''])
  })

  it('count a stage that is done by the place it has, though its step shows a tick', async () => {
    view(PROGRESS)
    const listed = numbers(await section())
    expect([listed.get('intent-capture'), mark(steps()[0])]).toEqual(['1', '✓'])
  })
})

describe('the stage that comes next', () => {
  it('is named after what the work is doing now', async () => {
    view(PROGRESS)
    expect((await section()).querySelector('[data-next]')?.textContent).toBe('次は「ユーザーストーリー」です。')
  })

  it('is not named when the file names none of the stages, the same stage, or the work is over', async () => {
    for (const current of [
      { ...NOW.current, next: '' },
      { ...NOW.current, next: 'none' },
      { ...NOW.current, next: NOW.current.stage },
      { ...NOW.current, status: 'Completed' },
      { ...NOW.current, status: 'Archived' },
      { ...NOW.current, stage: '' },
    ]) {
      const drawn = view([work({ current })])
      await section()
      expect(document.querySelector('[data-next]')).toBeNull()
      drawn.unmount()
    }
  })
})

describe('how far the work has come', () => {
  it('says what is being built, how much of it is done and what it waits for', async () => {
    view(PROGRESS)
    const shown = await section()
    expect(within(shown).getByRole('heading', { name: '社内の備品を予約できる小さな Web アプリ' })).toBeTruthy()
    expect(shown.textContent).toContain('やる段階 18 のうち 4 が済み')
    const bar = within(shown).getByRole('progressbar', { name: '済んだ段階' }) as HTMLProgressElement
    expect([bar.value, bar.max]).toEqual([4, 18])
    expect(shown.querySelector('[data-now]')?.textContent).toBe('今は「要件の整理」の承認を待っています。 次は「ユーザーストーリー」です。')
    expect(within(shown).getByText('mvp').dataset.variant).toBe('muted')
    expect(shown.querySelector('time')?.getAttribute('datetime')).toBe('2026-12-02T03:04:05Z')
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('shows each phase with how it stands, and marks the one the work is in', async () => {
    view(PROGRESS)
    await section()
    expect(phases().map((phase) => head(phase).textContent)).toEqual(['準備済み', '構想済み', '要件と設計進行中', '作るこれから', '運用やらない'])
    // The marks under a phase say how it stands: the words are on the page only for a phase without marks, and for a reader that cannot see.
    expect(phases().map((phase) => head(phase).querySelector('span')?.className)).toEqual(['ab-steps-status', 'ab-hidden', 'ab-hidden', 'ab-hidden', 'ab-steps-status'])
    expect(phases().every((phase) => head(phase).querySelector('[data-variant]') === null)).toBe(true)
    expect(phases().map((phase) => phase.getAttribute('aria-current'))).toEqual([null, null, 'step', null, null])
  })

  it('marks nothing as the place the work is at once the work is over', async () => {
    for (const status of ['Completed', 'Archived']) {
      const drawn = view([work({ current: { ...NOW.current, status } })])
      await section()
      expect(steps().map((step) => step.dataset.step)).toEqual([...Array(4).fill('done'), ...Array(14).fill('todo')])
      expect(document.querySelector('.ab-step-now, .ab-step[aria-current], .ab-steps-phase[aria-current], .ab-stage[aria-current]')).toBeNull()
      expect(steps().map(mark).slice(3, 6)).toEqual(['✓', '5', '6']) // the stage it ended on is a step like the others
      drawn.unmount()
    }
  })

  it('tells the stages the work runs from the ones it leaves out', async () => {
    view(PROGRESS)
    const shown = await section()
    expect(shown.querySelector('summary')?.textContent).toBe('段階の一覧（やる 18・やらない 11・飛ばした 1・準備 3）')
    expect(shown.querySelectorAll('.ab-stage')).toHaveLength(33)

    const told = (name: string) => [badge(stage(name)).textContent, badge(stage(name)).dataset.variant, stage(name).dataset.kind]
    expect(told('state-init')).toEqual(['済み', 'ok', 'setup']) // done when the work was created; not counted
    expect(told('intent-capture')).toEqual(['済み', 'ok', 'run'])
    expect(told('market-research')).toEqual(['やらない', 'muted', 'left']) // the plan leaves it out
    expect(told('rough-mockups')).toEqual(['飛ばした', 'muted', 'skipped']) // planned, then skipped on the way
    expect(told('requirements-analysis')).toEqual(['承認待ち', 'warn', 'run'])
    expect(told('user-stories')).toEqual(['これから', 'muted', 'run'])
    expect(told('deployment-pipeline')).toEqual(['やらない', 'muted', 'left'])
  })

  it('counts a stage the way the backend does', async () => {
    // The page's own sorting of the stages is only for the list; the numbers it says are the backend's.
    view(PROGRESS)
    const shown = await section()
    const of = (kind: string) => [...shown.querySelectorAll('.ab-stage')].filter((item) => (item as HTMLElement).dataset.kind === kind)
    expect(of('run')).toHaveLength(NOW.counts.planned)
    expect(of('run').filter((item) => badge(item as HTMLElement).textContent === '済み')).toHaveLength(NOW.counts.completed)
    expect(of('run').length + of('left').length + of('skipped').length + of('setup').length).toBe(33)
  })

  it('counts a stage that is done though the plan dropped it, and none whose plan it cannot read', async () => {
    const stages: Stage[] = [
      { phase: 'ideation', name: 'intent-capture', state: 'completed', plan: 'skip' },
      { phase: 'ideation', name: 'feasibility', state: 'skipped', plan: 'skip' },
      { phase: 'ideation', name: 'scope-definition', state: 'in-progress', plan: '' },
    ]
    view([work({ stages, counts: { planned: 1, completed: 1 } })])
    const shown = await section()
    expect(shown.querySelector('summary')?.textContent).toBe('段階の一覧（やる 1・やらない 0・飛ばした 1）')
    expect(['intent-capture', 'feasibility', 'scope-definition'].map((name) => stage(name).dataset.kind)).toEqual(['run', 'skipped', 'unread'])
    expect(badge(stage('scope-definition')).textContent).toBe('進行中')
  })

  it('lists the stages under their phases, in the file\'s order, and marks the current one', async () => {
    view(PROGRESS)
    const shown = await section()
    const phases = groups(shown)
    expect(phases.map((group) => group.getAttribute('aria-label'))).toEqual(['準備', '構想', '要件と設計', '作る', '運用'])
    expect(phases.map((group) => within(group).getAllByRole('listitem').length)).toEqual([3, 7, 9, 7, 7])
    expect(within(phases[1]).getAllByRole('listitem')[0].textContent).toBe('1やりたいことの聞き取りintent-capture済み')

    const current = [...shown.querySelectorAll('.ab-stage[aria-current="step"]')]
    expect(current).toEqual([stage('requirements-analysis')])
  })

  it('says a stage is being worked on, or being put right', async () => {
    const first = view([work({ stages: staged('requirements-analysis', { state: 'in-progress' }) })])
    expect((await section()).querySelector('[data-now]')?.textContent).toBe('今は「要件の整理」を進めています。 次は「ユーザーストーリー」です。')
    expect([badge(stage('requirements-analysis')).textContent, badge(stage('requirements-analysis')).dataset.variant]).toEqual(['進行中', 'aim'])
    first.unmount()

    view([work({ stages: staged('requirements-analysis', { state: 'revising' }) })])
    expect((await section()).querySelector('[data-now]')?.textContent).toBe('今は「要件の整理」を直しています。 次は「ユーザーストーリー」です。')
    expect([badge(stage('requirements-analysis')).textContent, badge(stage('requirements-analysis')).dataset.variant]).toEqual(['直し中', 'warn'])
  })

  it('claims no more than the file says about the current stage', async () => {
    // The status line names a stage the list has as not started: the page only names it.
    const first = view([work({ current: { ...NOW.current, stage: 'user-stories' } })])
    expect((await section()).querySelector('[data-now]')?.textContent).toBe('今の段階は「ユーザーストーリー」です。')
    first.unmount()

    const second = view([work({ current: { ...NOW.current, stage: '' } })])
    expect((await section()).querySelector('[data-now]')).toBeNull()
    expect(document.querySelector('.ab-stage[aria-current]')).toBeNull()
    second.unmount()

    view([work({ current: { ...NOW.current, status: 'Archived' } })])
    expect((await section()).querySelector('[data-now]')?.textContent).toBe('この作業は、しまってあります。')
  })

  it('shows a name it has no words for as the file has it', async () => {
    const stages: Stage[] = [
      { phase: 'inception', name: 'requirements-analysis', state: 'completed', plan: 'execute' },
      { phase: 'rollout', name: 'canary-watch', state: 'pending', plan: '' },
    ]
    view([work({ stages, phases: [{ name: 'rollout', status: '' }], counts: { planned: 1, completed: 1 }, current: { ...NOW.current, phase: 'rollout', stage: 'canary-watch' } })])
    const shown = await section()
    expect(groups(shown).map((group) => group.getAttribute('aria-label'))).toEqual(['要件と設計', 'rollout'])
    const unknown = shown.querySelector('.ab-stage[aria-current="step"]') as HTMLElement
    expect(unknown.textContent).toBe('canary-watchまだ') // no second copy of the name, and no claim about the plan
    expect(shown.querySelector('[data-now]')?.textContent).toBe('今の段階は「canary-watch」です。')
    // The phases of the steps are in the order of the list under them, with the one only the stages name.
    expect(phases().map((phase) => head(phase).textContent)).toEqual(['要件と設計', 'rollout'])
    expect(phases().map((phase) => badge(head(phase)))).toEqual([null, null])
    expect(steps(phases()[1]).map((step) => [step.textContent, step.getAttribute('aria-current')])).toEqual([['•canary-watchまだ', 'step']])
  })

  it('names the unit the work is on, and the folder when the work has no title', async () => {
    view([work({ title: '', scope: '', unit: { name: 'u2-booking', stage: 'code-generation', state: 'in-progress' } })])
    const shown = await section()
    expect(within(shown).getByRole('heading', { name: '261201-sample' })).toBeTruthy()
    expect(shown.textContent).toContain('今のユニット: u2-booking')
    expect(within(shown).queryByText('mvp')).toBeNull()
  })

  it('shows a time that is not one as it was written, and none when there is none', async () => {
    const first = view([work({ current: { ...NOW.current, updated: 'きのう' } })])
    expect((await section()).querySelector('time')?.textContent).toBe('きのう')
    first.unmount()
    view([work({ current: { ...NOW.current, updated: '' } })])
    expect((await section()).querySelector('time')).toBeNull()
  })

  it('says so when the file has no list of stages, and counts nothing', async () => {
    view([work({ stages: [], counts: { planned: 0, completed: 0 } })])
    const shown = await section()
    expect(within(shown).getByRole('alert').textContent).toBe('段階の一覧を読めませんでした。')
    expect(shown.textContent).not.toContain('やる段階')
    expect(within(shown).queryByRole('progressbar')).toBeNull()
    expect(shown.querySelector('details')).toBeNull()
  })
})

describe('choosing among several pieces of work', () => {
  const picker = () => screen.getByRole('combobox', { name: '作業を選ぶ' }) as HTMLSelectElement

  it('starts on the one AI-DLC is on, and shows another when it is picked', async () => {
    view(PROGRESS)
    await section()
    expect(picker().value).toBe('default/261201-sample')
    expect([...picker().options].map((option) => option.textContent)).toEqual(['261201-sample（今の作業）', '261105-older'])

    fireEvent.change(picker(), { target: { value: 'default/261105-older' } })
    expect(screen.getByRole('heading', { name: '古い作業' })).toBeTruthy()
    expect(document.querySelector('[data-now]')?.textContent).toBe('この作業は終わりました。')
    expect(picker().value).toBe('default/261105-older')
  })

  it('starts on the one AI-DLC is on even when a newer one is listed first', async () => {
    view([{ ...NOW, active: false }, { ...OLDER, active: true }])
    await section()
    expect(picker().value).toBe('default/261105-older')
    expect(screen.getByRole('heading', { name: '古い作業' })).toBeTruthy()
  })

  it('starts on the newest when AI-DLC is on none', async () => {
    view([{ ...NOW, active: false }, OLDER])
    await section()
    expect(picker().value).toBe('default/261201-sample')
  })

  it('tells two pieces of work with one folder name apart by their space', async () => {
    view([{ ...NOW, space: 'team-a', active: false }, { ...OLDER, intent: NOW.intent, active: true }])
    await section()
    expect(picker().value).toBe('default/261201-sample')
    expect(screen.getByRole('heading', { name: '古い作業' })).toBeTruthy()
    fireEvent.change(picker(), { target: { value: 'team-a/261201-sample' } })
    expect(screen.getByRole('heading', { name: NOW.title })).toBeTruthy()
  })

  it('offers no choice when there is one piece of work', async () => {
    view([NOW])
    await section()
    expect(screen.queryByRole('combobox')).toBeNull()
  })
})

describe('reading the progress', () => {
  it('shows nothing for a project without AI-DLC\'s records, or with no work yet', async () => {
    const none = view(refusal(404, 'not_found'))
    await waitFor(() => expect(none.progress).toHaveBeenCalledWith(PROJECT))
    await waitFor(() => expect(none.container.innerHTML).toBe(''))
    none.unmount()

    const empty = view([])
    await waitFor(() => expect(empty.progress).toHaveBeenCalled())
    expect(empty.container.innerHTML).toBe('')
  })

  it('says so when it could not be read, and reads again when asked', async () => {
    const { progress } = view(refusal(500, 'server_error'), PROGRESS)
    const shown = await section()
    expect(within(shown).getByRole('alert').textContent).toBe('進みぐあいを読めませんでした。バックエンドで問題が起きました。もう一度試してください。')
    expect(shown.querySelector('details')).toBeNull()

    fireEvent.click(within(shown).getByRole('button', { name: '読み直す' }))
    expect(await screen.findByRole('heading', { name: NOW.title })).toBeTruthy()
    expect(screen.queryByRole('alert')).toBeNull()
    expect(progress).toHaveBeenCalledTimes(2)
  })

  it('has no button of its own to read again while it shows the work: the page has one for everything', async () => {
    view(PROGRESS)
    expect(within(await section()).queryByRole('button', { name: '読み直す' })).toBeNull()
  })

  it('reads again when the work may have moved on, keeps the picked work, and shows what the file says now', async () => {
    const moved: Progress = { ...OLDER, title: '古い作業（直した）', counts: { planned: 21, completed: 9 } }
    const progress = vi.fn(async (_project: string) => (progress.mock.calls.length === 1 ? PROGRESS : [NOW, moved]))
    const backend = { progress } as unknown as Board
    const draw = (again?: number) => <ProgressView project={PROJECT} board={backend} again={again} />
    const { rerender } = render(draw())
    await section()
    fireEvent.change(screen.getByRole('combobox', { name: '作業を選ぶ' }), { target: { value: 'default/261105-older' } })
    rerender(draw(0)) // nothing new: not read again
    await waitFor(() => expect(screen.getByRole('heading', { name: '古い作業' })).toBeTruthy())
    expect(progress).toHaveBeenCalledTimes(1)

    rerender(draw(1))
    expect(await screen.findByRole('heading', { name: '古い作業（直した）' })).toBeTruthy() // the work that was picked, as it is now
    expect((await section()).textContent).toContain('やる段階 21 のうち 9 が済み') // whatever the backend counted
    expect(progress).toHaveBeenCalledTimes(2)
    rerender(draw(1))
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(progress).toHaveBeenCalledTimes(2)
  })

  it('stops showing what it read before when reading again finds no records', async () => {
    const { container, again } = view(PROGRESS, refusal(404, 'not_found'))
    await section()
    again()
    await waitFor(() => expect(container.innerHTML).toBe(''))
  })

  it('keeps what is shown while it reads again', async () => {
    const slow = later<Progress[]>()
    const { progress, again } = view(PROGRESS, slow.promise)
    await section()
    again()
    await waitFor(() => expect(progress).toHaveBeenCalledTimes(2))
    expect(screen.getByRole('heading', { name: NOW.title })).toBeTruthy()

    slow.send([work({ title: '読み直した答え' })])
    expect(await screen.findByRole('heading', { name: '読み直した答え' })).toBeTruthy()
  })

  it('tells the page what it read each time, nothing for what could not be read, and nothing once it is gone', async () => {
    const slow = later<Progress[]>()
    const { onFound, again, unmount } = view(PROGRESS, refusal(500, 'server_error'), slow.promise)
    await section()
    expect(onFound.mock.calls).toEqual([[PROGRESS]])

    again()
    await screen.findByRole('alert')
    expect(onFound.mock.calls).toEqual([[PROGRESS], [[]]]) // what was read before is no longer known to be so

    again()
    unmount() // another project is shown: an answer for this one says nothing about it
    slow.send([work({ title: '前のプロジェクトの作業' })])
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(onFound).toHaveBeenCalledTimes(2)
  })

  it('shows nothing of the last project while the next one is read, and starts on its current work', async () => {
    const slow = later<Progress[]>()
    const answers: Record<string, Promise<Progress[]>> = { '/work/first': Promise.resolve(PROGRESS), '/work/second': slow.promise }
    const backend = { progress: vi.fn((project: string) => answers[project]) } as unknown as Board
    const { rerender, container } = render(<ProgressView project="/work/first" board={backend} />)
    await section()
    fireEvent.change(screen.getByRole('combobox', { name: '作業を選ぶ' }), { target: { value: 'default/261105-older' } })
    expect(screen.getByRole('heading', { name: '古い作業' })).toBeTruthy()

    rerender(<ProgressView project="/work/second" board={backend} />)
    expect(container.innerHTML).toBe('')

    // The next project has work in folders of the same names: what was picked before is not picked here.
    slow.send([work({ title: '次のプロジェクトの今の作業' }), { ...OLDER, title: '次のプロジェクトの古い作業' }])
    expect(await screen.findByRole('heading', { name: '次のプロジェクトの今の作業' })).toBeTruthy()
  })

  it('drops the answer for a project that is no longer the one shown', async () => {
    const slow = later<Progress[]>()
    const failing = later<Progress[]>()
    const answers: Record<string, Promise<Progress[]>> = {
      '/work/slow': slow.promise,
      '/work/failing': failing.promise,
      '/work/other': Promise.resolve([work({ title: '今のプロジェクトの作業' })]),
    }
    const backend = { progress: vi.fn((project: string) => answers[project]) } as unknown as Board
    const { rerender } = render(<ProgressView project="/work/slow" board={backend} />)
    rerender(<ProgressView project="/work/failing" board={backend} />)
    rerender(<ProgressView project="/work/other" board={backend} />)
    expect(await screen.findByRole('heading', { name: '今のプロジェクトの作業' })).toBeTruthy()

    slow.send([work({ title: '前のプロジェクトの作業' })])
    failing.send(Promise.reject(refusal(500, 'server_error')) as never)
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(screen.getByRole('heading', { name: '今のプロジェクトの作業' })).toBeTruthy()
    expect(screen.queryByRole('heading', { name: '前のプロジェクトの作業' })).toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('asks the backend for the project\'s progress and takes the list out of the answer', async () => {
    const get = vi.fn(async (_path: string): Promise<unknown> => ({ project: PROJECT, records: PROGRESS }))
    const read = await board({ get, post: vi.fn() } as never).progress('/work/de mo&x=1')
    expect(read).toEqual(PROGRESS)
    expect(get.mock.calls).toEqual([['/apps/aidlc-board/api/progress?project=%2Fwork%2Fde+mo%26x%3D1']])
  })
})

describe('the page', () => {
  it('shows the progress of the chosen project, read from the backend', async () => {
    window.localStorage.setItem('aidlc-board:project', PROJECT)
    const get = vi.fn(async (path: string): Promise<unknown> => {
      if (path === `/apps/aidlc-board/api/progress?project=${encodeURIComponent(PROJECT)}`) return { project: PROJECT, records: PROGRESS }
      if (path.startsWith('/apps/aidlc-board/api/setup?')) return SETUP.chosen
      if (path.startsWith('/apps/aidlc-board/api/questions?')) return { project: PROJECT, files: [] }
      throw refusal(404, 'not_found')
    })
    setApi({ get, post: vi.fn() })
    render(<App />)
    const shown = await section()
    expect(within(shown).getByRole('heading', { name: NOW.title })).toBeTruthy()
    expect(shown.textContent).toContain('やる段階 18 のうち 4 が済み')
  })
})
