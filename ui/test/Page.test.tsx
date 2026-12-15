import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from '../src/App'
import type { Approvals, Progress, SetupState } from '../src/types'
import { setApi } from './host'
import { APPROVALS, FILE, FILES, PROGRESS, SETUP } from './sample'

afterEach(() => {
  cleanup()
  setApi(null)
  window.localStorage.clear()
})

const PROJECT = '/work/demo'
const SLOTS = '/api/chat/slots'
const [NOW, OLDER] = PROGRESS
const NONE: Approvals = { ...APPROVALS, approvals: [] }
const ENDED: Progress[] = [{ ...NOW, current: { ...NOW.current, status: 'Completed' } }, OLDER]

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

interface Scene {
  /** The project's pieces of work, one answer for each time they are asked for (the last one from then on). */
  progress?: Array<Progress[] | Promise<Progress[]>>
  approvals?: Approvals
  setup?: SetupState
  /** Whether the project's chat is in a turn. */
  running?: boolean
}

/** The page on a project the browser remembers, with a backend that answers as the scene says. */
function page({ progress = [PROGRESS], approvals = APPROVALS, setup = SETUP.chosen, running = false }: Scene = {}) {
  window.localStorage.setItem('aidlc-board:project', PROJECT)
  let read = 0
  const get = vi.fn(async (path: string): Promise<unknown> => {
    if (path === SLOTS) return [{ key: 'chat-1', title: 'chat 1', project: PROJECT, running }]
    if (path.startsWith('/apps/aidlc-board/api/approvals?')) return approvals
    if (path.startsWith('/apps/aidlc-board/api/progress?')) return { records: await progress[Math.min(read++, progress.length - 1)] }
    if (path.startsWith('/apps/aidlc-board/api/setup?')) return setup
    if (path.startsWith('/apps/aidlc-board/api/questions?')) return { files: FILES }
    if (path.startsWith('/apps/aidlc-board/api/questions/file?')) return FILE
    throw refusal(404, 'not_found')
  })
  setApi({ get, post: vi.fn() })
  render(<App />)
  const asked = (start: string) => get.mock.calls.filter(([path]) => path.startsWith(start)).length
  return { get, asked }
}

const guide = () => screen.findByRole('region', { name: '次にすること' })
const mark = (within_: HTMLElement) => within_.querySelector('.ab-guide-mark')?.textContent
const fold = () => screen.queryByRole('button', { name: /^設定と、新しい作業/ })
const start = () => screen.queryByRole('form', { name: '作りたいものから始める' })
/** The wish box, also while it is put away. */
const wish = () => document.querySelector('.ab-start textarea') as HTMLTextAreaElement
/** Whether `one` comes before `other` on the page. */
const before = (one: Element, other: Element) => Boolean(one.compareDocumentPosition(other) & Node.DOCUMENT_POSITION_FOLLOWING)

