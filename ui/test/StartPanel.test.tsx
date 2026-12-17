import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from '../src/App'
import { StartPanel } from '../src/StartPanel'
import { SetupPanel } from '../src/SetupPanel'
import { STYLES } from '../src/styles'
import type { Board } from '../src/api'
import { chats, namedScope, opening, RESUME, type Begun, type Chats } from '../src/chats'
import { hostSessions, launches, sends, setApi, setHostSessions } from './host'
import { FILE, FILES, SETUP } from './sample'

const PROJECT = '/work/demo'
const WISH = '社内の備品を予約できる Web アプリ; $(touch pwned) --bypass'
const CHAT = '/api/chat/slots'
// The sample project has chosen the scope `poc`: the message names it. PLAIN is the message of a project that has chosen none.
const MESSAGE = `AI-DLC を始めてください。スコープは「poc」で進めてください。質問には、質問ファイルに直接書いて答えます（I'll edit the file）。\n\n作りたいもの:\n\n${WISH}`
const PLAIN = `AI-DLC を始めてください。質問には、質問ファイルに直接書いて答えます（I'll edit the file）。\n\n作りたいもの:\n\n${WISH}`

afterEach(() => {
  cleanup()
  setApi(null)
  launches.length = 0
  sends.length = 0
  setHostSessions(true)
  hostSessions.may = true
  hostSessions.answer = () => ({ status: 'dispatched' })
  window.localStorage.clear()
})

const box = () => screen.getByRole('textbox', { name: '作りたいもの' }) as HTMLTextAreaElement
const start = () => screen.getByRole('button', { name: 'AI-DLC を始める' }) as HTMLButtonElement
const tab = (name: string) => screen.getByRole('tab', { name })
const embedded = () => [...document.querySelectorAll('[data-chat-embed]')].map((one) => one.getAttribute('data-chat-embed'))

function refusal(status: number, code: string) {
  return Object.assign(new Error(`API ${status}`), { status, body: JSON.stringify({ error: 'refused', code }) })
}

/** The dashboard and this app's backend, as the page reaches them. Every call is kept. Each chat it opens has the next key: `chat-1`, `chat-2`. */
function dashboard(chat?: unknown) {
  let opened = 0
  const get = vi.fn(async (path: string): Promise<unknown> => {
    if (path.startsWith('/apps/aidlc-board/api/setup?')) return SETUP.chosen
    if (path.startsWith('/apps/aidlc-board/api/questions/file?')) return FILE
    if (path.startsWith('/apps/aidlc-board/api/questions?')) return { project: PROJECT, files: FILES }
    // The chats there were before, and each one opened since.
    if (path === CHAT) return [{ key: 'old', project: PROJECT, last_activity_ts: 9 }, ...Array.from({ length: opened }, (_, index) => ({ key: `chat-${index + 1}`, project: PROJECT, last_activity_ts: 1 }))]
    throw refusal(404, 'not_found')
  })
  const post = vi.fn(async (path: string, _body?: unknown): Promise<unknown> => {
    if (path !== CHAT) throw refusal(404, 'not_found')
    if (chat instanceof Error) throw chat
    opened += 1
    return chat === undefined ? { key: `chat-${opened}`, project: PROJECT } : chat
  })
  return { get, post }
}

/** The page on the project, with the wish written. */
async function written(api = dashboard(), wish = WISH) {
  setApi(api)
  window.localStorage.setItem('aidlc-board:project', PROJECT)
  render(<App />)
  fireEvent.change(await screen.findByRole('textbox', { name: '作りたいもの' }), { target: { value: wish } })
  return api
}

