import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CONFIRM_AFTER, GuideView, WATCH_EVERY } from '../src/GuideView'
import type { Chat, Send } from '../src/chats'
import type { Known } from '../src/next'
import { APPROVALS, PROGRESS, SETUP } from './sample'

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  seen('visible')
})

const PROJECT = '/work/demo'
const NONE = { ...APPROVALS, approvals: [] }
const CONTINUE = 'AI-DLC の続きをお願いします。'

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

/** Whether the page is in front of the person, as the browser tells it. */
function seen(state: 'visible' | 'hidden') {
  Object.defineProperty(document, 'visibilityState', { value: state, configurable: true })
}

const chat = (key: string, more: Partial<Chat> = {}): Chat => ({ key, title: `chat ${key}`, running: false, elsewhere: false, ...more })
const STILL = [chat('a')]
const AT_WORK = [chat('a', { running: true })]

type Listing = Chat[] | Error | Promise<Chat[]>
type Result = Awaited<ReturnType<Send>>

interface Setting {
  /** The project's chats, one list for each time they are asked for (the last one from then on). */
  lists?: Listing[]
  /** What the page has read: work in hand and nothing that waits, unless the test says otherwise. */
  known?: Partial<Omit<Known, 'running'>>
  withChats?: boolean
  withSend?: boolean
}

interface Drawing {
  again?: number
  sent?: { key: string } | null
  /** The dashboard handed the page its functions anew. */
  fresh?: boolean
}

function view({ lists = [STILL], known = {}, withChats = true, withSend = true }: Setting = {}) {
  let asked = 0
  const list = vi.fn(async (_project: string) => {
    const answer = lists[Math.min(asked++, lists.length - 1)]
    if (answer instanceof Error) throw answer
    return answer
  })
  const fake = { list, begun: vi.fn((_project: string) => null), answered: vi.fn() }
  const send = vi.fn(async (_key: string, _message: string): Promise<Result> => ({ status: 'dispatched' }))
  const on = { chat: vi.fn(), again: vi.fn(), answered: vi.fn() }
  const draw = ({ again = 0, sent = null, fresh = false }: Drawing = {}) => (
    <GuideView
      project={PROJECT}
      known={{ setup: SETUP.chosen, records: PROGRESS, waiting: NONE, ...known }}
      chats={withChats ? (fresh ? { ...fake } : fake) : null}
      send={withSend ? send : undefined}
      again={again}
      sent={sent}
      onChat={on.chat}
      onAgain={fresh ? () => on.again() : on.again}
      onAnswered={on.answered}
    />
  )
  const drawn = render(draw())
  return { list, send, on, answered: fake.answered, redraw: (next: Drawing) => drawn.rerender(draw(next)), ...drawn }
}

const guide = () => screen.getByRole('region', { name: '次にすること' })
const mark = () => guide().querySelector('.ab-guide-mark') as HTMLElement
const title = () => within(guide()).getByRole('heading').textContent
const buttons = () => within(guide()).getAllByRole('button').map((button) => button.textContent)
const press = (name: string) => fireEvent.click(within(guide()).getByRole('button', { name }))
/** Let what was asked for come back. */
const settle = () => act(async () => {})
/** Let that much time go by, with what was asked for in it coming back. */
const pass = (time: number) => act(async () => void (await vi.advanceTimersByTimeAsync(time)))

