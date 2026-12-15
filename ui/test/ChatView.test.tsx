import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from '../src/App'
import { ChatView, chosen } from '../src/ChatView'
import { chats, type Chat, type Chats } from '../src/chats'
import { ChatEmbed, embeds, launches, setApi } from './host'
import { FILE, FILES, SETUP } from './sample'

afterEach(() => {
  cleanup()
  setApi(null)
  launches.length = 0
  window.localStorage.clear()
})

const PROJECT = '/work/demo'
const SLOTS = '/api/chat/slots'

function refusal(status: number, code: string) {
  return Object.assign(new Error(`API ${status}`), { name: 'AppApiError', status, body: JSON.stringify({ error: 'refused', code }) })
}

/** An answer the test sends when it chooses to. */
function later<T>() {
  let send!: (value: T | PromiseLike<T>) => void
  const promise = new Promise<T>((resolve) => {
    send = resolve
  })
  return { promise, send }
}

/** A row of the dashboard's list of chats, with only what the page reads and a little it does not. */
const row = (key: string, more: Record<string, unknown> = {}) => ({ key, title: `chat ${key}`, project: PROJECT, running: false, needs_full_chat: false, needs_input: false, model: 'some-model', ...more })

const chat = (key: string, more: Partial<Chat> = {}): Chat => ({ key, title: `chat ${key}`, running: false, elsewhere: false, ...more })

type Listing = Chat[] | Error | Promise<Chat[]>

/** The view on chats that give `lists`, one for each time they are asked (the last one from then on). */
function view(lists: Listing[], { begun = null as string | null, shown = true } = {}) {
  let asked = 0
  const list = vi.fn(async (_project: string) => {
    const answer = lists[Math.min(asked++, lists.length - 1)]
    if (answer instanceof Error) throw answer
    return answer
  })
  const fake: Chats = { begin: vi.fn(), list, begun: vi.fn(() => begun), open: vi.fn(), answered: vi.fn(), resume: vi.fn(), started: () => null }
  const drawn = render(<ChatView project={PROJECT} chats={fake} Embed={ChatEmbed} shown={shown} />)
  return { ...fake, list, fake, ...drawn }
}

const status = () => screen.getByRole('status').textContent
const picker = () => screen.getByRole('combobox', { name: '見るチャット' }) as HTMLSelectElement
const again = () => screen.getByRole('button', { name: 'チャットを読み直す' })
const elsewhere = () => screen.getByRole('button', { name: 'チャットのページで開く' })
const shown = () => [...document.querySelectorAll('[data-chat-embed]')].map((one) => one.getAttribute('data-chat-embed'))
/** The embed the page has for a chat now. */
function embed(key: string) {
  const found = embeds.get(key)
  if (!found) throw new Error(`no embed for ${key} on the page`)
  return found
}

