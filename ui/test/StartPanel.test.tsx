import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from '../src/App'
import { StartPanel } from '../src/StartPanel'
import { SetupPanel } from '../src/SetupPanel'
import type { Board } from '../src/api'
import { chats, opening, type Chats } from '../src/chats'
import { launches, setApi } from './host'
import { FILE, FILES, SETUP } from './sample'

const PROJECT = '/work/demo'
const WISH = '社内の備品を予約できる Web アプリ; $(touch pwned) --bypass'
const CHAT = '/api/chat/slots'

afterEach(() => {
  cleanup()
  setApi(null)
  launches.length = 0
  window.localStorage.clear()
})

const box = () => screen.getByRole('textbox', { name: '作りたいもの' }) as HTMLTextAreaElement
const start = () => screen.getByRole('button', { name: 'チャットで始める' }) as HTMLButtonElement

function refusal(status: number, code: string) {
  return Object.assign(new Error(`API ${status}`), { status, body: JSON.stringify({ error: 'refused', code }) })
}

/** The dashboard and this app's backend, as the page reaches them. Every call is kept. */
function dashboard(chat: unknown = { key: 'chat-1', project: PROJECT }) {
  const get = vi.fn(async (path: string): Promise<unknown> => {
    if (path.startsWith('/apps/aidlc-board/api/setup?')) return SETUP.chosen
    if (path.startsWith('/apps/aidlc-board/api/questions/file?')) return FILE
    if (path.startsWith('/apps/aidlc-board/api/questions?')) return { project: PROJECT, files: FILES }
    throw refusal(404, 'not_found')
  })
  const post = vi.fn(async (path: string, _body?: unknown): Promise<unknown> => {
    if (path !== CHAT) throw refusal(404, 'not_found')
    if (chat instanceof Error) throw chat
    return chat
  })
  return { get, post }
}

describe('starting from what you want to build', () => {
  it('opens a new chat on the project and sends the wish there', async () => {
    const api = dashboard()
    setApi(api)
    window.localStorage.setItem('aidlc-board:project', PROJECT)
    render(<App />)

    fireEvent.change(await screen.findByRole('textbox', { name: '作りたいもの' }), { target: { value: `  ${WISH}\n` } })
    fireEvent.click(start())

    await waitFor(() => expect(launches).toHaveLength(1))
    expect(api.post.mock.calls).toEqual([[CHAT, { project: PROJECT }]]) // the folder only
    expect(launches[0]).toEqual({ slotKey: 'chat-1', message: `AI-DLC を始めてください。作りたいもの:\n\n${WISH}` })
    await waitFor(() => expect(start().getAttribute('aria-busy')).not.toBe('true'))
    expect(box().value).toBe(`  ${WISH}\n`) // kept: a hidden page's launcher does nothing, and then nothing is lost
  })

  it('keeps the wish away from this app\'s backend, so it can reach no command', async () => {
    const api = dashboard()
    setApi(api)
    window.localStorage.setItem('aidlc-board:project', PROJECT)
    render(<App />)
    fireEvent.change(await screen.findByRole('textbox', { name: '作りたいもの' }), { target: { value: WISH } })
    fireEvent.click(start())
    await waitFor(() => expect(launches).toHaveLength(1))

    const sent = JSON.stringify([...api.get.mock.calls, ...api.post.mock.calls])
    expect(sent).not.toContain('備品')
    expect(sent).not.toContain('pwned')
    // The only place the words went is the chat, as the person's message.
    expect(launches.map((launch) => launch.message)).toEqual([opening(WISH)])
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
    let done!: (how: 'sent') => void
    const begin = vi.fn(() => new Promise<'sent' | 'draft'>((resolve) => (done = resolve)))
    render(<StartPanel project={PROJECT} chats={{ begin }} />)
    fireEvent.change(box(), { target: { value: WISH } })
    fireEvent.click(start())
    fireEvent.click(start())
    fireEvent.submit(screen.getByRole('form', { name: '作りたいものから始める' }))
    expect(begin).toHaveBeenCalledTimes(1)
    expect(begin).toHaveBeenCalledWith(PROJECT, WISH)
    done('sent')
    await waitFor(() => expect(start().getAttribute('aria-busy')).not.toBe('true'))
    expect(begin).toHaveBeenCalledTimes(1)
  })

  it('says so and keeps the words when the dashboard refuses the folder', async () => {
    const begin = vi.fn(async (): Promise<'sent' | 'draft'> => Promise.reject(refusal(403, 'sensitive_path')))
    render(<StartPanel project={PROJECT} chats={{ begin }} />)
    fireEvent.change(box(), { target: { value: WISH } })
    fireEvent.click(start())
    expect((await screen.findByRole('alert')).textContent).toBe('チャットを開けませんでした。このフォルダではチャットを開けません。')
    expect(box().value).toBe(WISH)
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

  it('asks the dashboard for a chat on the folder, then sends the wish as the person\'s message', async () => {
    const { opened, openChat } = launcher()
    const post = vi.fn(async () => ({ key: 'chat-7', project: `${PROJECT}/` }))
    await expect(chats({ post } as never, openChat).begin(PROJECT, WISH)).resolves.toBe('sent')
    expect(post.mock.calls).toEqual([[CHAT, { project: PROJECT }]])
    expect(opened).toEqual([{ slotKey: 'chat-7', message: opening(WISH) }])
  })

  it('leaves the wish unsent unless the chat is on the folder that was asked for', async () => {
    // No folder, or another one: a dashboard that does not read `project` gives the chat its own default.
    const others = [{ key: 'chat-8' }, { key: 'chat-8', project: '' }, { key: 'chat-8', project: null }, { key: 'chat-8', project: '/work/other' }, { key: 'chat-8', project: '/private/work/demo' }]
    for (const chat of others) {
      const { opened, openChat } = launcher()
      await expect(chats({ post: async () => chat } as never, openChat).begin(PROJECT, WISH)).resolves.toBe('draft')
      expect(opened).toEqual([{ slotKey: 'chat-8', message: opening(WISH), autoSend: false }])
    }
  })

  it('opens nothing when the dashboard gives no chat', async () => {
    for (const answer of [{}, { key: '' }, { key: 7 }, null]) {
      const { opened, openChat } = launcher()
      await expect(chats({ post: async () => answer } as never, openChat).begin(PROJECT, WISH)).rejects.toThrow()
      expect(opened).toEqual([])
    }
    const { opened, openChat } = launcher()
    const refused = refusal(400, 'not_a_directory')
    await expect(chats({ post: async () => Promise.reject(refused) } as never, openChat).begin(PROJECT, WISH)).rejects.toBe(refused)
    expect(opened).toEqual([])
  })

  it('says a draft is waiting when the chat may be on another folder', async () => {
    const begin = vi.fn(async (): Promise<'sent' | 'draft'> => 'draft')
    render(<StartPanel project={PROJECT} chats={{ begin }} />)
    fireEvent.change(box(), { target: { value: WISH } })
    fireEvent.click(start())
    expect((await screen.findByRole('alert')).textContent).toMatch('文は送っていません')
    expect(box().value).toBe(WISH)
  })
})