describe('the line at the top of the page', () => {
  it('says nothing before enough is read to say whose move it is', async () => {
    const { list, container } = view({ known: { records: null, waiting: null } })
    await waitFor(() => expect(list).toHaveBeenCalledTimes(1))
    await settle()
    expect(container.textContent).toBe('')
  })

  it('says it is the person\'s move when something waits, and names what the page says in words that are read out', async () => {
    const { on } = view({ known: { waiting: APPROVALS }, lists: [AT_WORK] })
    await settle()
    expect([guide().dataset.turn, mark().textContent, title()]).toEqual(['you', 'あなたの番', '下の 1 件に答えてください。'])
    expect(within(guide()).getByRole('status').textContent).toBe('下の 1 件に答えてください。答えると、AI-DLC が先へ進みます。')
    expect(mark().hasAttribute('data-live')).toBe(false) // the mark moves only for AI-DLC at work
    expect(buttons()).toEqual(['読み直す']) // what waits is right under the line: no button leads there
    press('読み直す')
    expect(on.again).toHaveBeenCalledTimes(1)
  })

  it('says AI-DLC is at work while a chat of the project is in a turn, and shows the chat when asked', async () => {
    const { list, on } = view({ lists: [[chat('a'), chat('b', { running: true })]] })
    await settle()
    expect(list).toHaveBeenCalledWith(PROJECT)
    expect([guide().dataset.turn, mark().textContent, title()]).toEqual(['aidlc', 'AI-DLC の番', '今は、AI-DLC が進めています。'])
    expect(mark().hasAttribute('data-live')).toBe(true)
    expect(buttons()).toEqual(['対話を見る', '読み直す'])
    press('対話を見る')
    expect(on.chat).toHaveBeenCalledTimes(1)
  })

  it('claims nothing about AI-DLC where the chats cannot be read, or the dashboard has no way to list them', async () => {
    view({ lists: [refusal(500, 'server_error')] })
    await settle()
    expect([guide().dataset.turn, mark().textContent, title()]).toEqual(['none', '待ちなし', '今、あなたを待っているものはありません。'])
    expect(buttons()).toEqual(['対話を見る', '読み直す'])
    cleanup()

    const old = view({ withChats: false })
    await settle()
    expect(mark().textContent).toBe('待ちなし')
    expect(old.list).not.toHaveBeenCalled()
  })

  it('reads the chats again when the work may have moved on, and drops an answer that comes back after a newer one', async () => {
    const slow = later<Chat[]>()
    const { list, redraw } = view({ lists: [slow.promise, AT_WORK] })
    redraw({ again: 1 })
    await settle()
    expect(list).toHaveBeenCalledTimes(2)
    expect(mark().textContent).toBe('AI-DLC の番')
    await act(async () => slow.send(STILL))
    expect(mark().textContent).toBe('AI-DLC の番')
    redraw({ again: 1 }) // drawn again with nothing new: not read again
    await settle()
    expect(list).toHaveBeenCalledTimes(2)
  })

  it('does not read again because the dashboard handed the page its functions anew', async () => {
    const { list, redraw } = view()
    await settle()
    redraw({ fresh: true })
    redraw({ fresh: true })
    await settle()
    expect(list).toHaveBeenCalledTimes(1)
  })
})

describe('asking AI-DLC to go on', () => {
  it('is offered when no chat is in a turn and nothing waits, and sends the message the person saw to their chat', async () => {
    const { send, on, answered } = view()
    await settle()
    expect([guide().dataset.turn, mark().textContent, title()]).toEqual(['you', '止まっています', 'AI-DLC は今、動いていません。'])
    expect(buttons()).toEqual(['読み直す', '対話を見る', '続きを頼む'])
    expect(guide().querySelector('button[data-primary]')?.textContent).toBe('続きを頼む')
    expect(within(guide()).queryByRole('form')).toBeNull() // nothing is written before the person asks

    press('続きを頼む')
    const form = await within(guide()).findByRole('form', { name: 'AI-DLC に続きを頼む文' })
    const words = (await within(form).findByRole('textbox')) as HTMLTextAreaElement
    expect(words.value).toBe(CONTINUE)
    expect(send).not.toHaveBeenCalled() // written for the person to read, not sent

    fireEvent.click(within(form).getByRole('button', { name: 'チャットへ送る' }))
    await waitFor(() => expect(send.mock.calls).toEqual([['a', CONTINUE]]))
    await waitFor(() => expect(on.answered.mock.calls).toEqual([['a']]))
    expect(answered).toHaveBeenCalledWith(PROJECT, 'a')
  })

  it('is offered for work that was set aside, without sending the person to the chat first', async () => {
    view({ known: { records: [{ ...PROGRESS[0], parked: true }] } })
    await settle()
    expect([mark().textContent, title()]).toEqual(['止めてあります', 'この作業は、いったん止めてあります。'])
    expect(buttons()).toEqual(['読み直す', '続きを頼む'])
  })

  it('is left to the chat where the page cannot send for the person', async () => {
    const { on } = view({ withSend: false })
    await settle()
    expect(mark().textContent).toBe('止まっています')
    expect(buttons()).toEqual(['対話を見る', '読み直す'])
    press('対話を見る')
    expect(on.chat).toHaveBeenCalledTimes(1)
    cleanup()

    view({ withSend: false, known: { records: [{ ...PROGRESS[0], parked: true }] } })
    await settle()
    expect(buttons()).toEqual(['対話を見る', '読み直す']) // work set aside is asked to go on in the chat too
  })
})