describe('the chats of a project', () => {
  type Client = Parameters<typeof chats>[0]
  const client = <T extends { get: unknown; post: unknown }>(api: T) => api as T & Client
  const api = (rows: unknown) => client({ get: vi.fn(async () => rows), post: vi.fn() })

  it('are the rows of the dashboard\'s list that are on the project\'s folder', async () => {
    const dashboard = api([
      row('a'),
      row('b', { project: '/work/other' }),
      row('c', { project: `${PROJECT}/` }), // the same folder, written with its slash
      row('d', { project: `${PROJECT}/sub` }),
      row('', {}),
      { title: 'no key', project: PROJECT },
      row('e', { project: null }),
      null,
      'a row that is no row',
    ])
    const found = await chats(dashboard, vi.fn()).list(`${PROJECT}/`)
    expect(found.map((one) => one.key)).toEqual(['a', 'c'])
    expect(dashboard.get.mock.calls).toEqual([[SLOTS]])
    expect(dashboard.post).not.toHaveBeenCalled()
  })

  it('come with the one that moved last first', async () => {
    const seconds = api([row('old', { last_activity_ts: 1_800_000_000 }), row('new', { last_activity_ts: 1_800_000_500 }), row('none'), row('mid', { last_activity_ts: '1800000200' })])
    expect((await chats(seconds, vi.fn()).list(PROJECT)).map((one) => one.key)).toEqual(['new', 'mid', 'old', 'none'])

    const dates = api([row('old', { last_activity_ts: '2026-12-01T10:00:00Z' }), row('made', { last_activity_ts: '', created: 1_796_292_000 }), row('new', { last_activity_ts: '2026-12-14T10:00:00Z' }), row('odd', { last_activity_ts: 'yesterday' })])
    // 2026-12-01T12:40:00Z in seconds: between the two dates, though one is written in seconds and the others as dates.
    expect((await chats(dates, vi.fn()).list(PROJECT)).map((one) => one.key)).toEqual(['new', 'made', 'old', 'odd'])
  })

  it('say what they are called, whether a turn is going on, and whether they wait on a card the embed cannot show', async () => {
    const dashboard = api([
      row('plain'),
      row('busy', { running: true }),
      row('card', { needs_full_chat: true }),
      row('asked', { needs_input: true }),
      row('odd', { title: 7, running: 'yes', needs_full_chat: 1, needs_input: 'true' }),
    ])
    expect(await chats(dashboard, vi.fn()).list(PROJECT)).toEqual([
      { key: 'plain', title: 'chat plain', running: false, elsewhere: false },
      { key: 'busy', title: 'chat busy', running: true, elsewhere: false },
      { key: 'card', title: 'chat card', running: false, elsewhere: true },
      { key: 'asked', title: 'chat asked', running: false, elsewhere: false }, // a question card: the embed draws it and takes the answer
      { key: 'odd', title: '', running: false, elsewhere: false }, // what is not said plainly is not taken as said
    ])
  })

  it('are not made up when the dashboard gives no list', async () => {
    for (const answer of [{ slots: [row('a')] }, null, 'no', undefined]) {
      await expect(chats(api(answer), vi.fn()).list(PROJECT)).rejects.toThrow('no list of chats')
    }
    const refused = client({ get: vi.fn(async () => Promise.reject(refusal(403, 'forbidden'))), post: vi.fn() })
    await expect(chats(refused, vi.fn()).list(PROJECT)).rejects.toMatchObject({ status: 403 })
  })

  it('remember the one begun here, for that project', async () => {
    const dashboard = client({ get: vi.fn(), post: vi.fn(async () => ({ key: 'chat-1', project: PROJECT })) })
    const mine = chats(dashboard, vi.fn())
    expect(mine.begun(PROJECT)).toBeNull()
    await mine.begin(`${PROJECT}/`, '作りたいもの')
    expect(mine.begun(PROJECT)).toBe('chat-1')
    expect(mine.begun('/work/other')).toBeNull()
    expect(JSON.stringify(Object.entries(window.localStorage))).not.toContain('作りたいもの') // the key only, never the words

    // A chat the dashboard put on another folder is not this project's.
    dashboard.post.mockResolvedValueOnce({ key: 'chat-2', project: '/somewhere/else' })
    await mine.begin(PROJECT, '作りたいもの')
    expect(mine.begun(PROJECT)).toBe('chat-1')
  })

  it('work without the browser\'s memory', async () => {
    const dashboard = client({ get: vi.fn(), post: vi.fn(async () => ({ key: 'chat-1', project: PROJECT })) })
    const openChat = vi.fn()
    const mine = chats(dashboard, openChat)
    const broken = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('no storage')
    })
    const unread = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('no storage')
    })
    try {
      expect(await mine.begin(PROJECT, '作りたいもの')).toEqual({ key: 'chat-1', how: 'opened' })
      expect(openChat).toHaveBeenCalledTimes(1)
      expect(mine.begun(PROJECT)).toBeNull()
    } finally {
      broken.mockRestore()
      unread.mockRestore()
    }
  })

  it('are opened on the dashboard\'s chat page by their key, with no message', () => {
    const openChat = vi.fn()
    chats(client({ get: vi.fn(), post: vi.fn() }), openChat).open('chat-9')
    expect(openChat.mock.calls).toEqual([[{ slotKey: 'chat-9' }]])
  })
})

