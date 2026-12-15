import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from '../src/App'
import { ApprovalsView } from '../src/ApprovalsView'
import { board, type Board } from '../src/api'
import { MAX_REPLY_LENGTH, approvalId, approvalTitle, outcome, replies, saysMore, togetherHint } from '../src/approvals'
import { chats, chatName, RESUME, type Begun, type Chat, type Send } from '../src/chats'
import type { Approvals, GateApproval, PlanApproval } from '../src/types'
import { embeds, hostSessions, launches, sends, setApi, setHostSessions } from './host'
import { APPROVALS, APPROVALS_WITH_PLAN, FILE, FILES, PROGRESS, SETUP, WAITING } from './sample'

afterEach(() => {
  cleanup()
  setApi(null)
  setHostSessions(true)
  hostSessions.may = true
  hostSessions.answer = () => ({ status: 'dispatched' })
  sends.length = 0
  launches.length = 0
  window.localStorage.clear()
})

const PROJECT = '/work/demo'
const GATE = APPROVALS.approvals[0] as GateApproval
const PLAN = APPROVALS_WITH_PLAN.approvals[1] as PlanApproval
const NONE: Approvals = { work: APPROVALS.work, way: null, approvals: [] }
const APPROVE = '「要件の整理（requirements-analysis）」を承認します（Approve）。'
const CHANGE = '「要件の整理（requirements-analysis）」に直しをお願いします（Request Changes）。'

function refusal(status: number, error: string) {
  return Object.assign(new Error(`API ${status}`), { name: 'AppApiError', status, body: JSON.stringify({ error, message: error }) })
}

/** An answer the test sends when it chooses to. */
function later<T>() {
  let send!: (value: T | PromiseLike<T>) => void
  const promise = new Promise<T>((resolve) => {
    send = resolve
  })
  return { promise, send }
}

const chat = (key: string, more: Partial<Chat> = {}): Chat => ({ key, title: `chat ${key}`, running: false, elsewhere: false, ...more })

type Reading = Approvals | Error | Promise<Approvals>
type Listing = Chat[] | Error | Promise<Chat[]>
type Result = Awaited<ReturnType<Send>>

interface Setting {
  /** How opening a new chat goes. */
  resumed?: Begun | Error
  /** What the backend answers, one for each time it is asked (the last one from then on). */
  reads?: Reading[]
  /** The project's chats, one list for each time they are asked for (the last one from then on). */
  lists?: Listing[]
  begun?: string | null
  /** What a send comes to. */
  result?: Result | Error | Promise<Result>
  /** A dashboard that can open chats from a page, and one that can send for a page. */
  withChats?: boolean
  withSend?: boolean
}

function view({ reads = [APPROVALS], lists = [[chat('a')]], begun = null, result = { status: 'dispatched' }, withChats = true, withSend = true, resumed = { key: 'new', how: 'sent' } }: Setting = {}) {
  let read = 0
  const approvals = vi.fn(async (_project: string) => {
    const answer = reads[Math.min(read++, reads.length - 1)]
    if (answer instanceof Error) throw answer
    return answer
  })
  let asked = 0
  const list = vi.fn(async (_project: string) => {
    const answer = lists[Math.min(asked++, lists.length - 1)]
    if (answer instanceof Error) throw answer
    return answer
  })
  const resume = vi.fn(async (_project: string) => {
    if (resumed instanceof Error) throw resumed
    return resumed
  })
  const fake = { list, begun: vi.fn((_project: string) => begun), answered: vi.fn(), resume }
  const send = vi.fn(async (_key: string, _message: string): Promise<Result> => {
    if (result instanceof Error) throw result
    return result
  })
  const onDocuments = vi.fn()
  const onAnswered = vi.fn()
  const backend = { approvals } as unknown as Board
  const draw = (again: number) => (
    <ApprovalsView project={PROJECT} board={backend} chats={withChats ? fake : null} send={withSend ? send : undefined} again={again} onDocuments={onDocuments} onAnswered={onAnswered} />
  )
  const drawn = render(draw(0))
  return { approvals, list, resume, answered: fake.answered, begunAsked: fake.begun, send, onDocuments, onAnswered, again: (count: number) => drawn.rerender(draw(count)), ...drawn }
}

const section = () => screen.findByRole('region', { name: 'あなたを待っているもの' })
/** The name over the cards, which holds no number, and how many cards are under it. */
const heading = () => screen.getByRole('region', { name: 'あなたを待っているもの' }).querySelector('.ab-section-name')?.textContent
const cards = () => screen.queryAllByRole('article').length
const gateCard = () => screen.findByRole('article', { name: '「要件の整理」の承認' })
const planCard = () => screen.findByRole('article', { name: 'コードの計画の承認' })
/** The part of the page for what waits, when it is drawn: with nothing that waits it is not. */
const drawn = () => screen.queryByRole('region', { name: 'あなたを待っているもの' })
const press = (card: HTMLElement, name: string) => fireEvent.click(within(card).getByRole('button', { name }))
const form = (card: HTMLElement) => within(card).findByRole('form')
const words = (card: HTMLElement) => within(card).getByRole('textbox') as HTMLTextAreaElement
const sendButton = (card: HTMLElement) => within(card).getByRole('button', { name: 'チャットへ送る' }) as HTMLButtonElement
const write = (card: HTMLElement, text: string) => fireEvent.change(words(card), { target: { value: text } })
/** Press the answer, wait for the message box, and give back the card. */
async function answering(name: string, card?: HTMLElement) {
  const found = card ?? (await gateCard())
  press(found, name)
  await waitFor(() => expect(words(found)).toBeTruthy())
  return found
}

describe('the box of the message', () => {
  it('is as tall as its message, up to a limit, and puts the place to write at its end', async () => {
    // jsdom measures nothing: the heights a browser would give are put in its place.
    const tall = vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(150)
    const shown = vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(96)
    const caret = vi.spyOn(HTMLTextAreaElement.prototype, 'setSelectionRange')
    try {
      view()
      const card = await answering('直しを頼む')
      await waitFor(() => expect(words(card).style.height).toBe('152px'))
      // The page itself puts the place to write at the end of the message, and brings the end into view: once for the answer chosen.
      const end = words(card).value.length
      await waitFor(() => expect(caret.mock.calls).toEqual([[end, end]]))
      expect(words(card).scrollTop).toBe(150)
      // Writing does not move it again.
      write(card, `${words(card).value}あ`)
      await waitFor(() => expect(words(card).value.endsWith('あ')).toBe(true))
      expect(caret).toHaveBeenCalledTimes(1)
      // Another answer chosen is another message: its end is the place to write.
      press(card, '承認する')
      await waitFor(() => expect(caret.mock.calls.at(-1)).toEqual([APPROVE.length, APPROVE.length]))
      expect(caret).toHaveBeenCalledTimes(2)
      press(card, '直しを頼む')
      await waitFor(() => expect(caret).toHaveBeenCalledTimes(3))
      tall.mockReturnValue(900)
      write(card, `${words(card).value}${'直してください。\n'.repeat(40)}`)
      await waitFor(() => expect(words(card).style.height).toBe('280px'))
    } finally {
      tall.mockRestore()
      shown.mockRestore()
      caret.mockRestore()
    }
  })

  it('keeps the height of its rows where nothing can be measured', async () => {
    view()
    const card = await answering('直しを頼む')
    await waitFor(() => expect(words(card).value).not.toBe(''))
    expect(words(card).style.height).toBe('auto')
    expect(words(card).rows).toBe(4)
  })
})