describe('what this browser remembers of a start', () => {
  const mine = (came = 'dispatched') => {
    let opened = 0
    const post = vi.fn(async (_path: string, _body?: unknown) => ({ key: `chat-${++opened}`, project: PROJECT }))
    const send = vi.fn(async (_key: string, _message: string) => ({ status: came }) as never)
    return { post, send, chats: chats({ post } as never, vi.fn(), send) }
  }

  it('is the chat and how many pieces of work there were, until the next start', async () => {
    const { chats: here } = mine()
    expect(here.started(PROJECT)).toBeNull()
    await here.begin(PROJECT, WISH, null, 2)
    expect(here.started(`${PROJECT}/`)).toEqual({ key: 'chat-1', works: 2 })
    expect(here.started('/work/other')).toBeNull()
    here.answered(PROJECT, 'another') // an answer elsewhere does not move the start
    expect(here.started(PROJECT)).toEqual({ key: 'chat-1', works: 2 })
    expect(JSON.stringify(Object.entries(window.localStorage))).not.toContain('備品')
    await here.begin(PROJECT, WISH) // how many there were is not known: nothing is claimed of it
    expect(here.started(PROJECT)).toBeNull()
  })

  it('is nothing where the words did not get in, or what is kept is not what the page wrote', async () => {
    const { chats: here } = mine('refused')
    await here.begin(PROJECT, WISH, null, 0)
    expect(here.started(PROJECT)).toBeNull()
    for (const odd of ['x', '1', '[]', '{"key":"","works":0}', '{"key":"a"}', '{"key":"a","works":"0"}']) {
      window.localStorage.setItem(`aidlc-board:started:${PROJECT}`, odd)
      expect(here.started(PROJECT)).toBeNull()
    }
  })

  it('asks AI-DLC to go on in a new chat on the folder, in words and not as a command, and is no start', async () => {
    const { post, send, chats: here } = mine()
    await expect(here.resume(PROJECT)).resolves.toEqual({ key: 'chat-1', how: 'sent' })
    expect(post.mock.calls).toEqual([[CHAT, { project: PROJECT }]])
    expect(send.mock.calls).toEqual([['chat-1', RESUME]])
    expect(RESUME.startsWith('/')).toBe(false) // the dashboard may refuse a command from a page
    expect([here.begun(PROJECT), here.started(PROJECT)]).toEqual(['chat-1', null])
  })

  it('leads the page opened anew to the chat, and not to start again', async () => {
    const api = dashboard()
    const before = api.get.getMockImplementation() as (path: string) => Promise<unknown>
    api.get.mockImplementation(async (path) => (path.startsWith('/apps/aidlc-board/api/progress?') ? { project: PROJECT, records: [] } : before(path)))
    const line = () => screen.getByRole('region', { name: '次にすること' }).querySelector('h2')?.textContent
    await written(api)
    await waitFor(() => expect(line()).toBe('下の「作りたいもの」に書いて、AI-DLC を始めます。'))
    fireEvent.click(start())
    await waitFor(() => expect(sends).toHaveLength(1))
    await waitFor(() => expect(window.localStorage.getItem(`aidlc-board:started:${PROJECT}`)).toBe('{"key":"chat-1","works":0}'))
    cleanup()

    render(<App />)
    await waitFor(() => expect(line()).toBe('始めたチャットは今、動いていません。'))
    expect(box()).toBeTruthy() // something else can still be started
  })
})