describe('the order of the page', () => {
  it('leads with whose move it is, what waits and the progress while work is in hand, and puts the set-up and new work away under them', async () => {
    page()
    const card = await screen.findByRole('article', { name: '「要件の整理」の承認' })
    const top = await guide()
    expect(mark(top)).toBe('あなたの番')
    const progress = screen.getByRole('region', { name: '進みぐあい' })
    const button = await waitFor(() => fold() as HTMLElement)
    expect([before(top, card), before(card, progress), before(progress, screen.getByRole('tablist')), before(screen.getByRole('tablist'), button)]).toEqual([true, true, true, true])
    // The few facts that matter while work goes on are on the line; the rest is one press away.
    expect(button.textContent).toBe('設定と、新しい作業スコープ poc・モデルの決まり minimal')
    expect(button.getAttribute('aria-expanded')).toBe('false')
    expect(start()).toBeNull()
    expect(screen.queryByRole('region', { name: 'AI-DLC のセットアップ' })).toBeNull()

    fireEvent.click(button)
    expect(button.getAttribute('aria-expanded')).toBe('true')
    expect(document.getElementById(button.getAttribute('aria-controls') as string)?.contains(start())).toBe(true)
    expect(screen.getByRole('region', { name: 'AI-DLC のセットアップ' })).toBeTruthy()
    expect(before(button, start() as HTMLElement)).toBe(true)
  })

  it('leads with the set-up and the start of new work where no work is in hand', async () => {
    page({ progress: [[]], approvals: { work: null, way: null, approvals: [] } })
    const top = await guide()
    expect(mark(top)).toBe('あなたの番')
    expect(within(top).getByRole('heading').textContent).toBe('作りたいものを書いて、AI-DLC を始めます。')
    const form = await waitFor(() => start() as HTMLElement)
    expect(fold()).toBeNull() // nothing is put away
    expect([before(top, screen.getByRole('region', { name: 'AI-DLC のセットアップ' })), before(form, screen.getByRole('tablist'))]).toEqual([true, true])
  })

  it('says what to do first where AI-DLC is not set up, with the way to set it up right under it', async () => {
    page({ progress: [[]], approvals: { work: null, way: null, approvals: [] }, setup: SETUP.absent })
    const top = await guide()
    expect(within(top).getByRole('heading').textContent).toBe('まず、このプロジェクトに AI-DLC を入れます。')
    expect(before(top, screen.getByRole('region', { name: 'AI-DLC のセットアップ' }))).toBe(true)
    expect(start()).toBeNull() // nothing to start before AI-DLC is there
  })

  it('shows the set-up nowhere until the work is read, so it is not shown in one place and then moved', async () => {
    const slow = later<Progress[]>()
    page({ progress: [slow.promise] })
    await screen.findByRole('article', { name: '「要件の整理」の承認' })
    await waitFor(() => expect(wish()).toBeTruthy()) // read and drawn, and not shown
    expect([fold(), start(), screen.queryByRole('region', { name: 'AI-DLC のセットアップ' })]).toEqual([null, null, null])

    await act(async () => slow.send(PROGRESS))
    expect(fold()).toBeTruthy()
    expect(start()).toBeNull()
  })

  it('keeps a wish half written when the work ends and the start of new work moves to the top', async () => {
    const { asked } = page({ progress: [PROGRESS, ENDED], approvals: NONE })
    const top = await guide()
    fireEvent.click(await waitFor(() => fold() as HTMLElement))
    const box = wish()
    fireEvent.change(box, { target: { value: '次に作りたいもの' } })
    fireEvent.click(fold() as HTMLElement) // put away again: what was written stays
    expect(start()).toBeNull()

    fireEvent.click(within(top).getByRole('button', { name: '読み直す' }))
    await waitFor(() => expect(within(top).getByRole('heading').textContent).toBe('この作業は終わりました。'))
    expect(asked('/apps/aidlc-board/api/progress?')).toBe(2)
    expect(fold()).toBeNull()
    const form = start() as HTMLElement
    expect([before(top, form), before(form, screen.getByRole('region', { name: '進みぐあい' }))]).toEqual([true, true])
    expect(wish()).toBe(box) // the same box, not one drawn anew
    expect(wish().value).toBe('次に作りたいもの')
  })
})

describe('the line at the top, on the page', () => {
  it('says whose move it is from the project\'s chats: AI-DLC\'s while one is in a turn, and the way on when none is', async () => {
    page({ approvals: NONE, running: true })
    const top = await guide()
    await waitFor(() => expect(mark(top)).toBe('AI-DLC の番'))
    fireEvent.click(within(top).getByRole('button', { name: '対話を見る' }))
    expect(screen.getByRole('tab', { name: '対話' }).getAttribute('aria-selected')).toBe('true')
    cleanup()

    page({ approvals: NONE, running: false })
    const still = await guide()
    await waitFor(() => expect(mark(still)).toBe('止まっています'))
    expect(within(still).getByRole('button', { name: '続きを頼む' })).toBeTruthy()
    // Nothing waits: the part of the page for what waits is not drawn, and says nothing twice.
    expect(screen.queryByRole('region', { name: 'あなたを待っているもの' })).toBeNull()
  })

  it('reads everything again when asked: what waits, the progress, the questions and the chats', async () => {
    const { asked } = page()
    const top = await guide()
    await screen.findByRole('navigation', { name: '質問ファイル' })
    const parts = ['/apps/aidlc-board/api/approvals?', '/apps/aidlc-board/api/progress?', '/apps/aidlc-board/api/questions?', SLOTS]
    await waitFor(() => expect(parts.map(asked)).toEqual([1, 1, 1, 1]))
    fireEvent.click(within(top).getByRole('button', { name: '読み直す' }))
    await waitFor(() => expect(parts.map(asked)).toEqual([2, 2, 2, 2]))
    expect(asked('/apps/aidlc-board/api/setup?')).toBe(1) // the set-up does not change with the work
  })

  it('says nothing of the last project while the next one is read', async () => {
    const { get } = page()
    await guide()
    const older = get.getMockImplementation()!
    const slow = later<unknown>()
    get.mockImplementation(async (path: string) => (path.includes(encodeURIComponent('/work/picked')) ? slow.promise : older(path)))
    fireEvent.click(screen.getByRole('button', { name: 'プロジェクトを選ぶ' }))
    fireEvent.click(screen.getByRole('button', { name: 'pick /work/picked' }))
    await act(async () => {})
    expect(screen.queryByRole('region', { name: '次にすること' })).toBeNull()
    expect(screen.queryByRole('article')).toBeNull()
    expect([fold(), start()]).toEqual([null, null])
  })
})