describe('the turn of a chat', () => {
  it('is taken to have begun when the page sends a message, and looked at a moment later', async () => {
    vi.useFakeTimers()
    const { list, on, redraw } = view({ lists: [STILL, AT_WORK] })
    await settle()
    expect(mark().textContent).toBe('止まっています')

    redraw({ sent: { key: 'a' } })
    expect(mark().textContent).toBe('AI-DLC の番') // at once: the person is not offered to ask twice
    expect(list).toHaveBeenCalledTimes(1)
    await pass(CONFIRM_AFTER - 1)
    expect(list).toHaveBeenCalledTimes(1)
    await pass(1)
    expect(list).toHaveBeenCalledTimes(2)
    expect(mark().textContent).toBe('AI-DLC の番')
    expect(on.again).not.toHaveBeenCalled()
  })

  it('that did not begin, or is over already, has the page read everything again', async () => {
    vi.useFakeTimers()
    const { on, redraw } = view({ lists: [STILL] })
    await settle()
    redraw({ sent: { key: 'a' } })
    await pass(CONFIRM_AFTER)
    expect(mark().textContent).toBe('止まっています')
    expect(on.again).toHaveBeenCalledTimes(1)
  })

  it('is watched while it goes on, and the page reads everything again when it has ended', async () => {
    vi.useFakeTimers()
    const { list, on } = view({ lists: [AT_WORK, AT_WORK, STILL] })
    await settle()
    expect(mark().textContent).toBe('AI-DLC の番')
    await pass(WATCH_EVERY)
    expect(list).toHaveBeenCalledTimes(2)
    expect(on.again).not.toHaveBeenCalled() // still going on

    await pass(WATCH_EVERY)
    expect(list).toHaveBeenCalledTimes(3)
    expect(on.again).toHaveBeenCalledTimes(1) // ended: the records may have changed
    expect(mark().textContent).toBe('止まっています')

    await pass(WATCH_EVERY * 3)
    expect(list).toHaveBeenCalledTimes(3) // nothing goes on: nothing is watched
    expect(on.again).toHaveBeenCalledTimes(1)
  })

  it('is not watched while the page is out of sight; coming back reads everything again', async () => {
    vi.useFakeTimers()
    const { list, on } = view({ lists: [AT_WORK] })
    await settle()
    seen('hidden')
    document.dispatchEvent(new Event('visibilitychange'))
    await pass(WATCH_EVERY * 2)
    expect(list).toHaveBeenCalledTimes(1)
    expect(on.again).not.toHaveBeenCalled()

    seen('visible')
    document.dispatchEvent(new Event('visibilitychange'))
    expect(on.again).toHaveBeenCalledTimes(1)
  })

  it('is not watched, and nothing is told, once the line is gone', async () => {
    vi.useFakeTimers()
    const slow = later<Chat[]>()
    const { list, on, unmount } = view({ lists: [AT_WORK, slow.promise] })
    await settle()
    await pass(WATCH_EVERY)
    expect(list).toHaveBeenCalledTimes(2) // a reading is on its way
    unmount()
    await act(async () => slow.send(STILL)) // the turn ended: of a project no longer shown, that says nothing
    await pass(WATCH_EVERY * 2)
    document.dispatchEvent(new Event('visibilitychange'))
    expect(list).toHaveBeenCalledTimes(2)
    expect(on.again).not.toHaveBeenCalled()
  })
})