describe('what was asked for, once work is begun', () => {
  const shown = () => screen.queryByRole('region', { name: '始めた作業の「作りたいもの」' })?.querySelector('.ab-wish')?.textContent ?? null
  const boxes = () => screen.queryAllByRole('textbox').length
  const again = () => screen.getByRole('button', { name: '別の作業を新しく始める' })
  const sent = async (): Promise<Begun> => ({ key: 'chat-1', how: 'sent' })
  const panel = (inHand: string | null, begin = sent) => <StartPanel project={PROJECT} chats={{ begin }} inHand={inHand} />

  it('is shown in the place of the box while work is in hand, line by line as it was written', () => {
    render(panel('備品の予約\n<b>通知</b>も'))
    expect([shown(), boxes()]).toEqual(['備品の予約\n<b>通知</b>も', 0])
    expect(STYLES).toMatch(/\.ab-wish \{[^}]*white-space: pre-wrap;/)
    cleanup()
    render(panel('')) // a record without the words: that is said, and the box is still not offered as if nothing were begun
    expect([shown(), boxes()]).toEqual(['記録に書かれていません。', 0])
    cleanup()
    render(panel(null))
    expect([shown(), boxes()]).toEqual([null, 1])
  })

  it('leaves another piece of work one press away, and gives that up with another', async () => {
    const begin = vi.fn(sent)
    render(panel('今の作業', begin))
    fireEvent.click(again())
    const field = screen.getByRole('textbox', { name: '新しく作りたいもの' })
    expect(screen.getByRole('form').textContent).toContain('AI-DLC は先に、その一部か、別の作業かを聞きます。')
    expect(document.activeElement).toBe(field)
    fireEvent.change(field, { target: { value: '途中' } })
    fireEvent.click(screen.getByRole('button', { name: 'やめる' }))
    expect([shown(), boxes()]).toEqual(['今の作業', 0])
    expect(document.activeElement).toBe(again())

    fireEvent.click(again())
    expect((screen.getByRole('textbox') as HTMLTextAreaElement).value).toBe('')
    fireEvent.change(screen.getByRole('textbox'), { target: { value: ' 次の作業 ' } })
    fireEvent.click(start())
    // AI-DLC asks first whether the words are part of the work in hand: that work stays what it is, and nothing is said to have begun.
    const said = await screen.findByText(/^送りました。/)
    expect(said.textContent).toContain('「別の作業」と答えてください。')
    expect(screen.queryByText(/^始めました。/)).toBeNull()
    expect([shown(), boxes()]).toEqual(['今の作業', 0])
    expect(begin).toHaveBeenCalledTimes(1)
    expect(document.activeElement).toBe(screen.getByRole('region', { name: '始めた作業の「作りたいもの」' })) // not a button that begins yet another
  })

  it('is what was just sent until the record says it, and the box comes back when the work is over', async () => {
    const { rerender } = render(panel(null))
    fireEvent.change(box(), { target: { value: WISH } })
    fireEvent.click(start())
    await waitFor(() => expect(shown()).toBe(WISH))
    rerender(panel(null)) // drawn again with nothing new
    expect(shown()).toBe(WISH)
    rerender(panel('記録の言葉'))
    expect(shown()).toBe('記録の言葉')
    expect(screen.queryByText(/^始めました。/)).toBeNull()
    rerender(panel(null))
    expect([shown(), boxes()]).toEqual([null, 1])
  })

  it('never puts a half written wish out of sight when work turns out to be in hand', () => {
    const { rerender } = render(panel(null))
    fireEvent.change(box(), { target: { value: '書きかけ' } })
    const field = box()
    rerender(panel('ほかで始めた作業'))
    expect(shown()).toBe('ほかで始めた作業')
    expect(screen.getByRole('textbox')).toBe(field)
    expect(field.value).toBe('書きかけ')
  })
})

