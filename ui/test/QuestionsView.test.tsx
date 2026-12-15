import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../src/App'
import { embeds, setApi } from './host'
import { FILE, FILES, SETUP, answered } from './sample'

const PROJECT = '/work/demo'
const LIST = `/apps/aidlc-board/api/questions?project=${encodeURIComponent(PROJECT)}`
const READ = `/apps/aidlc-board/api/questions/file?project=${encodeURIComponent(PROJECT)}&path=${encodeURIComponent(FILE.path)}`
const ANSWER = '/apps/aidlc-board/api/questions/answer'
const SETUP_STATE = `/apps/aidlc-board/api/setup?project=${encodeURIComponent(PROJECT)}`
const PROGRESS_READ = `/apps/aidlc-board/api/progress?project=${encodeURIComponent(PROJECT)}`
const APPROVALS_READ = `/apps/aidlc-board/api/approvals?project=${encodeURIComponent(PROJECT)}`
/** The dashboard's list of the person's chats: the top of the page reads it to say whether AI-DLC is at work. */
const CHATS = '/api/chat/slots'
/** How many questions wait, as the questions' own part of the page says it. */
const waiting = () => within(document.getElementById('ab-panel-questions') as HTMLElement).getByRole('status').textContent

function refusal(status: number, error: string) {
  return Object.assign(new Error(`API ${status}`), { name: 'AppApiError', status, body: JSON.stringify({ error, message: error }) })
}

function fakeBackend() {
  const get = vi.fn(async (path: string): Promise<unknown> => {
    if (path === LIST) return { project: PROJECT, files: FILES }
    if (path === READ) return FILE
    if (path.startsWith('/apps/aidlc-board/api/setup?')) return SETUP.chosen
    throw refusal(404, 'not_found')
  })
  const post = vi.fn(async (_path: string, _body?: unknown): Promise<unknown> => answered('Q3', ['B'], '', 'B'))
  return { get, post }
}

const card = (title: string) => screen.getByRole('heading', { name: title }).closest('section') as HTMLElement

/** An answer the test sends when it chooses to. */
function later<T>() {
  let send!: (value: T) => void
  const promise = new Promise<T>((resolve) => {
    send = resolve
  })
  return { promise, send }
}

beforeEach(() => window.localStorage.setItem('aidlc-board:project', PROJECT))
afterEach(() => {
  cleanup()
  setApi(null)
  window.localStorage.clear()
})