describe('a gate that answers several stages together', () => {
  const all = ['functional-design', 'nfr-requirements', 'code-generation']
  const gate: GateApproval = { ...GATE, phase: 'construction', stage: 'functional-design', together: all }

  it('says so on its card, names the stages, and writes an answer for all of them', async () => {
    const { onDocuments } = view({ reads: [{ ...APPROVALS, approvals: [gate] }] })
    const card = await screen.findByRole('article', { name: '「機能の設計」など 3 つの段階の承認' })
    expect(card.querySelector('.ab-title')?.textContent).toBe('「機能の設計」など 3 つの段階ができました。読んで、まとめて承認するか、直しを頼んでください。')
    expect(card.querySelector('[data-together]')?.textContent).toBe('承認も直しの頼みも、この 3 つの段階にまとめて効きます: 「機能の設計」「品質の要件」「コードを書く」')
    // The row above the heading names the first stage only: the others are named in words right under it.
    expect([...card.querySelectorAll('.ab-id')].map((one) => one.textContent)).toEqual(['functional-design', 'ほか 2'])
    press(card, '文書を読む')
    expect(onDocuments).toHaveBeenCalledWith({ stage: 'functional-design', unit: '' })
    await answering('承認する', card)
    expect(words(card).value).toBe('「機能の設計（functional-design）」、「品質の要件（nfr-requirements）」、「コードを書く（code-generation）」をまとめて承認します（Approve）。')
    // Asking for changes says what AI-DLC needs to hear: which unit and which stage, or the change is to the first stage.
    await answering('直しを頼む', card)
    expect(within(card).getByText(togetherHint('functional-design'))).toBeTruthy()
    expect(sendButton(card).disabled).toBe(true)
    write(card, `${words(card).value}u2-admin の「コードを書く」: 期限の確かめ方を直してください。`)
    expect(within(card).queryByText(togetherHint('functional-design'))).toBeNull()
    expect(sendButton(card).disabled).toBe(false)
  })

  it('is a gate like any other when it answers its own stage only', async () => {
    view()
    expect((await gateCard()).querySelector('[data-together]')).toBeNull()
  })
})

describe('the words of an answer', () => {
  it('approve a stage, or ask for changes to it, by the name AI-DLC gives the stage', () => {
    expect(replies(GATE)).toEqual([
      { label: '承認する', words: APPROVE, wordsNeeded: false },
      { label: '直しを頼む', words: `${CHANGE}\n\n`, wordsNeeded: true },
    ])
  })

  it('name the unit when the stage is run for one', () => {
    const [approve, change] = replies({ ...GATE, stage: 'functional-design', unit: 'u1-booking' })
    expect(approve.words).toBe('「機能の設計（functional-design）」（ユニット u1-booking）を承認します（Approve）。')
    expect(change.words).toBe('「機能の設計（functional-design）」（ユニット u1-booking）に直しをお願いします（Request Changes）。\n\n')
  })

  it('name every stage that one approval answers together', () => {
    const all = ['functional-design', 'nfr-requirements', 'code-generation']
    const gate: GateApproval = { ...GATE, phase: 'construction', stage: 'functional-design', together: all }
    const [approve, change] = replies(gate)
    expect(approve.words).toBe('「機能の設計（functional-design）」、「品質の要件（nfr-requirements）」、「コードを書く（code-generation）」をまとめて承認します（Approve）。')
    expect(change.words).toBe('「機能の設計（functional-design）」、「品質の要件（nfr-requirements）」、「コードを書く（code-generation）」に直しをお願いします（Request Changes）。\n\n')
    // The hint names the stage a change goes to when the person names none, and the way that names unit and stage for them.
    expect([approve.hint, change.hint]).toEqual([undefined, 'どのユニットの、どの段階を、どう直すかを書き足してください。書けば、そこからやり直します。書かなければ、「機能の設計」の直しになります。「文書を読む」で開いた文書の下で頼むと、ユニットと段階が文に入ります。'])
    expect(change.hint).toBe(togetherHint('functional-design'))
    expect(replies(GATE)[1].hint).toBeUndefined()
    expect(approvalTitle(gate)).toBe('「機能の設計」など 3 つの段階の承認')
    // A gate of its own stage only, also as a backend from before this was read tells it, is answered as before.
    const { together: _none, ...older } = GATE
    for (const alone of [{ ...GATE, together: [GATE.stage] }, older as GateApproval]) {
      expect(replies(alone)).toEqual(replies(GATE))
      expect(approvalTitle(alone)).toBe('「要件の整理」の承認')
    }
  })

  it('answer a code plan with each choice AI-DLC wrote, naming the units asked about', () => {
    expect(replies(PLAN)).toEqual([
      { label: 'Approve Plan', words: 'コードの計画（u1-booking）への答え: Approve Plan', wordsNeeded: false },
      { label: 'Request Changes', words: 'コードの計画（u1-booking）への答え: Request Changes', wordsNeeded: false },
      { label: "I'll edit the files", words: "コードの計画（u1-booking）への答え: I'll edit the files", wordsNeeded: false },
    ])
    expect(replies({ ...PLAN, units: ['u1', 'u2'], choices: ['Approve Plan'] })[0].words).toBe('コードの計画（u1、u2）への答え: Approve Plan')
    expect(replies({ ...PLAN, units: [], choices: ['Approve Plan'] })[0].words).toBe('コードの計画への答え: Approve Plan')
  })

  it('say more once the person has written into them', () => {
    const [, change] = replies(GATE)
    expect(saysMore(change.words, change)).toBe(false)
    expect(saysMore(`  ${CHANGE} \n`, change)).toBe(false)
    expect(saysMore(`${CHANGE}\n\n期限を書いてください。`, change)).toBe(true)
    expect(saysMore('期限を書いてください。', change)).toBe(true)
  })

  it('are told apart on the page by what they answer', () => {
    const sameUnit: GateApproval = { ...GATE, stage: PLAN.stage, unit: PLAN.units[0] } // the gate of the stage whose plan is asked about
    const ids = [GATE, { ...GATE, unit: 'u1' }, { ...GATE, stage: 'user-stories' }, sameUnit, PLAN, { ...PLAN, units: ['u1', 'u2'] }, { ...PLAN, units: [] }].map(approvalId)
    expect(new Set(ids).size).toBe(ids.length)
    expect(approvalId({ ...PLAN, question: 'asked again in other words' })).toBe(approvalId(PLAN)) // the same thing waits
  })
})