describe('the chat view', () => {
  it('draws the chat that moved last with the dashboard\'s own embed, and offers the others', async () => {
    const { list } = view([[chat('new'), chat('busy', { running: true }), chat('bare', { title: '' })]])
    expect(status()).toBe('読み込んでいます…')
    await waitFor(() => expect(shown()).toEqual(['new']))
    expect(status()).toBe('チャット 3 件')
    expect([...picker().options].map((option) => [option.value, option.textContent])).toEqual([
      ['new', 'chat new'],
      ['busy', 'chat busy（進行中）'],
      ['bare', '無題のチャット'],
    ])
    expect(picker().value).toBe('new')
    expect(screen.getByRole('region', { name: 'chat new' }).querySelector('[data-chat-embed="new"]')).toBeTruthy()
    expect(list.mock.calls).toEqual([[PROJECT]])
    expect(embed('new').hide).toEqual(['attach']) // a file would need a grant the app does not ask for
  })

  it('starts on the chat begun from this page, when it is still there', async () => {
    const mine = view([[chat('new'), chat('mine')]], { begun: 'mine' })
    await waitFor(() => expect(shown()).toEqual(['mine']))
    expect(picker().value).toBe('mine')
    mine.unmount()

    view([[chat('new'), chat('other')]], { begun: 'gone' })
    await waitFor(() => expect(shown()).toEqual(['new']))
  })

  it('draws the chat that is picked, one at a time, and keeps to it when the list is read again', async () => {
    const { list } = view([[chat('new'), chat('old')], [chat('newest'), chat('new'), chat('old')], [chat('newest')], [chat('newest'), chat('new'), chat('old')]], { begun: 'new' })
    await waitFor(() => expect(shown()).toEqual(['new']))
    const first = document.querySelector('[data-chat-embed]')
    fireEvent.change(picker(), { target: { value: 'old' } })
    expect(shown()).toEqual(['old'])
    expect(document.querySelector('[data-chat-embed]')).not.toBe(first) // a new embed, so nothing written for one chat stays in the box of another
    expect(screen.getByRole('region', { name: 'chat old' })).toBeTruthy()

    fireEvent.click(again())
    await waitFor(() => expect(picker().options).toHaveLength(3))
    expect(shown()).toEqual(['old'])

    fireEvent.click(again()) // the picked one is gone: back to the first of the list
    await waitFor(() => expect(shown()).toEqual(['newest']))
    expect(screen.queryByRole('combobox')).toBeNull() // one chat: nothing to choose
    expect(list).toHaveBeenCalledTimes(3)

    fireEvent.click(again()) // and when it is back, the chat on show stays
    await waitFor(() => expect(picker().options).toHaveLength(3))
    expect(shown()).toEqual(['newest'])
  })

  it('chooses a chat a message went to, then one begun here since, then the chat on show, then the one begun here, then the first', () => {
    const found = [chat('first'), chat('second'), chat('mine')]
    expect(chosen(found, null, null, undefined)).toBe('first') // nothing on show, nothing begun here
    expect(chosen(found, null, 'mine', undefined)).toBe('mine') // the first reading: the one begun here
    expect(chosen(found, 'second', 'mine', 'mine')).toBe('second') // the one on show stays
    expect(chosen(found, 'second', 'mine', null)).toBe('mine') // begun here since the last reading
    expect(chosen(found, 'second', 'mine', 'older')).toBe('mine')
    expect(chosen(found, 'second', 'elsewhere', null)).toBe('second') // begun, and not in the list
    expect(chosen(found, 'closed', 'mine', 'mine')).toBe('mine') // the one on show is gone
    expect(chosen(found, 'closed', 'closed', 'closed')).toBe('first')
    expect(chosen(found, 'second', null, 'mine')).toBe('second')
    expect(chosen([], 'second', 'mine', null)).toBeNull()
    expect(chosen(found, 'second', 'mine', 'mine', 'mine')).toBe('mine') // a message went to it since the last reading
    expect(chosen(found, 'second', 'mine', null, 'first')).toBe('first') // and that comes before one begun here since
    expect(chosen(found, 'second', 'mine', 'mine', 'closed')).toBe('second') // it went to one not in the list
    expect(chosen([], null, null, null, 'mine')).toBeNull()
  })

  it('goes to a chat begun from this page since the last reading', async () => {
    let begun: string | null = null
    const lists: Chat[][] = [[chat('a')], [chat('mine'), chat('a')], [chat('other'), chat('mine'), chat('a')]]
    let asked = 0
    const list = vi.fn(async () => lists[Math.min(asked++, lists.length - 1)])
    const fake: Chats = { begin: vi.fn(), list, begun: () => begun, open: vi.fn(), answered: vi.fn(), resume: vi.fn(), started: () => null }
    render(<ChatView project={PROJECT} chats={fake} Embed={ChatEmbed} shown />)
    await waitFor(() => expect(shown()).toEqual(['a']))

    begun = 'mine'
    fireEvent.click(again())
    await waitFor(() => expect(shown()).toEqual(['mine']))
    fireEvent.click(again()) // nothing begun since: it stays, though another chat moved
    await waitFor(() => expect(picker().options).toHaveLength(3))
    expect(shown()).toEqual(['mine'])
  })

  it('reads the list again, and shows the chat an answer went to, when the page sent one', async () => {
    const list = vi.fn(async () => [chat('a'), chat('b')])
    const fake: Chats = { begin: vi.fn(), list, begun: () => 'b', open: vi.fn(), answered: vi.fn(), resume: vi.fn(), started: () => null }
    const draw = (sent: { key: string } | null | undefined, front = true) => <ChatView project={PROJECT} chats={fake} Embed={ChatEmbed} shown={front} sent={sent} />
    const { rerender } = render(draw(undefined))
    await waitFor(() => expect(shown()).toEqual(['b'])) // the one begun here
    rerender(draw(null)) // nothing sent: not read again
    await act(async () => {})
    expect(list).toHaveBeenCalledTimes(1)

    fireEvent.change(picker(), { target: { value: 'a' } }) // the person turns to another chat
    expect(shown()).toEqual(['a'])
    const first = { key: 'b' }
    rerender(draw(first)) // and an answer goes to the one begun here: no chat is new, and still it is the one shown
    await waitFor(() => expect(shown()).toEqual(['b']))
    expect(list).toHaveBeenCalledTimes(2)
    rerender(draw(first)) // drawn again for the same answer: not read again
    await act(async () => {})
    expect(list).toHaveBeenCalledTimes(2)

    fireEvent.change(picker(), { target: { value: 'a' } })
    fireEvent.click(again()) // a later reading leaves the person's pick alone
    await waitFor(() => expect(list).toHaveBeenCalledTimes(3))
    await act(async () => {})
    expect(shown()).toEqual(['a'])
    rerender(draw({ key: 'b' })) // another answer to the same chat: shown once more
    await waitFor(() => expect(shown()).toEqual(['b']))
    expect(list).toHaveBeenCalledTimes(4)

    fireEvent.change(picker(), { target: { value: 'a' } })
    const last = { key: 'b' }
    rerender(draw(last, false)) // behind another tab: read when it is back in front, once
    await act(async () => {})
    expect(list).toHaveBeenCalledTimes(4)
    expect(shown()).toEqual(['a'])
    rerender(draw(last))
    await waitFor(() => expect(shown()).toEqual(['b']))
    expect(list).toHaveBeenCalledTimes(5)

    fireEvent.change(picker(), { target: { value: 'a' } })
    rerender(draw(last, false))
    rerender(draw(last)) // back in front with no new answer: the person's pick stays
    await waitFor(() => expect(list).toHaveBeenCalledTimes(6))
    await act(async () => {})
    expect(shown()).toEqual(['a'])
  })

  it('shows the chat an answer went to at the next reading that works', async () => {
    const { fake, rerender } = view([[chat('a'), chat('b')], new Error('offline'), [chat('a'), chat('b')]])
    await waitFor(() => expect(shown()).toEqual(['a']))
    rerender(<ChatView project={PROJECT} chats={fake} Embed={ChatEmbed} shown sent={{ key: 'b' }} />)
    expect((await screen.findByRole('alert')).textContent).toContain('チャットの一覧を読み直せませんでした')
    expect(shown()).toEqual(['a'])
    fireEvent.click(again())
    await waitFor(() => expect(shown()).toEqual(['b']))
  })

  it('shows the chat an answer went to when an older reading comes back first', async () => {
    const older = later<Chat[]>()
    const newer = later<Chat[]>()
    const { fake, list, rerender } = view([[chat('a'), chat('b')], older.promise, newer.promise])
    await waitFor(() => expect(shown()).toEqual(['a']))
    fireEvent.click(again())
    await waitFor(() => expect(list).toHaveBeenCalledTimes(2))
    rerender(<ChatView project={PROJECT} chats={fake} Embed={ChatEmbed} shown sent={{ key: 'b' }} />)
    await waitFor(() => expect(list).toHaveBeenCalledTimes(3))
    await act(async () => older.send([chat('a'), chat('b')])) // dropped: it does not use up the chat to show
    expect(shown()).toEqual(['a'])
    await act(async () => newer.send([chat('a'), chat('b')]))
    await waitFor(() => expect(shown()).toEqual(['b']))
  })

  it('tells the page when a turn of the chat on show ends, and not when one begins', async () => {
    const onTurnEnd = vi.fn()
    const list = vi.fn(async () => [chat('a'), chat('busy', { running: true })])
    const fake: Chats = { begin: vi.fn(), list, begun: () => null, open: vi.fn(), answered: vi.fn(), resume: vi.fn(), started: () => null }
    render(<ChatView project={PROJECT} chats={fake} Embed={ChatEmbed} shown onTurnEnd={onTurnEnd} />)
    await waitFor(() => expect(shown()).toEqual(['a']))
    act(() => embed('a').read({ at: 1, running: false }))
    act(() => embed('a').read({ at: 2, running: true }))
    act(() => embed('a').read({ at: 3, running: true }))
    expect(onTurnEnd).not.toHaveBeenCalled()
    act(() => embed('a').read({ at: 4, running: false }))
    expect(onTurnEnd).toHaveBeenCalledTimes(1)
    act(() => embed('a').read({ at: 5, running: false }))
    expect(onTurnEnd).toHaveBeenCalledTimes(1)

    fireEvent.change(picker(), { target: { value: 'busy' } }) // the list says a turn is going on in this one
    await waitFor(() => expect(shown()).toEqual(['busy']))
    act(() => embed('busy').read({ at: 6, running: false })) // and its first read says it has ended
    expect(onTurnEnd).toHaveBeenCalledTimes(2)
  })

  it('reads the list once when the dashboard says the chat on show is gone', async () => {
    const { list } = view([[chat('a'), chat('b')], [chat('b')]])
    await waitFor(() => expect(shown()).toEqual(['a']))
    act(() => embed('a').status('opening'))
    act(() => embed('a').status('shown'))
    act(() => embed('a').status('failed'))
    await act(async () => {})
    expect(list).toHaveBeenCalledTimes(1)

    act(() => embed('a').status('gone'))
    await waitFor(() => expect(shown()).toEqual(['b'])) // nothing is sent to a chat that is not there
    expect(list).toHaveBeenCalledTimes(2)
  })

  it('does not read again and again for a chat that stays gone', async () => {
    const { list } = view([[chat('a')]]) // the list keeps naming it
    await waitFor(() => expect(shown()).toEqual(['a']))
    act(() => embed('a').status('gone'))
    await waitFor(() => expect(list).toHaveBeenCalledTimes(2))
    act(() => embed('a').status('gone'))
    act(() => embed('a').status('gone'))
    await act(async () => {})
    expect(list).toHaveBeenCalledTimes(2)
  })

  it('says so when the project has no chat', async () => {
    view([[]])
    expect(await screen.findByText(/このプロジェクトのチャットは、まだありません。/)).toBeTruthy()
    expect(status()).toBe('チャット 0 件')
    expect(shown()).toEqual([])
    expect(screen.queryByRole('button', { name: 'チャットのページで開く' })).toBeNull()
  })

  it('says so when the list cannot be read at first, and reads it when asked again', async () => {
    view([refusal(403, 'forbidden'), [chat('a')]])
    expect((await screen.findByRole('alert')).textContent).toMatch(/^チャットの一覧を読めませんでした。/)
    expect(shown()).toEqual([])
    expect(status()).toBe('')

    fireEvent.click(again())
    await waitFor(() => expect(shown()).toEqual(['a']))
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('keeps the chat on show, and what is written in it, when a later reading fails', async () => {
    const { list } = view([[chat('a'), chat('b')], refusal(500, 'server_error'), [chat('a')]])
    await waitFor(() => expect(shown()).toEqual(['a']))
    const before = document.querySelector('[data-chat-embed="a"]')

    act(() => embed('a').read({ at: 1, running: true })) // a turn began: the list is read, and that fails
    expect((await screen.findByRole('alert')).textContent).toMatch(/^チャットの一覧を読み直せませんでした。前に読んだ一覧のままです。/)
    expect(document.querySelector('[data-chat-embed="a"]')).toBe(before) // the same embed: nothing written in it is lost
    expect(status()).toBe('チャット 2 件')
    expect(picker().value).toBe('a')
    expect(again().getAttribute('aria-busy')).not.toBe('true')

    fireEvent.click(again())
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull())
    expect(document.querySelector('[data-chat-embed="a"]')).toBe(before)
    expect(status()).toBe('チャット 1 件')
    expect(list).toHaveBeenCalledTimes(3)
  })

  it('sends the person to the chat\'s own page, always by a button and with a word when the chat waits on a card', async () => {
    const { open } = view([[chat('plain'), chat('card', { elsewhere: true })]])
    await waitFor(() => expect(shown()).toEqual(['plain']))
    expect(screen.queryByText(/ここには出ないカードで止まっています/)).toBeNull()
    fireEvent.click(elsewhere())
    expect(open).toHaveBeenLastCalledWith('plain')

    fireEvent.change(picker(), { target: { value: 'card' } })
    expect(screen.getByText(/ここには出ないカードで止まっています/)).toBeTruthy()
    fireEvent.click(elsewhere())
    expect(open).toHaveBeenLastCalledWith('card')
    expect(open).toHaveBeenCalledTimes(2)
  })

  it('reads the list again when a turn of the shown chat starts or ends', async () => {
    const { list } = view([[chat('a'), chat('b')], [chat('a', { running: true }), chat('b')], [chat('a', { elsewhere: true }), chat('b')]])
    await waitFor(() => expect(shown()).toEqual(['a']))
    act(() => embed('a').read({ at: 1, running: false })) // as the list said: nothing new
    act(() => embed('a').read({ at: 2, running: false }))
    expect(list).toHaveBeenCalledTimes(1)

    act(() => embed('a').read({ at: 3, running: true })) // a turn began
    await waitFor(() => expect(picker().options[0].textContent).toBe('chat a（進行中）'))
    act(() => embed('a').read({ at: 4, running: true }))
    expect(list).toHaveBeenCalledTimes(2)

    act(() => embed('a').read({ at: 5, running: false })) // and ended, waiting on a card
    expect(await screen.findByText(/ここには出ないカードで止まっています/)).toBeTruthy()
    expect(list).toHaveBeenCalledTimes(3)
  })

  it('reads the list again when the chat\'s first read says other than the list did, for each chat on its own', async () => {
    const { list } = view([[chat('a'), chat('b')]])
    await waitFor(() => expect(shown()).toEqual(['a']))
    act(() => embed('a').read({ at: 1, running: true })) // the list said it was still
    await waitFor(() => expect(list).toHaveBeenCalledTimes(2))

    fireEvent.change(picker(), { target: { value: 'b' } })
    act(() => embed('b').read({ at: 2, running: false })) // as the list said of this one, whatever the last chat was doing
    await act(async () => {})
    expect(list).toHaveBeenCalledTimes(2)
    act(() => embed('b').read({ at: 3, running: true }))
    await waitFor(() => expect(list).toHaveBeenCalledTimes(3))
  })

  it('reads the list each time it comes to the front, and not while it is behind', async () => {
    const lists: Chat[][] = [[chat('a')], [chat('b'), chat('a')]]
    let asked = 0
    const list = vi.fn(async () => lists[Math.min(asked++, lists.length - 1)])
    const fake: Chats = { begin: vi.fn(), list, begun: () => null, open: vi.fn(), answered: vi.fn(), resume: vi.fn(), started: () => null }
    const { rerender } = render(<ChatView project={PROJECT} chats={fake} Embed={ChatEmbed} shown={false} />)
    await act(async () => {})
    expect(list).not.toHaveBeenCalled()

    rerender(<ChatView project={PROJECT} chats={fake} Embed={ChatEmbed} shown />)
    await waitFor(() => expect(shown()).toEqual(['a']))
    rerender(<ChatView project={PROJECT} chats={fake} Embed={ChatEmbed} shown={false} />)
    await act(async () => {})
    expect(list).toHaveBeenCalledTimes(1)
    expect(shown()).toEqual(['a']) // still there, as it was left

    rerender(<ChatView project={PROJECT} chats={fake} Embed={ChatEmbed} shown />)
    await waitFor(() => expect([...picker().options].map((option) => option.value)).toEqual(['b', 'a']))
    expect(list).toHaveBeenCalledTimes(2)
    expect(shown()).toEqual(['a']) // another chat moved; the one on show stays

    // The dashboard handing the page its chat launcher anew is no reason to read again.
    rerender(<ChatView project={PROJECT} chats={{ ...fake }} Embed={ChatEmbed} shown />)
    await act(async () => {})
    expect(list).toHaveBeenCalledTimes(2)
  })

  it('reads once however often the button is pressed while a reading is out', async () => {
    const slow = later<Chat[]>()
    const { list } = view([slow.promise, [chat('newer')]])
    await waitFor(() => expect(list).toHaveBeenCalledTimes(1))
    expect(again().getAttribute('aria-busy')).toBe('true')
    fireEvent.click(again())
    expect(list).toHaveBeenCalledTimes(1)
    slow.send([chat('older')])
    await waitFor(() => expect(shown()).toEqual(['older']))
    expect(again().getAttribute('aria-busy')).not.toBe('true')
  })

  it('shows the list asked for last, and stays busy for it, when an earlier answer comes back late', async () => {
    const older = later<Chat[]>()
    const newer = later<Chat[]>()
    const lists: Listing[] = [[chat('a')], older.promise, newer.promise]
    let asked = 0
    const list = vi.fn(async () => lists[Math.min(asked++, lists.length - 1)] as Chat[] | Promise<Chat[]>)
    const fake: Chats = { begin: vi.fn(), list, begun: () => null, open: vi.fn(), answered: vi.fn(), resume: vi.fn(), started: () => null }
    const { rerender } = render(<ChatView project={PROJECT} chats={fake} Embed={ChatEmbed} shown />)
    await waitFor(() => expect(shown()).toEqual(['a']))
    rerender(<ChatView project={PROJECT} chats={fake} Embed={ChatEmbed} shown={false} />)
    rerender(<ChatView project={PROJECT} chats={fake} Embed={ChatEmbed} shown />) // the older reading
    await waitFor(() => expect(list).toHaveBeenCalledTimes(2))
    act(() => embed('a').read({ at: 1, running: true })) // the newer reading
    await waitFor(() => expect(list).toHaveBeenCalledTimes(3))

    await act(async () => older.send([chat('late')]))
    expect(shown()).toEqual(['a']) // the late answer is not shown
    expect(again().getAttribute('aria-busy')).toBe('true') // and the newer reading is still out
    await act(async () => newer.send([chat('b')]))
    await waitFor(() => expect(shown()).toEqual(['b']))
    expect(again().getAttribute('aria-busy')).not.toBe('true')
  })

  it('drops a failure that comes back after a newer reading', async () => {
    const first = later<Chat[]>()
    const lists: Listing[] = [[chat('a')], first.promise, [chat('b')]]
    let asked = 0
    const list = vi.fn(async () => lists[Math.min(asked++, lists.length - 1)] as Chat[] | Promise<Chat[]>)
    const fake: Chats = { begin: vi.fn(), list, begun: () => null, open: vi.fn(), answered: vi.fn(), resume: vi.fn(), started: () => null }
    const { rerender } = render(<ChatView project={PROJECT} chats={fake} Embed={ChatEmbed} shown />)
    await waitFor(() => expect(shown()).toEqual(['a']))
    rerender(<ChatView project={PROJECT} chats={fake} Embed={ChatEmbed} shown={false} />)
    rerender(<ChatView project={PROJECT} chats={fake} Embed={ChatEmbed} shown />) // the slow reading
    await waitFor(() => expect(list).toHaveBeenCalledTimes(2))
    act(() => embed('a').read({ at: 1, running: true })) // a newer reading, answered at once
    await waitFor(() => expect(shown()).toEqual(['b']))
    await act(async () => first.send(Promise.reject(refusal(500, 'server_error'))))
    expect(shown()).toEqual(['b'])
    expect(screen.queryByRole('alert')).toBeNull()
    expect(again().getAttribute('aria-busy')).not.toBe('true')
  })

  it('says so on a dashboard that has no embed or cannot open a chat, and asks it for nothing', () => {
    const list = vi.fn(async () => [chat('a')])
    const fake: Chats = { begin: vi.fn(), list, begun: () => null, open: vi.fn(), answered: vi.fn(), resume: vi.fn(), started: () => null }
    const old = render(<ChatView project={PROJECT} chats={fake} Embed={undefined} shown />)
    expect(screen.getByText(/この版の Kiro Crew では、チャットをここに出せません。/)).toBeTruthy()
    expect(shown()).toEqual([])
    expect(list).not.toHaveBeenCalled()
    old.unmount()

    render(<ChatView project={PROJECT} chats={null} Embed={ChatEmbed} shown />)
    expect(screen.getByText(/この版の Kiro Crew では、チャットをここに出せません。/)).toBeTruthy()
    expect(list).not.toHaveBeenCalled()
  })
})

describe('the chat tab of the page', () => {
  function page(rows: unknown[] = [row('chat-1', { last_activity_ts: 2 }), row('chat-0', { last_activity_ts: 1 }), row('elsewhere', { project: '/work/other', last_activity_ts: 3 })]) {
    window.localStorage.setItem('aidlc-board:project', PROJECT)
    const get = vi.fn(async (path: string): Promise<unknown> => {
      if (path === SLOTS) return rows
      if (path.startsWith('/apps/aidlc-board/api/setup?')) return SETUP.chosen
      if (path.startsWith('/apps/aidlc-board/api/questions?')) return { project: PROJECT, files: FILES }
      if (path.startsWith('/apps/aidlc-board/api/questions/file?')) return FILE
      throw refusal(404, 'not_found')
    })
    const post = vi.fn()
    setApi({ get, post })
    render(<App />)
    return { get, post }
  }
  const tab = (name: string) => screen.getByRole('tab', { name })
  const lists = (get: ReturnType<typeof page>['get']) => get.mock.calls.filter(([path]) => path === SLOTS).length

  it('reads the chats when the tab is opened, and draws the project\'s newest one', async () => {
    const { get, post } = page()
    await screen.findByRole('navigation', { name: '質問ファイル' })
    await waitFor(() => expect(lists(get)).toBe(1)) // once, for the top of the page: whether a chat is in a turn says whose move it is
    expect(shown()).toEqual([]) // no chat is drawn before anyone looks

    fireEvent.click(tab('対話'))
    await waitFor(() => expect(shown()).toEqual(['chat-1']))
    expect(tab('対話').getAttribute('aria-selected')).toBe('true')
    expect(screen.getByRole('tabpanel').getAttribute('aria-labelledby')).toBe(tab('対話').id)
    expect([...picker().options].map((option) => option.value)).toEqual(['chat-1', 'chat-0']) // not the other project's
    expect(lists(get)).toBe(2)
    expect(post).not.toHaveBeenCalled() // looking sends nothing
    expect(launches).toEqual([])
  })

  it('keeps the chat as it was left behind another tab, and reads the list again on the way back', async () => {
    const { get } = page()
    await screen.findByRole('navigation', { name: '質問ファイル' })
    fireEvent.click(tab('対話'))
    await waitFor(() => expect(shown()).toEqual(['chat-1']))
    fireEvent.change(picker(), { target: { value: 'chat-0' } })
    const embed = document.querySelector('[data-chat-embed="chat-0"]')

    fireEvent.click(tab('質問'))
    expect(screen.queryByRole('combobox', { name: '見るチャット' })).toBeNull() // hidden
    expect(document.querySelector('[data-chat-embed="chat-0"]')).toBe(embed) // and not thrown away
    expect(lists(get)).toBe(2) // one for the top of the page, one for the tab

    fireEvent.click(tab('対話'))
    await waitFor(() => expect(lists(get)).toBe(3))
    expect(picker().value).toBe('chat-0')
    expect(document.querySelector('[data-chat-embed="chat-0"]')).toBe(embed)
  })

  it('opens the chat\'s own page through the dashboard', async () => {
    page()
    await screen.findByRole('navigation', { name: '質問ファイル' })
    fireEvent.click(tab('対話'))
    await waitFor(() => expect(shown()).toEqual(['chat-1']))
    fireEvent.click(elsewhere())
    expect(launches).toEqual([{ slotKey: 'chat-1' }])
  })

  it('starts the chats afresh on another project', async () => {
    const { get } = page([row('chat-1'), row('picked-1', { project: '/work/picked' })])
    await screen.findByRole('navigation', { name: '質問ファイル' })
    fireEvent.click(tab('対話'))
    await waitFor(() => expect(shown()).toEqual(['chat-1']))

    fireEvent.click(screen.getByRole('button', { name: 'プロジェクトを選ぶ' }))
    fireEvent.click(screen.getByRole('button', { name: 'pick /work/picked' }))
    expect(shown()).toEqual([]) // the last project's chat is not shown under the new project's name
    await waitFor(() => expect(shown()).toEqual(['picked-1']))
    expect(lists(get)).toBe(4) // for each project: one for the top of the page, one for the tab
  })
})