describe('answering from the page', () => {
  it('lists the question files and how many questions wait for an answer', async () => {
    const backend = fakeBackend()
    setApi(backend)
    render(<App />)

    expect((await screen.findByText('未回答 2 件')).getAttribute('role')).toBe('status') // one in each of the two files
    const files = within(screen.getByRole('navigation', { name: '質問ファイル' }))
    expect(files.getByText('261201-sample')).toBeTruthy()
    expect(files.getByRole('button', { name: /requirements-analysis/ }).getAttribute('aria-current')).toBe('true')
    expect(files.getAllByText('未回答 1')).toHaveLength(2)
    expect(await screen.findByRole('heading', { name: '通知はいつ送りますか？' })).toBeTruthy()
    expect(backend.get.mock.calls.map(([path]) => path).sort()).toEqual([LIST, READ, SETUP_STATE, PROGRESS_READ, APPROVALS_READ, CHATS].sort())
    expect(screen.getByRole('tab', { name: '質問' }).title).toBe('未回答 2 件') // the tab says it too, also while another tab is shown
  })

  it('sends the question number and the picked answer to the backend, for the file that was read', async () => {
    const backend = fakeBackend()
    setApi(backend)
    render(<App />)
    const question = within(await waitFor(() => card('見本の設定ファイルはこの形でよいですか？')))

    fireEvent.click(question.getByRole('radio', { name: /変えたい/ }))
    fireEvent.click(question.getByRole('button', { name: '保存' }))

    await waitFor(() => expect(backend.post).toHaveBeenCalledTimes(1))
    expect(backend.post).toHaveBeenCalledWith(ANSWER, {
      project: PROJECT,
      path: FILE.path,
      version: FILE.version,
      id: 'Q3',
      selected: ['B'],
      note: '',
    })
    await waitFor(() => expect(waiting()).toBe('未回答 1 件'))
    expect(screen.getByRole('tab', { name: '質問' }).title).toBe('未回答 1 件')
    // An answer written here may be the last one the stage waits for: what waits is read again, and nothing else is.
    await waitFor(() => expect(backend.get.mock.calls.filter(([path]) => path === APPROVALS_READ)).toHaveLength(2))
    expect(backend.get.mock.calls.filter(([path]) => path === LIST || path === READ || path === PROGRESS_READ)).toHaveLength(3)
    expect(within(card('見本の設定ファイルはこの形でよいですか？')).getByText('回答済み')).toBeTruthy()
  })

  it('reads the file again when it changed under the page, and says so', async () => {
    const backend = fakeBackend()
    backend.post.mockRejectedValueOnce(refusal(409, 'conflict'))
    setApi(backend)
    render(<App />)
    const question = within(await waitFor(() => card('見本の設定ファイルはこの形でよいですか？')))

    fireEvent.click(question.getByRole('radio', { name: /変えたい/ }))
    fireEvent.click(question.getByRole('button', { name: '保存' }))

    expect((await screen.findByRole('alert')).textContent).toMatch('ファイルが変わっていました')
    await waitFor(() => expect(backend.get.mock.calls.filter(([path]) => path === READ)).toHaveLength(2))
    expect(backend.get.mock.calls.filter(([path]) => path === APPROVALS_READ)).toHaveLength(1) // nothing was written: what waits is as it was
  })

  it('keeps the newer read of a file when an older read of it arrives late', async () => {
    const title = '見本の設定ファイルはこの形でよいですか？'
    const [older, newer] = [later<unknown>(), later<unknown>()]
    const reads = [older, newer]
    const backend = fakeBackend()
    backend.get.mockImplementation(async (path: string): Promise<unknown> => {
      if (path === LIST) return { project: PROJECT, files: FILES }
      if (path === READ) return reads.shift()?.promise
      return SETUP.chosen
    })
    setApi(backend)
    render(<App />)
    const asked = () => backend.get.mock.calls.filter(([path]) => path === READ).length
    await waitFor(() => expect(asked()).toBe(1))
    fireEvent.click(screen.getByRole('button', { name: '更新' }))
    await waitFor(() => expect(asked()).toBe(2))

    newer.send(answered('Q3', ['B'], '', 'B'))
    await waitFor(() => expect(within(card(title)).getByText('回答済み')).toBeTruthy())
    await act(async () => older.send(FILE)) // the file as it was before the answer
    expect(within(card(title)).getByText('回答済み')).toBeTruthy()
  })

  it('reads the questions again when a turn of a chat ends, and keeps what is being picked', async () => {
    const backend = fakeBackend()
    let lists = 0
    const older = backend.get.getMockImplementation()!
    backend.get.mockImplementation(async (path: string) => {
      if (path === '/api/chat/slots') return [{ key: 'chat-1', project: PROJECT }]
      // AI-DLC wrote one more question into each file while its turn ran.
      if (path === LIST && ++lists > 1) return { project: PROJECT, files: FILES.map((file) => ({ ...file, total: file.total + 1, unanswered: file.unanswered + 1 })) }
      return older(path)
    })
    setApi(backend)
    render(<App />)
    const question = () => within(card('見本の設定ファイルはこの形でよいですか？'))
    await waitFor(() => question())
    fireEvent.click(question().getByRole('radio', { name: /変えたい/ })) // picked, not saved

    fireEvent.click(screen.getByRole('tab', { name: '対話' }))
    await waitFor(() => expect(embeds.has('chat-1')).toBe(true))
    const asked = (path: string) => backend.get.mock.calls.filter(([one]) => one === path).length
    act(() => embeds.get('chat-1')!.read({ at: 1, running: true }))
    await act(async () => {})
    expect([asked(LIST), asked(READ)]).toEqual([1, 1]) // a turn that runs has written nothing yet

    act(() => embeds.get('chat-1')!.read({ at: 2, running: false }))
    await waitFor(() => expect(screen.getByText('未回答 4 件')).toBeTruthy())
    await waitFor(() => expect([asked(LIST), asked(READ)]).toEqual([2, 2]))
    fireEvent.click(screen.getByRole('tab', { name: '質問' })) // back to the questions: the pick is as it was left
    expect((question().getByRole('radio', { name: /変えたい/ }) as HTMLInputElement).checked).toBe(true)
    expect(backend.post).not.toHaveBeenCalled()
  })

  it('says so when the project has no AI-DLC records yet', async () => {
    const backend = fakeBackend()
    backend.get.mockRejectedValue(refusal(404, 'not_found'))
    setApi(backend)
    render(<App />)
    expect(await screen.findByText(/AI-DLC の記録/)).toBeTruthy()
  })

  it('shows how AI-DLC is set up in the project', async () => {
    setApi(fakeBackend())
    render(<App />)
    const setup = within(await screen.findByRole('region', { name: 'AI-DLC のセットアップ' }))
    expect(await setup.findByText('導入済み')).toBeTruthy()
    expect(setup.getByText('poc（チームの設定）')).toBeTruthy()
    expect(setup.getByText('minimal', { selector: 'dd' })).toBeTruthy()
  })
})

describe('choosing the project', () => {
  it('opens the dashboard picker and remembers the chosen folder', async () => {
    window.localStorage.clear()
    const backend = fakeBackend()
    setApi(backend)
    render(<App />)
    expect(screen.getByText('プロジェクトを選んでください')).toBeTruthy()
    expect(backend.get).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'プロジェクトを選ぶ' }))
    fireEvent.click(screen.getByRole('button', { name: 'pick /work/picked' }))

    expect(screen.getByText('/work/picked')).toBeTruthy()
    expect(window.localStorage.getItem('aidlc-board:project')).toBe('/work/picked')
    await waitFor(() => expect(backend.get).toHaveBeenCalledWith('/apps/aidlc-board/api/questions?project=%2Fwork%2Fpicked'))
  })
})