describe('what a send came to', () => {
  it('is sent only on the dashboard\'s plain yes, and failed only when the message never left', () => {
    expect(outcome('dispatched')).toBe('sent')
    expect(outcome('queued')).toBe('sent')
    expect(outcome('refused')).toBe('refused')
    expect(outcome('transport-error')).toBe('failed')
    expect(outcome('unknown')).toBe('unsure')
    expect(outcome('response-late')).toBe('unsure')
    expect(outcome('a word a newer dashboard says')).toBe('unsure')
    expect(outcome('')).toBe('unsure')
  })
})

describe('what waits for the person', () => {
  it('shows a stage whose gate is open in the page\'s words, and asks nothing of the chats yet', async () => {
    const { approvals, list, send } = view()
    const card = await gateCard()
    expect([heading(), cards()]).toEqual(['あなたを待っているもの', 1]) // how many wait is said by the line at the top of the page
    expect(card.querySelector('[data-variant="warn"]')?.textContent).toBe('承認待ち')
    expect(within(card).getByText('requirements-analysis')).toBeTruthy()
    expect(within(card).getByRole('heading').textContent).toBe('「要件の整理」ができました。読んで、承認するか、直しを頼んでください。')
    expect(within(card).getAllByRole('button').map((button) => button.textContent)).toEqual(['文書を読む', '承認する', '直しを頼む'])
    expect(within(card).queryByRole('form')).toBeNull()
    expect(card.textContent).not.toContain('ユニット')
    expect(approvals.mock.calls).toEqual([[PROJECT]])
    expect(list).not.toHaveBeenCalled()
    expect(send).not.toHaveBeenCalled()
  })

  it('names the unit a stage is run for', async () => {
    view({ reads: [{ ...APPROVALS, approvals: [{ ...GATE, stage: 'functional-design', unit: 'u1-booking' }] }] })
    const card = await screen.findByRole('article', { name: '「機能の設計」の承認' })
    expect(within(card).getByText('ユニット u1-booking')).toBeTruthy()
  })

  it('shows a stage it has no words for by the name the file gives it', async () => {
    view({ reads: [{ ...APPROVALS, approvals: [{ ...GATE, stage: 'a-stage-of-later' }] }] })
    expect(await screen.findByRole('article', { name: '「a-stage-of-later」の承認' })).toBeTruthy()
  })

  it('shows AI-DLC\'s code plan question as it is written, with its choices as buttons', async () => {
    view({ reads: [APPROVALS_WITH_PLAN] })
    const card = await planCard()
    expect(cards()).toBe(2)
    expect(card.querySelector('.ab-answer')?.textContent).toBe(PLAN.question)
    expect(within(card).getByText('code-generation')).toBeTruthy()
    expect(within(card).getByText('ユニット u1-booking')).toBeTruthy()
    expect(within(card).getAllByRole('button').map((button) => button.textContent)).toEqual(['文書を読む', ...PLAN.choices])
    expect(card.textContent).toContain(`聞かれた時刻: ${new Date(PLAN.asked).toLocaleString('ja-JP')}`)
    expect((await gateCard()).compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy() // after the stage's gate, as the backend lists them
  })

  it('draws the question as text, whatever it holds', async () => {
    const question = '<img src=x onerror="alert(1)"> **太字** [link](javascript:alert(1))'
    view({ reads: [{ ...APPROVALS, approvals: [{ ...PLAN, question }] }] })
    const card = await planCard()
    expect(card.querySelector('.ab-answer')?.textContent).toBe(question)
    expect(card.querySelector('img, a, strong')).toBeNull()
  })

  it('leaves the time out when AI-DLC wrote none that can be read', async () => {
    for (const asked of ['', 'yesterday']) {
      view({ reads: [{ ...APPROVALS, approvals: [{ ...PLAN, asked }] }] })
      expect((await planCard()).textContent).not.toContain('聞かれた時刻')
      cleanup()
    }
  })

  it('draws nothing when nothing waits, or AI-DLC is on no work: the top of the page says whose move it is', async () => {
    for (const read of [NONE, { work: null, way: null, approvals: [] }]) {
      const { approvals, container } = view({ reads: [read] })
      await waitFor(() => expect(approvals).toHaveBeenCalledTimes(1))
      await act(async () => {})
      expect(container.textContent).toBe('')
      cleanup()
    }
  })

  it('has no button of its own to read again: the page has one for everything', async () => {
    view()
    expect(within(await section()).queryByRole('button', { name: /読み直す/ })).toBeNull()
  })

  it('shows nothing for a project without AI-DLC\'s records', async () => {
    const { approvals, container } = view({ reads: [refusal(404, 'not_found')] })
    await waitFor(() => expect(approvals).toHaveBeenCalledTimes(1))
    await act(async () => {})
    expect(container.textContent).toBe('')
  })

  it('says so when it cannot be read, and reads again when the page asks', async () => {
    const { approvals, again } = view({ reads: [refusal(500, 'server_error'), APPROVALS] })
    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toBe('待っているものを読めませんでした。バックエンドで問題が起きました。もう一度試してください。')
    expect(heading()).toBe('あなたを待っているもの')
    again(1)
    expect(await gateCard()).toBeTruthy()
    expect(screen.queryByRole('alert')).toBeNull()
    expect(approvals).toHaveBeenCalledTimes(2)
  })

  it('reads again when the work may have moved on, and drops what no longer waits', async () => {
    const { approvals, again } = view({ reads: [APPROVALS_WITH_PLAN, { ...APPROVALS_WITH_PLAN, approvals: [PLAN] }, NONE] })
    await answering('承認する') // an answer to the stage's gate is being written
    again(0) // drawn again with nothing new: not read again
    await act(async () => {})
    expect(approvals).toHaveBeenCalledTimes(1)

    again(1)
    await waitFor(() => expect(cards()).toBe(1))
    expect(screen.queryByRole('article', { name: '「要件の整理」の承認' })).toBeNull()
    expect(within(await planCard()).queryByRole('form')).toBeNull() // the answer to the gate went with the gate: it is not the plan's
    expect(screen.queryByRole('textbox')).toBeNull()

    again(2)
    await waitFor(() => expect(drawn()).toBeNull())
    expect(approvals).toHaveBeenCalledTimes(3)
  })

  it('does not hand an answer written for one stage to the stage that waits next', async () => {
    const next: Approvals = { work: APPROVALS.work, way: null, approvals: [{ ...GATE, stage: 'user-stories' }] }
    const { again } = view({ reads: [APPROVALS, next] })
    write(await answering('直しを頼む'), 'make the second requirement shorter')
    again(1) // the first stage was approved somewhere else, and the next one waits now
    const card = await screen.findByRole('article', { name: '「ユーザーストーリー」の承認' })
    expect(screen.queryByRole('article', { name: '「要件の整理」の承認' })).toBeNull()
    expect(within(card).queryByRole('form')).toBeNull()
    expect(screen.queryByRole('textbox')).toBeNull()
    expect(within(card).getByRole('button', { name: '直しを頼む' }).getAttribute('aria-pressed')).toBe('false')
  })

  it('keeps what it read, and an answer being written, when a later reading fails', async () => {
    const { again } = view({ reads: [APPROVALS, refusal(500, 'server_error'), APPROVALS] })
    const card = await answering('直しを頼む')
    write(card, `${CHANGE}\n\n期限を書いてください。`)

    again(1)
    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toBe('待っているものを読み直せませんでした。前に読んだままです。バックエンドで問題が起きました。もう一度試してください。')
    expect(words(await gateCard()).value).toBe(`${CHANGE}\n\n期限を書いてください。`)

    again(2)
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull())
    expect(words(await gateCard()).value).toBe(`${CHANGE}\n\n期限を書いてください。`) // it still waits: the answer is still being written
  })

  it('stops showing what it read when the project\'s records are gone', async () => {
    const { again, container } = view({ reads: [APPROVALS, refusal(404, 'not_found')] })
    await gateCard()
    again(1)
    await waitFor(() => expect(container.textContent).toBe(''))
  })

  it('shows the reading asked for last when an earlier one comes back first', async () => {
    const first = later<Approvals>()
    const second = later<Approvals>()
    const { again } = view({ reads: [APPROVALS, first.promise, second.promise] })
    await gateCard()
    again(1)
    again(2)
    await act(async () => first.send(NONE))
    expect(cards()).toBe(1) // what the earlier one said is not shown
    await act(async () => second.send(APPROVALS_WITH_PLAN))
    expect(cards()).toBe(2)
  })

  it('drops an answer and a failure that come back after a newer reading', async () => {
    const first = later<Approvals>()
    const failing = later<Approvals>()
    const { approvals, again } = view({ reads: [first.promise, failing.promise, NONE] })
    again(1)
    again(2)
    await waitFor(() => expect(approvals).toHaveBeenCalledTimes(3))
    await act(async () => {})
    expect(drawn()).toBeNull()
    await act(async () => first.send(APPROVALS))
    await act(async () => failing.send(Promise.reject(refusal(500, 'server_error'))))
    expect(drawn()).toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('tells the page what it read, and nothing once it is gone', async () => {
    const slow = later<Approvals>()
    const approvals = vi.fn(async (_project: string) => (approvals.mock.calls.length === 1 ? APPROVALS : slow.promise))
    const onFound = vi.fn()
    const draw = (again: number) => <ApprovalsView project={PROJECT} board={{ approvals } as unknown as Board} chats={null} send={undefined} again={again} onDocuments={vi.fn()} onAnswered={vi.fn()} onFound={onFound} />
    const { rerender, unmount } = render(draw(0))
    await gateCard()
    expect(onFound.mock.calls).toEqual([[APPROVALS]])

    rerender(draw(1))
    unmount() // another project is shown: an answer for this one says nothing about it
    await act(async () => slow.send(NONE))
    expect(onFound).toHaveBeenCalledTimes(1)
  })

  it('hands the person to the documents when asked', async () => {
    const { onDocuments, list } = view()
    press(await gateCard(), '文書を読む')
    expect(onDocuments).toHaveBeenCalledTimes(1)
    expect(list).not.toHaveBeenCalled()
  })
})

describe('answering in the person\'s chat', () => {
  it('writes the approval for the person to read, and sends it to the project\'s chat as it stands', async () => {
    const { list, send, answered, onAnswered } = view()
    const card = await answering('承認する')
    expect((await form(card)).getAttribute('aria-label')).toBe('「要件の整理」の承認への答え')
    expect(words(card).value).toBe(APPROVE)
    expect(words(card).maxLength).toBe(MAX_REPLY_LENGTH)
    expect(card.textContent).toContain('送り先のチャット: chat a')
    expect(within(card).getByRole('button', { name: '承認する' }).getAttribute('aria-pressed')).toBe('true')
    expect(within(card).getByRole('button', { name: '直しを頼む' }).getAttribute('aria-pressed')).toBe('false')
    expect(list.mock.calls).toEqual([[PROJECT]])
    expect(send).not.toHaveBeenCalled() // nothing goes out until the person sends it

    fireEvent.click(sendButton(card))
    await waitFor(() => expect(onAnswered.mock.calls).toEqual([['a', 'sent']])) // the page is told the chat, to show it, and that the message left
    expect(send.mock.calls).toEqual([['a', APPROVE]])
    expect(list).toHaveBeenCalledTimes(2) // read again just before sending
    expect(answered.mock.calls).toEqual([[PROJECT, 'a']])
    expect(within(card).getByRole('status').textContent).toBe('答えを送りました。AI-DLC が読むと、この承認待ちは消えます。続きは「対話」に出ます。')
    expect(within(card).queryByRole('form')).toBeNull()
  })

  it('sends what the person made of the words', async () => {
    const { send } = view()
    const card = await answering('承認する')
    write(card, '  見ました。「requirements-analysis」を承認します。\n')
    fireEvent.click(sendButton(card))
    await waitFor(() => expect(send.mock.calls).toEqual([['a', '見ました。「requirements-analysis」を承認します。']]))
  })

  it('does not send a request for changes until the person says what to change', async () => {
    const { send, list } = view()
    const card = await answering('直しを頼む')
    expect(words(card).value).toBe(`${CHANGE}\n\n`)
    expect(card.textContent).toContain('何を直してほしいかを、文に書き足してください。')
    // What is still to be written is said to whoever is in the box, not only shown under it.
    expect(document.getElementById(words(card).getAttribute('aria-describedby') as string)?.textContent).toBe('何を直してほしいかを、文に書き足してください。')
    expect(sendButton(card).disabled).toBe(true)
    fireEvent.submit(await form(card)) // by the Enter key, say
    await act(async () => {})
    expect(send).not.toHaveBeenCalled()
    expect(list).toHaveBeenCalledTimes(1)

    write(card, `${CHANGE}\n\n取り消しの期限を書いてください。`)
    expect(words(card).hasAttribute('aria-describedby')).toBe(false) // said: the hint is gone, and nothing points at it
    expect(card.textContent).not.toContain('何を直してほしいか')
    expect(sendButton(card).disabled).toBe(false)
    fireEvent.click(sendButton(card))
    await waitFor(() => expect(send.mock.calls).toEqual([['a', `${CHANGE}\n\n取り消しの期限を書いてください。`]]))
  })

  it('does not send an empty message', async () => {
    const { send } = view()
    const card = await answering('承認する')
    write(card, ' \n ')
    expect(sendButton(card).disabled).toBe(true)
    fireEvent.submit(await form(card))
    await act(async () => {})
    expect(send).not.toHaveBeenCalled()
  })

  it('answers a code plan with the choice that was pressed', async () => {
    const { send, onAnswered } = view({ reads: [APPROVALS_WITH_PLAN] })
    const card = await answering('Approve Plan', await planCard())
    expect((await form(card)).getAttribute('aria-label')).toBe('コードの計画の承認への答え')
    expect(words(card).value).toBe('コードの計画（u1-booking）への答え: Approve Plan')
    expect(card.textContent).not.toContain('何を直してほしいか')
    fireEvent.click(sendButton(card))
    await waitFor(() => expect(onAnswered).toHaveBeenCalledTimes(1))
    expect(send.mock.calls).toEqual([['a', 'コードの計画（u1-booking）への答え: Approve Plan']])
    expect(within(await gateCard()).queryByRole('status')).toBeNull() // the other card was not answered
  })

  it('writes the other answer when the person changes their mind, and nothing when they stop', async () => {
    const { send } = view()
    const card = await answering('承認する')
    write(card, 'half a thought')
    press(card, '直しを頼む')
    await waitFor(() => expect(words(card).value).toBe(`${CHANGE}\n\n`))
    expect(within(card).getByRole('button', { name: '直しを頼む' }).getAttribute('aria-pressed')).toBe('true')
    press(card, 'やめる')
    expect(within(card).queryByRole('form')).toBeNull()
    expect(within(card).getByRole('button', { name: '直しを頼む' }).getAttribute('aria-pressed')).toBe('false')
    expect(send).not.toHaveBeenCalled()
  })

  it('sends to the chat this page began or answered in, when the project has several', async () => {
    const { send, answered, begunAsked } = view({ lists: [[chat('new'), chat('mine', { running: true }), chat('old', { title: '' })], [chat('new'), chat('mine'), chat('old')]], begun: 'mine' })
    const card = await answering('承認する')
    const picker = within(card).getByRole('combobox', { name: '送り先のチャット' }) as HTMLSelectElement
    expect([...picker.options].map((option) => option.textContent)).toEqual(['chat new', 'chat mine（進行中）', '無題のチャット'])
    expect(picker.value).toBe('mine')
    expect(begunAsked).toHaveBeenCalledWith(PROJECT)
    fireEvent.click(sendButton(card))
    await waitFor(() => expect(send.mock.calls).toEqual([['mine', APPROVE]]))
    expect(answered.mock.calls).toEqual([[PROJECT, 'mine']])
  })

  it('sends to the chat that moved last when none was begun here, and to the one the person picks', async () => {
    const { send } = view({ lists: [[chat('new'), chat('old')]], begun: 'gone-since' })
    const card = await answering('承認する')
    const picker = within(card).getByRole('combobox', { name: '送り先のチャット' }) as HTMLSelectElement
    expect(picker.value).toBe('new')
    fireEvent.change(picker, { target: { value: 'old' } })
    fireEvent.click(sendButton(card))
    await waitFor(() => expect(send.mock.calls).toEqual([['old', APPROVE]]))
  })

  it('sends to the chat that moved last when the one begun here has gone', async () => {
    const { send } = view({ lists: [[chat('new'), chat('old')]], begun: 'gone-since' })
    const card = await answering('承認する')
    fireEvent.click(sendButton(card))
    await waitFor(() => expect(send.mock.calls).toEqual([['new', APPROVE]]))
    expect(within(card).queryByRole('alert')).toBeNull()
  })

  it('keeps the person\'s pick of a chat when the answer is begun again', async () => {
    view({ lists: [[chat('new'), chat('old')]], begun: 'new' })
    const card = await answering('承認する')
    fireEvent.change(within(card).getByRole('combobox'), { target: { value: 'old' } })
    press(card, '直しを頼む')
    await waitFor(() => expect(words(card).value).toBe(`${CHANGE}\n\n`))
    expect((within(card).getByRole('combobox') as HTMLSelectElement).value).toBe('old')
  })

  it('says a single chat is running', async () => {
    view({ lists: [[chat('a', { running: true })]] })
    const card = await answering('承認する')
    expect(card.textContent).toContain('送り先のチャット: chat a（進行中）')
  })

  it('does not send while the chat is in a turn', async () => {
    const { send, answered, onAnswered } = view({ lists: [[chat('a')], [chat('a', { running: true })], [chat('a')]] })
    const card = await answering('承認する')
    fireEvent.click(sendButton(card))
    expect((await within(card).findByRole('alert')).textContent).toBe('そのチャットは今動いています。止まってから、もう一度送ってください。')
    expect(send).not.toHaveBeenCalled()
    expect(answered).not.toHaveBeenCalled()
    expect(card.textContent).toContain('送り先のチャット: chat a（進行中）')
    expect(words(card).value).toBe(APPROVE) // still there to send

    fireEvent.click(sendButton(card)) // the turn has ended
    await waitFor(() => expect(onAnswered).toHaveBeenCalledTimes(1))
    expect(send.mock.calls).toEqual([['a', APPROVE]])
    expect(within(card).queryByRole('alert')).toBeNull()
  })

  it('does not send to a chat that has gone, and does not pick another for the person without saying', async () => {
    const { send, onAnswered } = view({ lists: [[chat('a'), chat('b')], [chat('b')]] })
    const card = await answering('承認する')
    fireEvent.click(sendButton(card))
    expect((await within(card).findByRole('alert')).textContent).toBe('選んだチャットは、もうありません。送り先を確かめて、もう一度送ってください。')
    expect(send).not.toHaveBeenCalled()
    expect(onAnswered).not.toHaveBeenCalled()
    expect(card.textContent).toContain('送り先のチャット: chat b')
    fireEvent.click(sendButton(card)) // having seen where it goes now
    await waitFor(() => expect(send.mock.calls).toEqual([['b', APPROVE]]))
  })

  it('says so when the dashboard refuses the message, and keeps it to send again', async () => {
    const { send, answered, onAnswered } = view({ result: { status: 'refused', reason: 'the session is closed' } })
    const card = await answering('承認する')
    fireEvent.click(sendButton(card))
    expect((await within(card).findByRole('alert')).textContent).toBe('チャットが受け取りませんでした（the session is closed）。')
    expect(send).toHaveBeenCalledTimes(1)
    expect(words(card).value).toBe(APPROVE)
    expect(answered).not.toHaveBeenCalled()
    expect(onAnswered).not.toHaveBeenCalled()
    expect(within(card).queryByRole('status')).toBeNull()
  })

  it('gives no reason when the dashboard gave none', async () => {
    view({ result: { status: 'refused' } })
    const card = await answering('承認する')
    fireEvent.click(sendButton(card))
    expect((await within(card).findByRole('alert')).textContent).toBe('チャットが受け取りませんでした。')
  })

  it('says so when the message never left, and keeps it to send again', async () => {
    const { answered, onAnswered } = view({ result: { status: 'transport-error' } })
    const card = await answering('承認する')
    fireEvent.click(sendButton(card))
    expect((await within(card).findByRole('alert')).textContent).toBe('送れませんでした。もう一度試してください。')
    expect(words(card).value).toBe(APPROVE)
    expect(answered).not.toHaveBeenCalled()
    expect(onAnswered).not.toHaveBeenCalled()
  })

  it('does not offer to send again blindly when nothing proves the message did not arrive', async () => {
    for (const status of ['unknown', 'response-late'] as const) {
      const { answered, onAnswered, send } = view({ result: { status } })
      const card = await answering('承認する')
      fireEvent.click(sendButton(card))
      expect((await within(card).findByRole('alert')).textContent).toBe('送れたかどうかが分かりません。もう一度送る前に、「対話」でチャットを確かめてください。')
      expect(within(card).queryByRole('form')).toBeNull() // not one press away from saying it twice
      expect(within(card).queryByRole('status')).toBeNull()
      expect(send).toHaveBeenCalledTimes(1)
      expect(answered.mock.calls).toEqual([[PROJECT, 'a']])
      expect(onAnswered.mock.calls).toEqual([['a', 'unsure']]) // the chat to look at, and that nothing proves the message left
      cleanup()
    }
  })

  it('says so when sending throws, and keeps the message', async () => {
    const { onAnswered } = view({ result: new Error('the app may not send') })
    const card = await answering('承認する')
    fireEvent.click(sendButton(card))
    expect((await within(card).findByRole('alert')).textContent).toBe('送れませんでした。通信に失敗しました。もう一度試してください。')
    expect(words(card).value).toBe(APPROVE)
    expect(onAnswered).not.toHaveBeenCalled()
    expect(sendButton(card).getAttribute('aria-busy')).toBeNull()
  })

  it('says so when the chats cannot be read, and offers nothing to send to', async () => {
    const { send } = view({ lists: [refusal(500, 'server_error'), [chat('a')]] })
    const card = await gateCard()
    press(card, '承認する')
    expect((await within(card).findByRole('alert')).textContent).toBe('チャットの一覧を読めませんでした。バックエンドで問題が起きました。もう一度試してください。')
    expect(within(card).queryByRole('textbox')).toBeNull()
    expect(within(card).queryByRole('button', { name: 'チャットへ送る' })).toBeNull()
    press(card, '承認する') // asked again
    await waitFor(() => expect(words(card).value).toBe(APPROVE))
    expect(within(card).queryByRole('alert')).toBeNull()
    expect(send).not.toHaveBeenCalled()
  })

  it('says so when the chats cannot be read just before sending, and sends nothing', async () => {
    const { send } = view({ lists: [[chat('a')], refusal(500, 'server_error')] })
    const card = await answering('承認する')
    fireEvent.click(sendButton(card))
    expect((await within(card).findByRole('alert')).textContent).toBe('送れませんでした。バックエンドで問題が起きました。もう一度試してください。')
    expect(send).not.toHaveBeenCalled()
    expect(words(card).value).toBe(APPROVE)
  })

  describe('with no chat on the project', () => {
    const reopen = (card: HTMLElement) => within(card).getByRole('button', { name: '新しいチャットで続きを頼む' })
    const asked = async (name = '承認する', card?: HTMLElement) => {
      const found = card ?? (await gateCard())
      press(found, name)
      await waitFor(() => expect(reopen(found)).toBeTruthy())
      return found
    }

    it('offers a new chat, says what is sent there, and sends nothing before the person presses', async () => {
      const { send, resume } = view({ lists: [[]] })
      const card = await asked()
      const said = (await form(card)).textContent
      expect(said).toContain('このプロジェクトのチャットがありません。先に新しいチャットを開いて、AI-DLC に作業の続きを頼みます。答えは、まだ送りません。AI-DLC がそこでもう一度聞いたら、ここから答えてください。')
      expect(said).toContain(`あなたの文として送る文: 「${RESUME}」`)
      expect(within(card).queryByRole('textbox')).toBeNull()
      expect(within(card).queryByRole('button', { name: 'チャットへ送る' })).toBeNull()
      press(card, 'やめる')
      expect(within(card).queryByRole('form')).toBeNull()
      expect([send.mock.calls, resume.mock.calls]).toEqual([[], []])
    })

    it('opens the chat once, asks AI-DLC there to go on, and leaves the approval to be given when it is asked again', async () => {
      const { send, resume, onAnswered } = view({ lists: [[]] })
      const card = await asked()
      fireEvent.click(reopen(card))
      fireEvent.submit(await form(card))
      await waitFor(() => expect(onAnswered.mock.calls).toEqual([['new', 'sent']]))
      expect(resume.mock.calls).toEqual([[PROJECT]])
      expect(send).not.toHaveBeenCalled() // the approval itself went nowhere
      expect(within(card).getByRole('status').textContent).toBe('新しいチャットで、続きを頼みました。AI-DLC がもう一度聞いたら、ここから答えてください。')
      expect(within(card).queryByRole('form')).toBeNull()
    })

    it('says to tell AI-DLC once more where the answers are written and it may still wait for the word', async () => {
      const { onAnswered } = view({ reads: [WAITING.answers], lists: [[]] })
      const card = await screen.findByRole('article', { name: /に答え終えた$/ })
      await asked('答え終えたと伝える', card)
      expect((await form(card)).textContent).not.toContain('答えは、まだ送りません')
      fireEvent.click(reopen(card))
      await waitFor(() => expect(onAnswered).toHaveBeenCalledTimes(1))
      expect(within(card).getByRole('status').textContent).toBe('新しいチャットで、続きを頼みました。AI-DLC が答えを読まずに待っていたら、もう一度ここから伝えてください。')
    })

    it('opens none where a chat has come meanwhile: the answer can go there', async () => {
      const { resume, send } = view({ lists: [[], [chat('a')]] })
      const card = await asked()
      fireEvent.click(reopen(card))
      await waitFor(() => expect(words(card).value).toBe(APPROVE))
      expect(within(card).getByRole('alert').textContent).toBe('このプロジェクトのチャットが見つかりました。送り先を確かめて、送ってください。')
      expect([resume.mock.calls, send.mock.calls]).toEqual([[], []])
    })

    it('does not take the chat the words did not get into for one to answer in', async () => {
      const { resume, onAnswered } = view({ lists: [[], [], [chat('new')]], resumed: { key: 'new', how: 'unsent', reason: 'busy' } })
      const card = await asked()
      fireEvent.click(reopen(card))
      expect((await within(card).findByRole('alert')).textContent).toBe('新しいチャットに文を送れませんでした（busy）。空のチャットが 1 つ残りました。もう一度押すと、別のチャットで送ります。')
      fireEvent.click(reopen(card))
      await waitFor(() => expect(resume).toHaveBeenCalledTimes(2))
      await act(async () => {})
      expect(within(card).queryByRole('textbox')).toBeNull()
      expect(onAnswered).not.toHaveBeenCalled()
    })

    it('says so when nothing proves the words arrived, when the folder is not sure, and when no chat could be opened', async () => {
      for (const [resumed, text, told] of [
        [{ key: 'new', how: 'unsure' }, '送れたかどうかが分かりません。「対話」で確かめてください。文が届いていなければ、そのチャットで「/aidlc --resume」と打ってください。', [['new', 'unsure']]],
        [{ key: 'new', how: 'draft' }, 'チャットのフォルダが、このプロジェクトと同じか確かめられませんでした。文は送っていません。チャットのフォルダを見てから、送ってください。', []],
        [refusal(500, 'server_error'), '新しいチャットを開けませんでした。バックエンドで問題が起きました。もう一度試してください。', []],
      ] as Array<[Begun | Error, string, unknown[]]>) {
        const { onAnswered } = view({ lists: [[]], resumed })
        const card = await asked()
        fireEvent.click(reopen(card))
        expect((await within(card).findByRole('alert')).textContent).toBe(text)
        expect(onAnswered.mock.calls).toEqual(told)
        cleanup()
      }
    })
  })

  it('says it is reading the chats while it is', async () => {
    const slow = later<Chat[]>()
    view({ lists: [slow.promise] })
    const card = await gateCard()
    press(card, '承認する')
    expect(await within(card).findByText('チャットを読んでいます…')).toBeTruthy()
    await act(async () => slow.send([chat('a')]))
    expect(words(card).value).toBe(APPROVE)
    expect(card.textContent).not.toContain('チャットを読んでいます…')
  })

  it('sends once however often the button is pressed while the message is on its way', async () => {
    const slow = later<Result>()
    const { send, onAnswered } = view({ result: slow.promise })
    const card = await answering('承認する')
    fireEvent.click(sendButton(card))
    await waitFor(() => expect(send).toHaveBeenCalledTimes(1))
    expect(sendButton(card).getAttribute('aria-busy')).toBe('true')
    fireEvent.submit(await form(card))
    fireEvent.submit(await form(card))
    await act(async () => {})
    expect(send).toHaveBeenCalledTimes(1)
    await act(async () => slow.send({ status: 'queued' }))
    expect(onAnswered).toHaveBeenCalledTimes(1)
    expect(send).toHaveBeenCalledTimes(1)
  })

  it('does nothing more for a card that left the page while its message was on its way', async () => {
    const slow = later<Result>()
    const { send, onAnswered, answered, again } = view({ reads: [APPROVALS, NONE], result: slow.promise })
    const card = await answering('承認する')
    fireEvent.click(sendButton(card))
    await waitFor(() => expect(send).toHaveBeenCalledTimes(1))
    again(1)
    await waitFor(() => expect(drawn()).toBeNull())
    await act(async () => slow.send({ status: 'dispatched' }))
    expect(onAnswered).not.toHaveBeenCalled()
    expect(answered).not.toHaveBeenCalled()
  })

  it('offers no answer on a dashboard that cannot send for a page, and says where to answer', async () => {
    for (const setting of [{ withSend: false }, { withChats: false }]) {
      const { list, onDocuments } = view(setting)
      const card = await gateCard()
      expect(within(card).getAllByRole('button').map((button) => button.textContent)).toEqual(['文書を読む'])
      expect(card.textContent).toContain('この版の Kiro Crew では、ここから答えを送れません。AI-DLC を動かしているチャットで答えてください。')
      press(card, '文書を読む')
      expect(onDocuments).toHaveBeenCalledTimes(1)
      expect(list).not.toHaveBeenCalled()
      cleanup()
    }
  })

  it('does not say where else to answer on a dashboard that can send', async () => {
    view()
    expect((await gateCard()).textContent).not.toContain('この版の Kiro Crew')
  })
})

describe('the chat an answer went to', () => {
  type Client = Parameters<typeof chats>[0]
  const client = () => ({ get: vi.fn(), post: vi.fn() }) as unknown as Client

  it('is remembered for the project, as a chat begun here is', () => {
    const mine = chats(client(), vi.fn())
    expect(mine.begun(PROJECT)).toBeNull()
    mine.answered(`${PROJECT}/`, 'chat-7')
    expect(mine.begun(PROJECT)).toBe('chat-7')
    expect(mine.begun('/work/other')).toBeNull()
    mine.answered(PROJECT, 'chat-8')
    expect(mine.begun(PROJECT)).toBe('chat-8')
  })

  it('is not needed where the browser keeps nothing', () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('no storage')
    })
    try {
      expect(() => chats(client(), vi.fn()).answered(PROJECT, 'chat-7')).not.toThrow()
    } finally {
      setItem.mockRestore()
    }
  })

  it('is called by its title, or says it has none', () => {
    expect(chatName(chat('a'))).toBe('chat a')
    expect(chatName(chat('a', { title: '' }))).toBe('無題のチャット')
  })
})

