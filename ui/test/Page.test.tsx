import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from '../src/App'
import { STYLES } from '../src/styles'
import type { Approvals, Progress, QuestionFile, SetupState } from '../src/types'
import { hostSessions, sends, setApi, setAppInfo } from './host'
import { APPROVALS, FILE, FILES, PROGRESS, SETUP, WAITING, answered } from './sample'

afterEach(() => {
  cleanup()
  setApi(null)
  setAppInfo(true)
  hostSessions.answer = () => ({ status: 'dispatched' })
  sends.length = 0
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
  /** What waits; a list is one answer for each time it is asked for (the last one from then on). */
  approvals?: Approvals | Approvals[]
  /** What the backend sends back for an answer written into a question file. */
  saved?: QuestionFile
  setup?: SetupState
  /** Whether the project's chat is in a turn. */
  running?: boolean
}

/** The page on a project the browser remembers, with a backend that answers as the scene says. */
function page({ progress = [PROGRESS], approvals = APPROVALS, saved, setup = SETUP.chosen, running = false }: Scene = {}) {
  window.localStorage.setItem('aidlc-board:project', PROJECT)
  let read = 0
  let waits = 0
  const waiting = Array.isArray(approvals) ? approvals : [approvals]
  const get = vi.fn(async (path: string): Promise<unknown> => {
    if (path === SLOTS) return [{ key: 'chat-1', title: 'chat 1', project: PROJECT, running }]
    if (path.startsWith('/apps/aidlc-board/api/approvals?')) return waiting[Math.min(waits++, waiting.length - 1)]
    if (path.startsWith('/apps/aidlc-board/api/progress?')) return { records: await progress[Math.min(read++, progress.length - 1)] }
    if (path.startsWith('/apps/aidlc-board/api/setup?')) return setup
    if (path.startsWith('/apps/aidlc-board/api/questions?')) return { files: FILES }
    if (path.startsWith('/apps/aidlc-board/api/questions/file?')) return FILE
    throw refusal(404, 'not_found')
  })
  setApi({ get, post: vi.fn(async () => saved) })
  render(<App />)
  const asked = (start: string) => get.mock.calls.filter(([path]) => path.startsWith(start)).length
  return { get, asked }
}

const guide = () => screen.findByRole('region', { name: '次にすること' })
const mark = (within_: HTMLElement) => within_.querySelector('.ab-guide-mark')?.textContent
const fold = () => screen.queryByRole('button', { name: /^設定・作りたいもの/ })
const start = () => screen.queryByRole('form', { name: '作りたいものから始める' })
/** The wish box, also while it is put away. */
const wish = () => document.querySelector('.ab-start textarea') as HTMLTextAreaElement
/** Whether `one` comes before `other` on the page. */
const before = (one: Element, other: Element) => Boolean(one.compareDocumentPosition(other) & Node.DOCUMENT_POSITION_FOLLOWING)

describe('the order of the page', () => {
  it('leads with whose move it is, then the set-up on one line, what waits and the progress while work is in hand', async () => {
    page()
    const card = await screen.findByRole('article', { name: '「要件の整理」の承認' })
    const top = await guide()
    expect(mark(top)).toBe('あなたの番')
    const progress = screen.getByRole('region', { name: '進みぐあい' })
    const button = await waitFor(() => fold() as HTMLElement)
    expect([before(top, button), before(button, card), before(card, progress), before(progress, screen.getByRole('tablist'))]).toEqual([true, true, true, true])
    // The few facts that matter while work goes on are on the line; the rest is one press away.
    expect(button.textContent).toBe('設定・作りたいものスコープ poc・モデルの決まり minimal')
    expect(button.getAttribute('aria-expanded')).toBe('false')
    expect(start()).toBeNull()
    expect(screen.queryByRole('region', { name: 'AI-DLC のセットアップ' })).toBeNull()

    fireEvent.click(button)
    expect(button.getAttribute('aria-expanded')).toBe('true')
    const body = within(document.getElementById(button.getAttribute('aria-controls') as string) as HTMLElement)
    expect(body.getByRole('region', { name: 'AI-DLC のセットアップ' })).toBeTruthy()
    // What the work was begun with stands where it was written: not an empty box.
    expect(body.getByRole('region', { name: '始めた作業の「作りたいもの」' }).querySelector('.ab-wish')?.textContent).toBe(NOW.wish)
    expect(NOW.wish).toContain('\n')
    expect(start()).toBeNull()
    fireEvent.click(body.getByRole('button', { name: '別の作業を新しく始める' }))
    expect(start()).toBeTruthy()
  })

  it('tells the page, a card and what is in a card apart by their fill, from the theme\'s own colors', () => {
    expect(STYLES).toMatch(/\.ab-page \{ padding[^}]*background: var\(--ab-ground\);/)
    for (const card of ['ab-card', 'ab-setup', 'ab-start', 'ab-progress', 'ab-guide', 'ab-fold', 'ab-files', 'ab-notice', 'ab-review']) {
      expect(STYLES, card).toMatch(new RegExp(`\\.${card} \\{[^}]*background: var\\(--ab-card\\);`))
    }
    for (const inner of ['ab-option', 'ab-choice', 'ab-answer', 'ab-summary', 'ab-plan']) expect(STYLES, inner).toMatch(new RegExp(`\\.${inner} \\{[^}]*background: var\\(--ab-well\\);`))
    // The chat is drawn by the dashboard, from the theme's names: they stand for the same fills there.
    expect(STYLES).toMatch(/\.ab-chat \{ --bg: var\(--ab-card\); --card: var\(--ab-well\);/)
    // Through oklch a near-gray color loses its hue in Chrome 159: dark themes turned reddish.
    expect(STYLES).not.toMatch(/oklch\(/)
  })

  it('draws every radio and checkbox of the page in the theme\'s accent, not the browser\'s blue', async () => {
    page()
    await guide()
    const picks = await waitFor(() => {
      const found = [...document.querySelectorAll('input[type="radio"], input[type="checkbox"]')]
      expect(found.length).toBeGreaterThan(0)
      return found
    })
    // The rule is told by the page's own frame, so every one of them has to be inside it.
    expect(picks.every((pick) => pick.closest('.ab-page') !== null)).toBe(true)
    expect(STYLES).toContain('.ab-page input[type="radio"], .ab-page input[type="checkbox"] { accent-color: var(--accent); }')
  })

  it('leads with the set-up and the start of new work where no work is in hand', async () => {
    page({ progress: [[]], approvals: { work: null, way: null, approvals: [] } })
    const top = await guide()
    expect(mark(top)).toBe('あなたの番')
    expect(within(top).getByRole('heading').textContent).toBe('下の「作りたいもの」に書いて、AI-DLC を始めます。')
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

  it('shows the set-up nowhere until the work is read, so it is not shown whole and then folded up', async () => {
    const slow = later<Progress[]>()
    page({ progress: [slow.promise] })
    await screen.findByRole('article', { name: '「要件の整理」の承認' })
    await waitFor(() => expect(document.querySelector('.ab-start')).toBeTruthy()) // read and drawn, and not shown
    expect([fold(), start(), screen.queryByRole('region', { name: 'AI-DLC のセットアップ' })]).toEqual([null, null, null])

    await act(async () => slow.send(PROGRESS))
    expect(fold()).toBeTruthy()
    expect(start()).toBeNull()
  })

  it('keeps a wish half written when the work ends and the set-up is whole again', async () => {
    const { asked } = page({ progress: [PROGRESS, ENDED], approvals: NONE })
    const top = await guide()
    fireEvent.click(await waitFor(() => fold() as HTMLElement))
    fireEvent.click(screen.getByRole('button', { name: '別の作業を新しく始める' }))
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

describe('the questions of the stage in hand, on the page', () => {
  const questions = () => document.getElementById('ab-panel-questions') as HTMLElement
  const title = async () => within(await guide()).getByRole('heading').textContent

  it('are the next thing while one has no answer, and telling AI-DLC is the next thing from the moment the last answer is written', async () => {
    const { asked } = page({ approvals: [WAITING.open, WAITING.answers], saved: answered('Q3', ['B'], '', 'B') })
    const card = await screen.findByRole('article', { name: '「要件の整理」の質問' })
    // Not that AI-DLC stands still and may be asked to go on: it waits for these answers.
    await waitFor(async () => expect(await title()).toBe('残りの質問 1 件に答えてください。'))
    expect(within(await guide()).queryByRole('button', { name: '続きを頼む' })).toBeNull()
    expect(within(questions()).queryByRole('button', { name: '伝えるところへ' })).toBeNull()

    const question = within(await waitFor(() => screen.getByRole('heading', { name: '見本の設定ファイルはこの形でよいですか？' }).closest('section') as HTMLElement))
    fireEvent.click(question.getByRole('radio', { name: /変えたい/ }))
    fireEvent.click(question.getByRole('button', { name: '保存' }))

    // Nobody presses a button to read again: the answer written here is what changed what waits.
    await waitFor(async () => expect(await title()).toBe('下の 1 件を、AI-DLC に伝えてください。'))
    expect(screen.getByRole('article', { name: '「要件の整理」の質問に答え終えた' })).toBe(card)
    expect(asked('/apps/aidlc-board/api/approvals?')).toBe(2)
    expect([asked('/apps/aidlc-board/api/progress?'), asked('/apps/aidlc-board/api/questions?'), asked('/apps/aidlc-board/api/questions/file?')]).toEqual([1, 1, 1]) // only what waits is read again

    // Where the last answer was written, far from the top of the page, the next thing is said too, with the way to it.
    const next = within(questions()).getByText('「要件の整理」の質問に全部答えました。AI-DLC は、伝えられるまで答えを読みません。')
    expect(next).toBeTruthy()
    fireEvent.click(within(questions()).getByRole('button', { name: '伝えるところへ' }))
    expect(document.activeElement).toBe(screen.getByRole('region', { name: 'あなたを待っているもの' }))
  })

  it('are counted on their tab in words every reader says, which are not part of the tab\'s name', async () => {
    page()
    const tab = await screen.findByRole('tab', { name: '質問' })
    await waitFor(() => expect(tab.getAttribute('aria-describedby')).toBeTruthy())
    const words = document.getElementById(tab.getAttribute('aria-describedby') as string) as HTMLElement
    expect(words.textContent).toBe('未回答 2 件')
    expect(words.closest('[role="tablist"]')).toBeNull() // a list of tabs holds tabs only
    expect(tab.textContent).toBe('質問2')
  })
})

describe('an answer sent from a card, on the page', () => {
  const title = async () => within(await guide()).getByRole('heading').textContent
  /** Approve the stage that waits, and send the message. */
  const approve = async () => {
    const card = await screen.findByRole('article', { name: '「要件の整理」の承認' })
    fireEvent.click(within(card).getByRole('button', { name: '承認する' }))
    fireEvent.click(await within(card).findByRole('button', { name: 'チャットへ送る' }))
    return card
  }

  it('is said to be with AI-DLC at once: the line does not go on asking for the answer just given', async () => {
    page()
    await waitFor(async () => expect(await title()).toBe('下の 1 件に答えてください。'))
    const card = await approve()
    await waitFor(async () => expect(await title()).toBe('送りました。あとは AI-DLC が進めます。'))
    expect(mark(await guide())).toBe('AI-DLC の番')
    expect(sends).toHaveLength(1)
    expect(card.isConnected).toBe(true) // the records say it waits until AI-DLC has read the answer
  })

  it('is not said to be with AI-DLC where nothing proves that it left', async () => {
    hostSessions.answer = () => ({ status: 'unknown' })
    page()
    const card = await approve()
    expect((await within(card).findByRole('alert')).textContent).toContain('送れたかどうかが分かりません。')
    expect(await title()).toBe('下の 1 件に答えてください。')
    expect(mark(await guide())).toBe('あなたの番')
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

describe('sending a request', () => {
  const link = () => screen.getByRole('link', { name: 'GitHub で要望・不具合を送る （別の画面で開きます）' }) as HTMLAnchorElement

  it('opens the form in the repository in a new tab, with the version and nothing about the project', async () => {
    page()
    await guide()
    const address = new URL(link().href)
    expect(address.origin + address.pathname).toBe('https://github.com/Sibakeny/aidlc-board/issues/new')
    expect([...address.searchParams]).toEqual([
      ['template', 'request.yml'],
      ['version', '9.8.7'],
    ])
    expect(link().target).toBe('_blank')
    expect(link().rel).toBe('noopener noreferrer')
  })

  it('is there before a project is picked, and on a dashboard that does not say the version', () => {
    setAppInfo(false)
    setApi({ get: vi.fn(), post: vi.fn() })
    render(<App />)
    expect([...new URL(link().href).searchParams]).toEqual([['template', 'request.yml']])
  })
})