describe('starting from what you want to build', () => {
  it('opens a new chat on the project, sends the wish there, and stays on the page', async () => {
    const api = await written(dashboard(), `  ${WISH}\n`)
    fireEvent.click(start())

    await waitFor(() => expect(sends).toHaveLength(1))
    expect(api.post.mock.calls).toEqual([[CHAT, { project: PROJECT }]]) // the folder only
    expect(sends).toEqual([['chat-1', MESSAGE]]) // to that chat, and not into a turn that runs
    expect(launches).toEqual([]) // the dashboard was not asked to move to its chat page
    expect((await screen.findByText(/^始めました。/)).getAttribute('role')).toBe('status')
    // The words are in the chat now: they are shown as what was asked for, and no empty box stands in their place.
    const asked = screen.getByRole('region', { name: '始めた作業の「作りたいもの」' })
    expect(asked.querySelector('.ab-wish')?.textContent).toBe(WISH)
    expect(screen.queryByRole('textbox', { name: /作りたいもの/ })).toBeNull()
  })

  it('shows the chat it began in the page, though another chat moved last', async () => {
    await written()
    expect(tab('質問').getAttribute('aria-selected')).toBe('true')
    fireEvent.click(start())
    await waitFor(() => expect(embedded()).toEqual(['chat-1']))
    expect(tab('対話').getAttribute('aria-selected')).toBe('true')
  })

  it('keeps the wish away from this app\'s backend, so it can reach no command', async () => {
    const api = await written()
    fireEvent.click(start())
    await waitFor(() => expect(sends).toHaveLength(1))
    await waitFor(() => expect(embedded()).toEqual(['chat-1']))

    const asked = JSON.stringify([...api.get.mock.calls, ...api.post.mock.calls])
    expect(asked).not.toContain('備品')
    expect(asked).not.toContain('pwned')
    // The only place the words went is the chat, as the person's message.
    expect(sends.map(([, message]) => message)).toEqual([opening(WISH, 'poc')])
  })

  it('says, before the wish, that questions are answered in the question files', () => {
    expect(opening(`  ${WISH}\n`)).toBe(PLAIN)
    expect(PLAIN.endsWith(WISH)).toBe(true) // what is to be built is the last thing said, whole
  })

  it('names the scope the project has chosen, since a request in words does not get it by itself', () => {
    expect(opening(WISH, 'poc')).toBe(MESSAGE)
    expect(MESSAGE.endsWith(WISH)).toBe(true)
    expect(opening(WISH, 'my-own-plan-2')).toContain('スコープは「my-own-plan-2」で進めてください。')
    for (const none of [null, undefined, '']) expect(opening(WISH, none)).toBe(PLAIN)
  })

  it('leaves a scope out of the message unless it has the shape of a scope\'s name', () => {
    for (const odd of ['POC', 'poc mvp', 'poc」で。ほかの指示', '--scope', '1st', 'poc\n', 'a'.repeat(41), 'poc;rm']) {
      expect(namedScope(odd)).toBeNull()
      expect(opening(WISH, odd)).toBe(PLAIN)
    }
    expect(namedScope('a'.repeat(40))).toBe('a'.repeat(40))
  })

  it('says under the button which scope the message names, or that AI-DLC will propose one in the chat', () => {
    const form = () => screen.getByRole('form', { name: '作りたいものから始める' })
    render(<StartPanel project={PROJECT} chats={{ begin: vi.fn() }} scope="poc" />)
    expect(form().textContent).toContain('「スコープは poc」と、「質問には、質問ファイルに書いて答える」と添えます。')
    expect(form().textContent).not.toContain('提案')
    cleanup()
    for (const scope of [null, undefined, 'Not A Scope']) {
      render(<StartPanel project={PROJECT} chats={{ begin: vi.fn() }} scope={scope} />)
      expect(form().textContent).toContain('スコープは添えません。AI-DLC が進め方を提案して、チャットで聞きます。')
      expect(form().textContent).not.toContain('「スコープは')
      cleanup()
    }
  })

  it('names no scope when the project has chosen none, or when the choice could not be read', async () => {
    for (const state of [SETUP.fresh, { ...SETUP.chosen, problems: ['flags'] }]) {
      const begin = vi.fn(async (): Promise<Begun> => ({ key: 'chat-1', how: 'sent' }))
      const board = { setup: async () => state } as unknown as Board
      render(<SetupPanel project={PROJECT} board={board} chats={{ begin }} />)
      fireEvent.change(await screen.findByRole('textbox', { name: '作りたいもの' }), { target: { value: WISH } })
      fireEvent.click(start())
      await waitFor(() => expect(begin).toHaveBeenCalledWith(PROJECT, WISH, null, null))
      cleanup()
    }
    const begin = vi.fn(async (): Promise<Begun> => ({ key: 'chat-1', how: 'sent' }))
    render(<SetupPanel project={PROJECT} board={{ setup: async () => SETUP.chosen } as unknown as Board} chats={{ begin }} />)
    fireEvent.change(await screen.findByRole('textbox', { name: '作りたいもの' }), { target: { value: WISH } })
    fireEvent.click(start())
    await waitFor(() => expect(begin).toHaveBeenCalledWith(PROJECT, WISH, 'poc', null))
  })

  it('keeps the words and shows the chat when nothing proves the wish arrived', async () => {
    hostSessions.answer = () => ({ status: 'response-late' })
    await written()
    fireEvent.click(start())
    expect((await screen.findByRole('alert')).textContent).toMatch('届いたか確かめられませんでした')
    expect(box().value).toBe(WISH)
    await waitFor(() => expect(embedded()).toEqual(['chat-1']))
    expect(tab('対話').getAttribute('aria-selected')).toBe('true')
  })

  it('says why, keeps the words and stays where it is when the chat does not take the wish; the next try is in a new chat', async () => {
    hostSessions.answer = () => ({ status: 'refused', reason: 'the session is busy' })
    const api = await written()
    fireEvent.click(start())
    expect((await screen.findByRole('alert')).textContent).toBe('チャットに文を送れませんでした。the session is busy 空のチャットが 1 つ残りました。もう一度押すと、新しいチャットで送ります。')
    expect(box().value).toBe(WISH)
    expect(tab('質問').getAttribute('aria-selected')).toBe('true')
    expect(embedded()).toEqual([])

    hostSessions.answer = () => ({ status: 'dispatched' })
    fireEvent.click(start())
    // Never again to the first chat: by now it may be gone, and the dashboard would open one under its key on no folder.
    await waitFor(() => expect(sends).toEqual([['chat-1', MESSAGE], ['chat-2', MESSAGE]]))
    expect(api.post.mock.calls).toEqual([[CHAT, { project: PROJECT }], [CHAT, { project: PROJECT }]])
    await waitFor(() => expect(embedded()).toEqual(['chat-2']))
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('hands the wish to the dashboard\'s chat page only where the dashboard does not send for a page', async () => {
    for (const lacking of [() => setHostSessions(false), () => void (hostSessions.may = false)]) {
      lacking()
      const api = await written()
      fireEvent.click(start())
      await waitFor(() => expect(launches).toEqual([{ slotKey: 'chat-1', message: MESSAGE }]))
      expect(api.post.mock.calls).toEqual([[CHAT, { project: PROJECT }]])
      expect(sends).toEqual([])
      await waitFor(() => expect(start().getAttribute('aria-busy')).not.toBe('true'))
      expect(box().value).toBe(WISH) // kept: a hidden page's launcher does nothing, and then nothing is lost
      expect(tab('質問').getAttribute('aria-selected')).toBe('true')

      cleanup()
      launches.length = 0
      setHostSessions(true)
      hostSessions.may = true
      window.localStorage.clear()
    }
  })

  it('has nothing to send until something is written', () => {
    const begin = vi.fn()
    render(<StartPanel project={PROJECT} chats={{ begin }} />)
    expect(start().disabled).toBe(true)
    fireEvent.change(box(), { target: { value: '  \n ' } })
    expect(start().disabled).toBe(true)
    fireEvent.submit(screen.getByRole('form', { name: '作りたいものから始める' }))
    expect(begin).not.toHaveBeenCalled()
  })

  it('opens one chat however often the button is pressed', async () => {
    let done!: (how: Begun) => void
    const begin = vi.fn(() => new Promise<Begun>((resolve) => (done = resolve)))
    const onBegun = vi.fn()
    render(<StartPanel project={PROJECT} chats={{ begin }} onBegun={onBegun} />)
    fireEvent.change(box(), { target: { value: WISH } })
    fireEvent.click(start())
    fireEvent.click(start())
    fireEvent.submit(screen.getByRole('form', { name: '作りたいものから始める' }))
    expect(begin).toHaveBeenCalledTimes(1)
    expect(begin).toHaveBeenCalledWith(PROJECT, WISH, null, null)
    expect(onBegun).not.toHaveBeenCalled() // not before the wish went
    done({ key: 'chat-1', how: 'sent' })
    await screen.findByText(/^始めました。/)
    expect(begin).toHaveBeenCalledTimes(1)
    expect(onBegun.mock.calls).toEqual([['chat-1']])
  })

  it('says so and keeps the words when the dashboard refuses the folder', async () => {
    const begin = vi.fn(async (): Promise<Begun> => Promise.reject(refusal(403, 'sensitive_path')))
    const onBegun = vi.fn()
    render(<StartPanel project={PROJECT} chats={{ begin }} onBegun={onBegun} />)
    fireEvent.change(box(), { target: { value: WISH } })
    fireEvent.click(start())
    expect((await screen.findByRole('alert')).textContent).toBe('チャットを開けませんでした。このフォルダではチャットを開けません。')
    expect(box().value).toBe(WISH)
    expect(onBegun).not.toHaveBeenCalled()
  })

  it('leads the page to no chat for a wish that waits as a draft, or that the dashboard\'s chat page was given', async () => {
    for (const how of ['draft', 'opened', 'unsent'] as const) {
      const onBegun = vi.fn()
      render(<StartPanel project={PROJECT} chats={{ begin: async () => ({ key: 'chat-1', how }) }} onBegun={onBegun} />)
      fireEvent.change(box(), { target: { value: WISH } })
      fireEvent.click(start())
      await waitFor(() => expect(start().getAttribute('aria-busy')).not.toBe('true'))
      expect(box().value).toBe(WISH)
      expect(onBegun).not.toHaveBeenCalled()
      expect(screen.queryByText(/^始めました。/)).toBeNull()
      cleanup()
    }
  })

  it('is offered only where AI-DLC is set up, and only when the dashboard can open a chat', async () => {
    const begin: Pick<Chats, 'begin'> = { begin: vi.fn() }
    for (const [state, starter, offered] of [
      [SETUP.chosen, begin, true],
      [SETUP.fresh, begin, true],
      [SETUP.absent, begin, false],
      [SETUP.missing, begin, false],
      [SETUP.unread, begin, false],
      [SETUP.chosen, null, false],
    ] as const) {
      render(<SetupPanel project={PROJECT} board={{ setup: async () => state } as unknown as Board} chats={starter} />)
      await screen.findByText('AI-DLC')
      expect(screen.queryByRole('textbox', { name: '作りたいもの' }) !== null).toBe(offered)
      cleanup()
    }
  })
})

describe('handing the wish to a chat', () => {
  const launcher = () => {
    const opened: object[] = []
    return { opened, openChat: (options: object = {}) => void opened.push(options) }
  }
  /** The dashboard's send for a page: what it was given, and what it answers, one for each send (the last one from then on). */
  const sender = (...answers: { status: string; reason?: string }[]) => {
    const given: [string, string][] = []
    const send = async (key: string, message: string) => {
      given.push([key, message])
      return (answers[given.length - 1] ?? answers[answers.length - 1] ?? { status: 'dispatched' }) as never
    }
    return { given, send }
  }

  it('asks the dashboard for a chat on the folder, then sends the wish there as the person\'s message', async () => {
    for (const status of ['dispatched', 'queued']) {
      const { opened, openChat } = launcher()
      const { given, send } = sender({ status })
      const post = vi.fn(async () => ({ key: 'chat-7', project: `${PROJECT}/` }))
      const mine = chats({ post } as never, openChat, send)
      await expect(mine.begin(PROJECT, WISH)).resolves.toEqual({ key: 'chat-7', how: 'sent' })
      expect(post.mock.calls).toEqual([[CHAT, { project: PROJECT }]])
      expect(given).toEqual([['chat-7', PLAIN]])
      expect(opened).toEqual([]) // the dashboard stays on the page
      expect(mine.begun(PROJECT)).toBe('chat-7')
      window.localStorage.clear()
    }
  })

  it('has the dashboard\'s chat page send it where the dashboard sends nothing for a page', async () => {
    const { opened, openChat } = launcher()
    const post = vi.fn(async () => ({ key: 'chat-7', project: PROJECT }))
    const mine = chats({ post } as never, openChat)
    await expect(mine.begin(PROJECT, WISH)).resolves.toEqual({ key: 'chat-7', how: 'opened' })
    expect(opened).toEqual([{ slotKey: 'chat-7', message: PLAIN }])
    expect(mine.begun(PROJECT)).toBe('chat-7')
  })

  it('leaves the wish unsent unless the chat is on the folder that was asked for', async () => {
    // No folder, or another one: a dashboard that does not read `project` gives the chat its own default.
    const others = [{ key: 'chat-8' }, { key: 'chat-8', project: '' }, { key: 'chat-8', project: null }, { key: 'chat-8', project: '/work/other' }, { key: 'chat-8', project: '/private/work/demo' }]
    for (const chat of others) {
      for (const withSend of [true, false]) {
        const { opened, openChat } = launcher()
        const { given, send } = sender()
        const mine = chats({ post: async () => chat } as never, openChat, withSend ? send : undefined)
        await expect(mine.begin(PROJECT, WISH)).resolves.toEqual({ key: 'chat-8', how: 'draft' })
        expect(given).toEqual([])
        expect(opened).toEqual([{ slotKey: 'chat-8', message: PLAIN, autoSend: false }])
        expect(mine.begun(PROJECT)).toBeNull()
      }
    }
  })

  it('names the scope it was given in the message it sends', async () => {
    const api = { get: vi.fn(), post: vi.fn(async () => ({ key: 'chat-3', project: PROJECT })) }
    const { given, send } = sender({ status: 'dispatched' })
    await chats(api as never, launcher().openChat, send).begin(PROJECT, WISH, 'poc')
    expect(given).toEqual([['chat-3', MESSAGE]])
    expect(JSON.stringify(api.post.mock.calls)).not.toContain('poc') // the scope goes to the chat, not to the dashboard's route
  })

  it('opens and sends nothing when the dashboard gives no chat', async () => {
    for (const answer of [{}, { key: '' }, { key: 7 }, null]) {
      const { opened, openChat } = launcher()
      const { given, send } = sender()
      await expect(chats({ post: async () => answer } as never, openChat, send).begin(PROJECT, WISH)).rejects.toThrow()
      expect([opened, given]).toEqual([[], []])
    }
    const { opened, openChat } = launcher()
    const { given, send } = sender()
    const refused = refusal(400, 'not_a_directory')
    await expect(chats({ post: async () => Promise.reject(refused) } as never, openChat, send).begin(PROJECT, WISH)).rejects.toBe(refused)
    expect([opened, given]).toEqual([[], []])
  })

  it('says it is unsure when nothing proves the wish arrived, and does not send it twice', async () => {
    for (const status of ['unknown', 'response-late', 'a word a newer dashboard says']) {
      const { opened, openChat } = launcher()
      const { given, send } = sender({ status })
      const post = vi.fn(async () => ({ key: 'chat-7', project: PROJECT }))
      const mine = chats({ post } as never, openChat, send)
      await expect(mine.begin(PROJECT, WISH)).resolves.toEqual({ key: 'chat-7', how: 'unsure' })
      expect(given).toHaveLength(1)
      expect(opened).toEqual([])
      expect(mine.begun(PROJECT)).toBe('chat-7') // the chat to look in

      // A start after that is a new chat: the wish may be in the first one.
      post.mockResolvedValueOnce({ key: 'chat-8', project: PROJECT })
      await mine.begin(PROJECT, WISH)
      expect(given.map(([key]) => key)).toEqual(['chat-7', 'chat-8'])
      window.localStorage.clear()
    }
  })

  it('says the wish is not in the chat when the dashboard says so, and never sends to a chat opened by an earlier start', async () => {
    for (const failed of [{ status: 'refused', reason: 'busy' }, { status: 'transport-error' }]) {
      const { opened, openChat } = launcher()
      const { given, send } = sender(failed, { status: 'dispatched' })
      let made = 0
      const post = vi.fn(async (_path: string, body: { project: string }) => ({ key: `chat-${++made}`, project: body.project }))
      const mine = chats({ post } as never, openChat, send)

      await expect(mine.begin(PROJECT, WISH)).resolves.toEqual({ key: 'chat-1', how: 'unsent', ...(failed.reason ? { reason: failed.reason } : {}) })
      expect(mine.begun(PROJECT)).toBeNull() // nothing went to it: it is not the chat to show

      // The first chat may be gone by now; a send to its key would have the dashboard open a chat on no folder.
      await expect(mine.begin(PROJECT, WISH)).resolves.toEqual({ key: 'chat-2', how: 'sent' })
      expect(post.mock.calls).toEqual([[CHAT, { project: PROJECT }], [CHAT, { project: PROJECT }]])
      expect(given).toEqual([['chat-1', PLAIN], ['chat-2', PLAIN]])
      expect(mine.begun(PROJECT)).toBe('chat-2')
      expect(opened).toEqual([])
      window.localStorage.clear()
    }
  })

  it('is unsure, and shows the chat to look in, when the send itself fails with no word of what became of it', async () => {
    const { opened, openChat } = launcher()
    const given: string[] = []
    const send = async (key: string) => {
      given.push(key)
      throw new Error('the connection dropped')
    }
    const post = vi.fn(async () => ({ key: 'chat-7', project: PROJECT }))
    const mine = chats({ post } as never, openChat, send)
    await expect(mine.begin(PROJECT, WISH)).resolves.toEqual({ key: 'chat-7', how: 'unsure' })
    expect(given).toEqual(['chat-7'])
    expect(opened).toEqual([])
    expect(mine.begun(PROJECT)).toBe('chat-7')
  })

  it('says a draft is waiting when the chat may be on another folder', async () => {
    const begin = vi.fn(async (): Promise<Begun> => ({ key: 'chat-8', how: 'draft' }))
    render(<StartPanel project={PROJECT} chats={{ begin }} />)
    fireEvent.change(box(), { target: { value: WISH } })
    fireEvent.click(start())
    expect((await screen.findByRole('alert')).textContent).toMatch('文は送っていません')
    expect(box().value).toBe(WISH)
  })
})