describe('asking the backend', () => {
  it('reads what waits for the project and nothing else', async () => {
    const get = vi.fn(async () => ({ project: PROJECT, ...APPROVALS_WITH_PLAN }))
    const post = vi.fn()
    expect(await board({ get, post } as unknown as Parameters<typeof board>[0]).approvals(PROJECT)).toEqual(APPROVALS_WITH_PLAN)
    expect(get.mock.calls).toEqual([[`/apps/aidlc-board/api/approvals?project=${encodeURIComponent(PROJECT)}`]])
    expect(post).not.toHaveBeenCalled()
  })
})

describe('the approvals on the page', () => {
  const SLOTS = '/api/chat/slots'
  const row = (key: string, more: Record<string, unknown> = {}) => ({ key, title: `chat ${key}`, project: PROJECT, running: false, needs_full_chat: false, ...more })

  function page({ rows = [row('chat-1', { last_activity_ts: 2 }), row('chat-0', { last_activity_ts: 1 })] as unknown[], reads = [APPROVALS] as Approvals[], project = PROJECT } = {}) {
    window.localStorage.setItem('aidlc-board:project', project)
    let read = 0
    const get = vi.fn(async (path: string): Promise<unknown> => {
      if (path === SLOTS) return rows
      if (path.startsWith('/apps/aidlc-board/api/approvals?')) return { project, ...reads[Math.min(read++, reads.length - 1)] }
      if (path.startsWith('/apps/aidlc-board/api/progress?')) return { project, records: PROGRESS }
      if (path.startsWith('/apps/aidlc-board/api/setup?')) return SETUP.chosen
      if (path.startsWith('/apps/aidlc-board/api/questions?')) return { project, files: FILES }
      if (path.startsWith('/apps/aidlc-board/api/questions/file?')) return FILE
      throw refusal(404, 'not_found')
    })
    const post = vi.fn()
    setApi({ get, post })
    render(<App />)
    return { get, post }
  }
  const asked = (get: ReturnType<typeof page>['get'], start: string) => get.mock.calls.filter(([path]) => path.startsWith(start)).length
  const tab = (name: string) => screen.getByRole('tab', { name })
  const embedded = () => [...document.querySelectorAll('[data-chat-embed]')].map((one) => one.getAttribute('data-chat-embed'))

  it('are read for the project, and shown under the line that says whose move it is, before the progress and the tabs', async () => {
    const { get } = page()
    const card = await gateCard()
    expect(get.mock.calls.map(([path]) => path)).toContain(`/apps/aidlc-board/api/approvals?project=${encodeURIComponent(PROJECT)}`)
    const after = (one: Element, other: Element) => Boolean(one.compareDocumentPosition(other) & Node.DOCUMENT_POSITION_FOLLOWING)
    const progress = await screen.findByRole('region', { name: '進みぐあい' })
    expect(after(screen.getByRole('region', { name: '次にすること' }), card)).toBe(true)
    expect(after(card, progress)).toBe(true)
    expect(after(progress, screen.getByRole('tablist'))).toBe(true)
  })

  it('open the documents when the person wants to read them', async () => {
    page()
    press(await gateCard(), '文書を読む')
    expect(tab('文書').getAttribute('aria-selected')).toBe('true')
    expect(document.getElementById('ab-panel-documents')?.hidden).toBe(false)
  })

  it('send through the dashboard, as the person, and then show the chat the answer went to', async () => {
    const { post } = page()
    const card = await answering('承認する')
    expect(card.querySelector('select')?.value).toBe('chat-1') // the chat that moved last
    fireEvent.change(within(card).getByRole('combobox'), { target: { value: 'chat-0' } })
    fireEvent.click(sendButton(card))
    await waitFor(() => expect(sends).toEqual([['chat-0', APPROVE]])) // the chat and the words: nothing that steers a running turn
    await waitFor(() => expect(tab('対話').getAttribute('aria-selected')).toBe('true'))
    await waitFor(() => expect(embedded()).toEqual(['chat-0']))
    expect(post).not.toHaveBeenCalled() // not through this app's backend, and not by a call of the page's own
    expect(launches).toEqual([]) // and the dashboard stays on this page
  })

  it('show the chat the answer went to when the chat tab is already open on another', async () => {
    page()
    fireEvent.click(tab('対話'))
    await waitFor(() => expect(embedded()).toEqual(['chat-1']))
    const card = await answering('承認する')
    fireEvent.change(within(card).getByRole('combobox'), { target: { value: 'chat-0' } })
    fireEvent.click(sendButton(card))
    await waitFor(() => expect(embedded()).toEqual(['chat-0']))
  })

  it('show the chat the answer went to when the person had turned from it to another', async () => {
    page()
    fireEvent.change(within(await answering('承認する')).getByRole('combobox'), { target: { value: 'chat-0' } })
    fireEvent.click(sendButton(await gateCard()))
    await waitFor(() => expect(embedded()).toEqual(['chat-0'])) // from here on, the chat answered in
    fireEvent.change(screen.getByRole('combobox', { name: '見るチャット' }), { target: { value: 'chat-1' } })
    await waitFor(() => expect(embedded()).toEqual(['chat-1']))

    fireEvent.click(sendButton(await answering('承認する'))) // to the chat answered in before: no chat is new to the page
    await waitFor(() => expect(sends).toEqual([['chat-0', APPROVE], ['chat-0', APPROVE]]))
    await waitFor(() => expect(embedded()).toEqual(['chat-0']))
  })

  it('show the chat to look at when nothing proves the answer arrived', async () => {
    hostSessions.answer = () => ({ status: 'response-late' })
    page()
    fireEvent.click(tab('対話'))
    await waitFor(() => expect(embedded()).toEqual(['chat-1']))
    const card = await answering('承認する')
    fireEvent.change(within(card).getByRole('combobox'), { target: { value: 'chat-0' } })
    fireEvent.click(sendButton(card))
    await waitFor(() => expect(embedded()).toEqual(['chat-0']))
    expect(tab('対話').getAttribute('aria-selected')).toBe('true')
    expect(within(card).getByRole('alert').textContent).toContain('送れたかどうかが分かりません')
  })

  it('are read again, with the progress, when a turn of the chat on show ends', async () => {
    const { get } = page({ reads: [APPROVALS, NONE] })
    await gateCard()
    fireEvent.click(tab('対話'))
    await waitFor(() => expect(embedded()).toEqual(['chat-1']))
    const embed = () => embeds.get('chat-1')!
    act(() => embed().read({ at: 1, running: false }))
    act(() => embed().read({ at: 2, running: true })) // a turn begins: the records have not changed yet
    await act(async () => {})
    expect([asked(get, '/apps/aidlc-board/api/approvals?'), asked(get, '/apps/aidlc-board/api/progress?')]).toEqual([1, 1])

    act(() => embed().read({ at: 3, running: false })) // and ends
    await waitFor(() => expect(drawn()).toBeNull())
    await waitFor(() => expect(asked(get, '/apps/aidlc-board/api/progress?')).toBe(2))
    expect(asked(get, '/apps/aidlc-board/api/approvals?')).toBe(2)
    act(() => embed().read({ at: 4, running: false })) // nothing ended: nothing is read
    await act(async () => {})
    expect(asked(get, '/apps/aidlc-board/api/approvals?')).toBe(2)
  })

  it('offer no answer where the dashboard has no way to send for a page, or this app may not use it', async () => {
    setHostSessions(false)
    page()
    expect(within(await gateCard()).queryByRole('button', { name: '承認する' })).toBeNull()
    cleanup()

    setHostSessions(true)
    hostSessions.may = false
    page()
    const card = await gateCard()
    expect(within(card).queryByRole('button', { name: '承認する' })).toBeNull()
    expect(card.textContent).toContain('ここから答えを送れません')
    expect(sends).toEqual([])
  })

  it('do not take the chat an answer went to along to another project', async () => {
    const rows: unknown[] = [row('chat-1', { last_activity_ts: 2 }), row('chat-0', { last_activity_ts: 1 })]
    page({ rows })
    const card = await answering('承認する')
    fireEvent.change(within(card).getByRole('combobox'), { target: { value: 'chat-0' } })
    fireEvent.click(sendButton(card))
    await waitFor(() => expect(embedded()).toEqual(['chat-0']))

    // The chat answered in now works on the other project, where another chat moved last.
    const there = { project: '/work/picked' }
    rows.splice(0, rows.length, row('other', { ...there, last_activity_ts: 3 }), row('chat-0', { ...there, last_activity_ts: 1 }))
    fireEvent.click(screen.getByRole('button', { name: 'プロジェクトを選ぶ' }))
    fireEvent.click(screen.getByRole('button', { name: 'pick /work/picked' }))
    await waitFor(() => expect(embedded()).toEqual(['other'])) // no answer was sent for this project
  })

  it('start afresh on another project', async () => {
    const { get } = page({ reads: [APPROVALS, APPROVALS] }) // the other project waits on a stage of the same name
    const card = await answering('直しを頼む')
    write(card, 'half an answer')
    fireEvent.click(screen.getByRole('button', { name: 'プロジェクトを選ぶ' }))
    fireEvent.click(screen.getByRole('button', { name: 'pick /work/picked' }))
    const read = `/apps/aidlc-board/api/approvals?project=${encodeURIComponent('/work/picked')}`
    await waitFor(() => expect(get.mock.calls.map(([path]) => path)).toContain(read))
    await gateCard()
    await act(async () => {})
    expect(screen.queryByRole('textbox', { name: /チャットへ送る文/ })).toBeNull() // what was being written for one project is not offered to the other
    expect(within(await gateCard()).queryByRole('form')).toBeNull()
  })
})
