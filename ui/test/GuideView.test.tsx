import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CONFIRM_AFTER, GuideView, PRESSED_FOR, READ_WITHIN, WATCH_EVERY } from '../src/GuideView'
import { RESUME, type Begun, type Chat, type Send, type Started } from '../src/chats'
import { STYLES } from '../src/styles'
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
  known?: Partial<Omit<Known, 'running' | 'told' | 'started'>>
  /** The chat new work was started in, as the browser remembers it. */
  started?: Started | null
  withChats?: boolean
  withSend?: boolean
}

interface Drawing {
  again?: number
  sent?: { key: string; sure: boolean } | null
  /** The dashboard handed the page its functions anew. */
  fresh?: boolean
  /** The dashboard hands the page no chats at this drawing. */
  bare?: boolean
}

function view({ lists = [STILL], known = {}, started = null, withChats = true, withSend = true }: Setting = {}) {
  let asked = 0
  const list = vi.fn(async (_project: string) => {
    const answer = lists[Math.min(asked++, lists.length - 1)]
    if (answer instanceof Error) throw answer
    return answer
  })
  const fake = { list, begun: vi.fn((_project: string) => null), answered: vi.fn(), resume: vi.fn(async (_project: string): Promise<Begun> => ({ key: 'new', how: 'sent' })), started: vi.fn((_project: string) => started) }
  const send = vi.fn(async (_key: string, _message: string): Promise<Result> => ({ status: 'dispatched' }))
  const on = { chat: vi.fn(), again: vi.fn(), answered: vi.fn() }
  const draw = ({ again = 0, sent = null, fresh = false, bare = false }: Drawing = {}) => (
    <GuideView
      project={PROJECT}
      known={{ setup: SETUP.chosen, records: PROGRESS, waiting: NONE, ...known }}
      chats={withChats && !bare ? (fresh ? { ...fake } : fake) : null}
      send={withSend ? send : undefined}
      again={again}
      sent={sent}
      onChat={on.chat}
      onAgain={fresh ? () => on.again() : on.again}
      onAnswered={on.answered}
    />
  )
  const drawn = render(draw())
  return { list, send, on, answered: fake.answered, resume: fake.resume, redraw: (next: Drawing) => drawn.rerender(draw(next)), ...drawn }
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
    // Whose move it is is said with the line: the mark beside it is for the eye only.
    expect(within(guide()).getByRole('status').textContent).toBe('あなたの番。下の 1 件に答えてください。答えると、AI-DLC が先へ進みます。')
    expect(mark().getAttribute('aria-hidden')).toBe('true')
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
    expect([guide().dataset.turn, mark().textContent, title()]).toEqual(['none', '待つものなし', '今、あなたを待っているものはありません。'])
    expect(buttons()).toEqual(['対話を見る', '読み直す'])
    cleanup()

    const old = view({ withChats: false })
    await settle()
    expect(mark().textContent).toBe('待つものなし')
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

describe('new work that was started and has no record yet', () => {
  const line = () => [guide().dataset.turn, mark().textContent, title()]
  const STANDS = ['you', '止まっています', '始めたチャットは今、動いていません。']
  const ended = { ...PROGRESS[0], current: { ...PROGRESS[0].current, status: 'Completed' } }

  it('leads to the chat it was started in, though the page was opened anew', async () => {
    const { on } = view({ known: { records: [] }, started: { key: 'a', works: 0 } })
    await settle()
    expect(line()).toEqual(STANDS)
    expect(buttons()).toEqual(['対話を見る', '読み直す'])
    expect([...guide().querySelectorAll('button[data-primary]')].map((button) => button.textContent)).toEqual(['対話を見る'])
    press('対話を見る')
    expect(on.chat).toHaveBeenCalledTimes(1)
    cleanup()

    view({ known: { records: [ended] }, started: { key: 'a', works: 1 } }) // beside work that is over
    await settle()
    expect(line()).toEqual(STANDS)
  })

  it('is told no more once the work is there, or the chat is gone', async () => {
    view({ known: { records: [ended] }, started: { key: 'a', works: 0 } })
    await settle()
    expect(line()[1]).toBe('完了')
    cleanup()
    view({ known: { records: [] }, started: { key: 'gone', works: 0 } })
    await settle()
    expect(line()[1]).toBe('あなたの番')
    cleanup()
    view({ started: { key: 'a', works: PROGRESS.length } }) // work in hand is told of as it is
    await settle()
    expect(title()).toBe('AI-DLC は今、動いていません。')
  })
})

describe('asking AI-DLC to go on', () => {
  it('opens a new chat where the project has none', async () => {
    const { resume, send, on } = view({ lists: [[]] })
    await settle()
    press('続きを頼む')
    const form = await within(guide()).findByRole('form', { name: 'AI-DLC に続きを頼む文' })
    fireEvent.click(await within(form).findByRole('button', { name: '新しいチャットで続きを頼む' }))
    expect(form.textContent).toContain(RESUME)
    expect(form.textContent).not.toContain('もう一度聞いたら') // nothing is being asked: there is nothing to ask again
    await waitFor(() => expect(on.answered.mock.calls).toEqual([['new', 'sent']]))
    expect(resume.mock.calls).toEqual([[PROJECT]])
    expect(send).not.toHaveBeenCalled()
    expect(guide().textContent).toContain('新しいチャットで、続きを頼みました。続きは「対話」に出ます。')
  })

  it('is offered when no chat is in a turn and nothing waits, and sends the message the person saw to their chat', async () => {
    const { send, on, answered } = view()
    await settle()
    expect([guide().dataset.turn, mark().textContent, title()]).toEqual(['you', '止まっています', 'AI-DLC は今、動いていません。'])
    // In the order to do them: look at the chat first, which is the button that stands out; reading again comes last.
    expect(buttons()).toEqual(['対話を見る', '続きを頼む', '読み直す'])
    expect([...guide().querySelectorAll('button[data-primary]')].map((button) => button.textContent)).toEqual(['対話を見る'])
    expect(within(guide()).queryByRole('form')).toBeNull() // nothing is written before the person asks

    press('続きを頼む')
    const form = await within(guide()).findByRole('form', { name: 'AI-DLC に続きを頼む文' })
    const words = (await within(form).findByRole('textbox')) as HTMLTextAreaElement
    expect(words.value).toBe(CONTINUE)
    expect(send).not.toHaveBeenCalled() // written for the person to read, not sent
    // With one chat there is no pick to make: the form says only what to do where that chat will not do.
    expect(form.textContent).toContain('新しいチャットで続けるときは、そこで「/aidlc --resume」と打ちます。')
    expect(form.textContent).not.toContain('送り先は、')
    // What is typed is one piece, so that no line ends inside it: a command cut in two is typed with a blank in it.
    const typed = [...form.querySelectorAll('code')].map((code) => [code.textContent, code.className])
    expect(typed).toEqual([['/aidlc --resume', 'ab-typed']])
    expect(STYLES).toMatch(/\.ab-typed \{[^}]*white-space: nowrap;/)
    // Two hyphens side by side read as one long dash in some fonts: they are set apart.
    expect(STYLES).toMatch(/\.ab-typed \{[^}]*letter-spacing: 0\.06em;/)

    fireEvent.click(within(form).getByRole('button', { name: 'チャットへ送る' }))
    await waitFor(() => expect(send.mock.calls).toEqual([['a', CONTINUE]]))
    await waitFor(() => expect(on.answered.mock.calls).toEqual([['a', 'sent']]))
    expect(answered).toHaveBeenCalledWith(PROJECT, 'a')
  })

  it('says which chat to pick where there are several: the words go on with the work only in a chat that ran AI-DLC for it', async () => {
    view({ lists: [[chat('a'), chat('b')]] })
    await waitFor(() => expect(mark().textContent).toBe('止まっています'))
    press('続きを頼む')
    const form = await within(guide()).findByRole('form', { name: 'AI-DLC に続きを頼む文' })
    await within(form).findByRole('combobox', { name: '送り先のチャット' })
    expect(form.textContent).toContain('送り先は、この作業で AI-DLC を動かしていたチャットにしてください。新しいチャットで続けるときは、そこで「/aidlc --resume」と打ちます。')
  })

  it('is offered for work that was set aside, without sending the person to the chat first', async () => {
    view({ known: { records: [{ ...PROGRESS[0], parked: true }] } })
    await settle()
    expect([mark().textContent, title()]).toEqual(['止めてあります', 'この作業は、いったん止めてあります。'])
    expect(buttons()).toEqual(['続きを頼む', '読み直す'])
    expect([...guide().querySelectorAll('button[data-primary]')].map((button) => button.textContent)).toEqual(['続きを頼む'])
  })

  it('is left to the chat where the page cannot send for the person', async () => {
    const { on } = view({ withSend: false })
    await settle()
    expect(mark().textContent).toBe('止まっています')
    expect(buttons()).toEqual(['対話を見る', '読み直す'])
    expect(guide().querySelector('button[data-primary]')?.textContent).toBe('対話を見る')
    press('対話を見る')
    expect(on.chat).toHaveBeenCalledTimes(1)
    cleanup()

    view({ withSend: false, known: { records: [{ ...PROGRESS[0], parked: true }] } })
    await settle()
    expect(buttons()).toEqual(['対話を見る', '読み直す']) // work set aside is asked to go on in the chat too
  })
})

describe('reading again', () => {
  it('shows for a moment that the button was pressed, whatever the reading changes', async () => {
    vi.useFakeTimers()
    const { on } = view({ known: { waiting: APPROVALS } })
    await settle()
    const button = () => within(guide()).getByRole('button', { name: '読み直す' })
    expect(button().getAttribute('aria-busy')).toBeNull()
    press('読み直す')
    expect(on.again).toHaveBeenCalledTimes(1)
    expect(button().getAttribute('aria-busy')).toBe('true')
    await pass(PRESSED_FOR - 1)
    expect(button().getAttribute('aria-busy')).toBe('true')
    await pass(1)
    expect(button().getAttribute('aria-busy')).toBeNull()
  })
})

describe('the turn of a chat', () => {
  it('is taken to have begun when the page sends a message, and looked at a moment later', async () => {
    vi.useFakeTimers()
    const { list, on, redraw } = view({ lists: [STILL, AT_WORK] })
    await settle()
    expect(mark().textContent).toBe('止まっています')

    redraw({ sent: { key: 'a', sure: true } })
    // At once: the person is not offered to ask twice, and reads that the message left.
    expect([mark().textContent, title()]).toEqual(['AI-DLC の番', '送りました。あとは AI-DLC が進めます。'])
    expect(list).toHaveBeenCalledTimes(1)
    await pass(CONFIRM_AFTER - 1)
    expect(list).toHaveBeenCalledTimes(1)
    await pass(1)
    expect(list).toHaveBeenCalledTimes(2)
    expect([mark().textContent, title()]).toEqual(['AI-DLC の番', '送りました。あとは AI-DLC が進めます。'])
    expect(on.again).not.toHaveBeenCalled()
  })

  it('keeps what the page said of its message while the chat list cannot show the turn yet', async () => {
    vi.useFakeTimers()
    const { list, on, redraw } = view({ lists: [STILL, STILL, AT_WORK] })
    await settle()
    const message = { key: 'a', sure: true }
    redraw({ sent: message })
    expect(title()).toBe('送りました。あとは AI-DLC が進めます。')
    // The page reads everything again a moment after the message (the person came back to it, or another turn ended): the list is still the old one.
    redraw({ sent: message, again: 1 })
    await settle()
    expect(list).toHaveBeenCalledTimes(2)
    expect(title()).toBe('送りました。あとは AI-DLC が進めます。') // not taken back
    await pass(CONFIRM_AFTER)
    expect(list).toHaveBeenCalledTimes(3)
    expect(title()).toBe('送りました。あとは AI-DLC が進めます。')
    expect(on.again).not.toHaveBeenCalled()
  })

  it('is said once for a message: not again when the dashboard takes the chats away and hands them back', async () => {
    vi.useFakeTimers()
    const { list, on, redraw } = view({ lists: [STILL, AT_WORK, STILL] })
    await settle()
    const message = { key: 'a', sure: true }
    redraw({ sent: message })
    await pass(CONFIRM_AFTER)
    await pass(WATCH_EVERY)
    expect(on.again).toHaveBeenCalledTimes(1) // the turn of that message ended
    expect(mark().textContent).toBe('止まっています')
    const read = list.mock.calls.length

    // The message is still the last one the page sent. Nothing new left the page.
    redraw({ sent: message, bare: true })
    await settle()
    expect(title()).not.toBe('送りました。あとは AI-DLC が進めます。')
    redraw({ sent: message })
    await settle()
    expect([mark().textContent, title()]).toEqual(['止まっています', 'AI-DLC は今、動いていません。'])
    expect(list).toHaveBeenCalledTimes(read + 1) // read once for the chats that came back
    await pass(CONFIRM_AFTER)
    expect(list).toHaveBeenCalledTimes(read + 1) // and no reading that looks for a turn of the old message
    expect(on.again).toHaveBeenCalledTimes(1)
  })

  it('comes before what the records still say waits, until it is seen to have ended', async () => {
    vi.useFakeTimers()
    const { on, redraw } = view({ known: { waiting: APPROVALS }, lists: [STILL, AT_WORK, STILL] })
    await settle()
    expect(title()).toBe('下の 1 件に答えてください。')
    redraw({ sent: { key: 'a', sure: true } }) // the answer to that one went out
    expect(title()).toBe('送りました。あとは AI-DLC が進めます。')
    await pass(CONFIRM_AFTER)
    expect(title()).toBe('送りました。あとは AI-DLC が進めます。')
    await pass(WATCH_EVERY)
    expect(on.again).toHaveBeenCalledTimes(1) // ended: the page reads what waits now
    expect(title()).toBe('下の 1 件に答えてください。') // until then the line says what the records say
  })

  it('is the page\'s own message only for the turn that message began', async () => {
    vi.useFakeTimers()
    const { redraw } = view({ lists: [STILL, AT_WORK, STILL, AT_WORK] })
    await settle()
    const message = { key: 'a', sure: true }
    redraw({ sent: message })
    await pass(CONFIRM_AFTER)
    await pass(WATCH_EVERY) // that turn has ended
    expect(mark().textContent).toBe('止まっています')
    redraw({ sent: message, again: 1 }) // a turn goes on again: one the page did not begin
    await settle()
    expect(title()).toBe('今は、AI-DLC が進めています。')
  })

  it('is not claimed where nothing proves the message left: the chats are read a moment later, and say', async () => {
    vi.useFakeTimers()
    const { list, on, redraw } = view({ lists: [STILL, AT_WORK] })
    await settle()
    redraw({ sent: { key: 'a', sure: false } })
    expect(mark().textContent).toBe('止まっています') // the warning under the button stays on the page
    expect(buttons()).toEqual(['対話を見る', '続きを頼む', '読み直す'])
    await pass(CONFIRM_AFTER)
    expect(list).toHaveBeenCalledTimes(2)
    expect([mark().textContent, title()]).toEqual(['AI-DLC の番', '今は、AI-DLC が進めています。']) // it did arrive
    expect(on.again).not.toHaveBeenCalled()
  })

  it('that did not begin, or is over already, has the page read everything again', async () => {
    vi.useFakeTimers()
    const { on, redraw } = view({ lists: [STILL] })
    await settle()
    redraw({ sent: { key: 'a', sure: true } })
    await pass(CONFIRM_AFTER)
    expect(mark().textContent).toBe('止まっています')
    expect(on.again).toHaveBeenCalledTimes(1)
    cleanup()

    const unsure = view({ lists: [STILL] })
    await settle()
    unsure.redraw({ sent: { key: 'a', sure: false } })
    await pass(CONFIRM_AFTER)
    expect(unsure.on.again).toHaveBeenCalledTimes(1)
  })

  it('seen to have ended while the page reads everything again asks for no second reading', async () => {
    const { list, on, redraw } = view({ lists: [AT_WORK, STILL] })
    await settle()
    expect(mark().textContent).toBe('AI-DLC の番')
    redraw({ again: 1 }) // the chat tab saw the turn end, or the person asked: the records are being read already
    await settle()
    expect(list).toHaveBeenCalledTimes(2)
    expect(mark().textContent).toBe('止まっています')
    expect(on.again).not.toHaveBeenCalled()
  })

  it('is not asked about again while an answer is still on its way, so a slow answer is used and not dropped', async () => {
    vi.useFakeTimers()
    const slow = later<Chat[]>()
    const { list, on } = view({ lists: [AT_WORK, slow.promise, STILL] })
    await settle()
    await pass(WATCH_EVERY)
    expect(list).toHaveBeenCalledTimes(2) // on its way
    await pass(WATCH_EVERY)
    expect(list).toHaveBeenCalledTimes(2) // no newer reading was started over it
    await act(async () => slow.send(STILL))
    expect(mark().textContent).toBe('止まっています') // the slow answer counts
    expect(on.again).toHaveBeenCalledTimes(1)
  })

  it('is asked about again when an answer does not come at all: the watch does not stop for it', async () => {
    vi.useFakeTimers()
    const never = later<Chat[]>()
    const { list, on } = view({ lists: [AT_WORK, never.promise, STILL] })
    await settle()
    await pass(WATCH_EVERY)
    expect(list).toHaveBeenCalledTimes(2) // on its way, and it stays there
    await pass(READ_WITHIN - 1)
    expect(list).toHaveBeenCalledTimes(2) // nothing newer is started over it until it is given up
    expect(mark().textContent).toBe('AI-DLC の番')
    expect(on.again).not.toHaveBeenCalled()
    await pass(WATCH_EVERY)
    expect(list).toHaveBeenCalledTimes(3) // given up, which itself says nothing of the turn: the next reading was free to begin, and saw the turn end
    expect(mark().textContent).toBe('止まっています')
    expect(on.again).toHaveBeenCalledTimes(1)
    // The answer that comes after all is of no use any more.
    await act(async () => never.send(AT_WORK))
    expect(mark().textContent).toBe('止まっています')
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
