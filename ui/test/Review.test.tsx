import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from '../src/App'
import { DocumentsView, type Review } from '../src/DocumentsView'
import { QuestionsView } from '../src/QuestionsView'
import type { Board } from '../src/api'
import type { Chat, Send } from '../src/chats'
import type { Approvals, DocumentFile, DocumentList, DocumentText, FileSummary, GateApproval } from '../src/types'
import { sends, setApi } from './host'
import { APPROVALS, DOCUMENT, DOCUMENTS, FILE, FILES, OLDER_DOCUMENTS, PROGRESS, SETUP, WAITING } from './sample'

afterEach(() => {
  cleanup()
  setApi(null)
  sends.length = 0
  window.localStorage.clear()
})

const PROJECT = '/work/demo'
const WORK = { space: DOCUMENTS.space, intent: DOCUMENTS.intent }
const GATE = APPROVALS.approvals[0] as GateApproval
const REQUIREMENTS = DOCUMENT.path
const APPROVE = '「要件の整理（requirements-analysis）」を承認します（Approve）。'
const CHANGE = '「要件の整理（requirements-analysis）」に直しをお願いします（Request Changes）。'

function refusal(status: number, error: string) {
  return Object.assign(new Error(`API ${status}`), { name: 'AppApiError', status, body: JSON.stringify({ error, message: error }) })
}

const chat = (key: string, more: Partial<Chat> = {}): Chat => ({ key, title: `chat ${key}`, running: false, elsewhere: false, ...more })
const file = (path: string) => DOCUMENTS.documents.find((one) => one.path === path) as DocumentFile
const called = (name: string) => DOCUMENTS.documents.find((one) => one.name === name && one.kind === 'document') as DocumentFile
const textOf = (one: DocumentFile, list: DocumentList = DOCUMENTS): DocumentText => {
  const { bytes: _bytes, ...rest } = one
  return { ...rest, space: list.space, intent: list.intent, text: `# ${one.title || one.name}\n` }
}

/** The documents beside what waits: `gates` of `work`, answered through a chat of the project. */
function view({ list = DOCUMENTS, gates = [GATE], work = WORK as Review['work'], withReview = true, withSend = true }: { list?: DocumentList; gates?: GateApproval[]; work?: Review['work']; withReview?: boolean; withSend?: boolean } = {}) {
  const documents = vi.fn(async (_project: string, _work?: { space: string; intent: string }) => list)
  const document = vi.fn(async (_project: string, path: string) => (path === REQUIREMENTS && list === DOCUMENTS ? DOCUMENT : textOf(list.documents.find((one) => one.path === path) as DocumentFile, list)))
  const fake = { list: vi.fn(async (_project: string) => [chat('a')]), begun: vi.fn((_project: string) => null), answered: vi.fn(), resume: vi.fn() }
  const send = vi.fn(async (_key: string, _message: string): ReturnType<Send> => ({ status: 'dispatched' }) as never)
  const onAnswered = vi.fn()
  const board = { documents, document } as unknown as Board
  const review = (): Review | undefined => (withReview ? { work, gates, chats: fake, send: withSend ? send : undefined, onAnswered } : undefined)
  const drawn = render(<DocumentsView project={PROJECT} board={board} review={review()} again={0} />)
  const again = (count: number) => drawn.rerender(<DocumentsView project={PROJECT} board={board} review={review()} again={count} />)
  return { documents, document, send, onAnswered, list: fake.list, again, ...drawn }
}

const nav = () => screen.findByRole('navigation', { name: '文書の一覧' })
const sub = (button: Element) => button.querySelector('.ab-file-sub')?.textContent
/** The rows of the list for files of this name, as the list shows it under the title. */
const rowsOf = (name: string) => [...screen.getByRole('navigation', { name: '文書の一覧' }).querySelectorAll('button')].filter((one) => sub(one) === name)
const row = (name: string) => rowsOf(name)[0] as HTMLButtonElement
const marked = (button: Element) => button.querySelector('[data-variant="warn"]')?.textContent === '承認待ち'
const waits = () => [...screen.getByRole('navigation', { name: '文書の一覧' }).querySelectorAll('button')].filter(marked).map(sub)
const box = () => screen.findByRole('region', { name: 'この文書のレビュー' })
const noBox = () => expect(screen.queryByRole('region', { name: 'この文書のレビュー' })).toBeNull()
const words = (within_: HTMLElement) => within(within_).getByRole('textbox') as HTMLTextAreaElement
const sendButton = (within_: HTMLElement) => within(within_).getByRole('button', { name: 'チャットへ送る' }) as HTMLButtonElement
/** Open a document from the list and wait for its text. */
async function reading(one: DocumentFile) {
  await nav()
  fireEvent.click(row([one.folder, `${one.name}.md`].filter(Boolean).join('/')))
  await waitFor(() => expect(screen.getByRole('article').querySelector('[data-markdown]')).toBeTruthy())
}

describe('the documents of a stage that waits for approval', () => {
  it('are marked in the list, and no other file is', async () => {
    view()
    await nav()
    expect(waits()).toEqual(['requirements.md'])
    // The stage's review file is read beside the document; the answer is given under the document.
    expect(row('reviews/review-01.md').querySelector('[data-variant]')?.textContent).toBe('レビュー')
  })

  it('are marked for the unit the gate is of, and for every unit when it names none', async () => {
    const one = view({ gates: [{ kind: 'gate', phase: 'construction', stage: 'functional-design', unit: 'u1-booking', together: [] }] })
    await nav()
    expect(rowsOf('functional-spec.md').map(marked)).toEqual([true, false]) // u1-booking's, not u2-admin's
    expect(waits()).toEqual(['functional-spec.md'])
    one.unmount()
    view({ gates: [{ kind: 'gate', phase: 'construction', stage: 'functional-design', unit: '', together: [] }] })
    await nav()
    expect(waits()).toEqual(['functional-spec.md', 'functional-spec.md'])
  })

  it('are marked for every stage that one approval answers together, and answered for all of them', async () => {
    // Once every unit is through its stages, AI-DLC may take one approval for all those stages, on the first of them.
    view({ gates: [{ kind: 'gate', phase: 'construction', stage: 'functional-design', unit: '', together: ['functional-design', 'code-generation'] }] })
    await nav()
    expect(waits()).toEqual(['functional-spec.md', 'code-summary.md', 'functional-spec.md'])
    await reading(called('code-summary'))
    const answer = await box()
    expect(answer.querySelector('.ab-title')?.textContent).toBe('「機能の設計」など 2 つの段階は、まとめてあなたの承認を待っています。読み終えたら、ここで答えられます。')
    expect(answer.querySelector('[data-together]')?.textContent).toBe('承認も直しの頼みも、この 2 つの段階にまとめて効きます: 「機能の設計」「コードを書く」')
    expect(within(answer).getByText(/承認は、これらの段階の文書ぜんぶへの答えです。/)).toBeTruthy()
    expect([...answer.querySelectorAll('.ab-link')].map((one) => one.textContent)).toHaveLength(2) // the two units' documents of the other stage
    fireEvent.click(within(answer).getByRole('button', { name: '承認する' }))
    await waitFor(() => expect(words(answer).value).toBe('「機能の設計（functional-design）」、「コードを書く（code-generation）」をまとめて承認します（Approve）。'))
    // A change asked for under a document names the document's stage and unit: AI-DLC takes that unit through that stage again.
    fireEvent.click(within(answer).getByRole('button', { name: '直しを頼む' }))
    await waitFor(() =>
      expect(words(answer).value).toBe(
        '「機能の設計（functional-design）」、「コードを書く（code-generation）」に直しをお願いします（Request Changes）。\n\n「コードを書く（code-generation）」（ユニット u1-booking）の文書「コードのまとめ」（code-summary.md）について:\n',
      ),
    )
    expect(within(answer).getByText('何を直してほしいかを、文に書き足してください。')).toBeTruthy()
  })

  it('names only so many of the other documents under the open one', async () => {
    const more = Array.from({ length: 12 }, (_, index): DocumentFile => ({ ...file(REQUIREMENTS), name: `note-${index}`, title: `Note ${index}`, path: REQUIREMENTS.replace('requirements.md', `note-${index}.md`) }))
    view({ list: { ...DOCUMENTS, documents: [...DOCUMENTS.documents, ...more] } })
    await reading(file(REQUIREMENTS))
    const answer = await box()
    expect(answer.querySelectorAll('.ab-link')).toHaveLength(8)
    expect(answer.querySelector('[data-more]')?.textContent).toBe('ほか 4 件は、一覧にあります。')
    // A mark between two names tells them apart: a title may hold spaces.
    expect(answer.querySelector('.ab-link')?.closest('p')?.textContent).toContain('Note 0・Note 1・Note 2')
  })

  it('are not marked in another piece of work, or where nothing is known to wait', async () => {
    // An older piece of work with a document of a stage that has the same name as the waiting one.
    const old = { ...OLDER_DOCUMENTS.documents[0], kind: 'document' as const, name: 'functional-spec', path: OLDER_DOCUMENTS.documents[0].path.replace('functional-design-questions.md', 'functional-spec.md') }
    const other = view({ list: { ...OLDER_DOCUMENTS, documents: [old] }, gates: [{ kind: 'gate', phase: old.phase, stage: old.stage, unit: '', together: [] }] })
    await nav()
    expect(rowsOf('functional-spec.md')).toHaveLength(1)
    expect(waits()).toEqual([]) // the gates are of the work AI-DLC is on, not of the older one shown
    fireEvent.click(row('functional-spec.md'))
    await waitFor(() => expect(screen.getByRole('article').querySelector('[data-markdown]')).toBeTruthy())
    noBox()
    other.unmount()
    const none = view({ work: null })
    await nav()
    expect(waits()).toEqual([])
    none.unmount()
    view({ withReview: false })
    await nav()
    expect(waits()).toEqual([])
  })
})

describe('reviewing a document on the page', () => {
  it('offers the stage\'s two answers under the document, and sends approval as the person\'s message', async () => {
    const { send, onAnswered } = view()
    await reading(file(REQUIREMENTS))
    const found = await box()
    expect(screen.getByRole('article').contains(found)).toBe(true) // under the text that was read
    expect(within(found).getByRole('heading').textContent).toBe('「要件の整理」は、あなたの承認を待っています。読み終えたら、ここで答えられます。')
    expect(within(found).getAllByRole('button').map((button) => button.textContent)).toEqual(['承認する', '直しを頼む'])
    expect(send).not.toHaveBeenCalled()
    fireEvent.click(within(found).getByRole('button', { name: '承認する' }))
    await waitFor(() => expect(words(found).value).toBe(APPROVE))
    expect(within(found).getByRole('form', { name: '「要件の整理」の承認への答え' })).toBeTruthy()
    fireEvent.click(sendButton(found))
    await waitFor(() => expect(send.mock.calls).toEqual([['a', APPROVE]]))
    expect((await within(found).findByRole('status')).textContent).toBe('答えを送りました。AI-DLC が読むと、この承認待ちは消えます。続きは「対話」に出ます。')
    expect(onAnswered.mock.calls).toEqual([['a', 'sent']])
  })

  it('begins a request for changes with the document it is about, and sends it only with what to change', async () => {
    const { send } = view()
    await reading(file(REQUIREMENTS))
    const found = await box()
    fireEvent.click(within(found).getByRole('button', { name: '直しを頼む' }))
    const begun = `${CHANGE}\n\n文書「${DOCUMENT.title}」（requirements.md）について:\n`
    await waitFor(() => expect(words(found).value).toBe(begun))
    expect(sendButton(found).disabled).toBe(true)
    fireEvent.change(words(found), { target: { value: `${begun}3 章の上限を 5 件にしてください。` } })
    expect(sendButton(found).disabled).toBe(false)
    fireEvent.click(sendButton(found))
    await waitFor(() => expect(send.mock.calls).toEqual([['a', `${begun}3 章の上限を 5 件にしてください。`]]))
  })

  it('names a document without a title by its file name', async () => {
    const plain = { ...file(REQUIREMENTS), title: '' }
    view({ list: { ...DOCUMENTS, documents: DOCUMENTS.documents.map((one) => (one.path === REQUIREMENTS ? plain : one)) } })
    await reading(plain)
    const found = await box()
    fireEvent.click(within(found).getByRole('button', { name: '直しを頼む' }))
    await waitFor(() => expect(words(found).value).toBe(`${CHANGE}\n\n文書「requirements」（requirements.md）について:\n`))
  })

  it('names the stage\'s other documents, since the answer is for all of them', async () => {
    const stories = { ...file(REQUIREMENTS), path: REQUIREMENTS.replace('requirements.md', 'user-stories.md'), name: 'user-stories', title: 'ユーザーストーリー' }
    const list = { ...DOCUMENTS, documents: [...DOCUMENTS.documents, stories] }
    view({ list })
    await reading(file(REQUIREMENTS))
    const found = await box()
    expect(found.textContent).toContain('承認は、この段階の文書ぜんぶへの答えです。ほかの文書:')
    // The review file and the question file of the stage are not documents to approve.
    expect([...found.querySelectorAll('.ab-link')].map((link) => link.textContent)).toEqual(['ユーザーストーリー'])
    fireEvent.click(within(found).getByRole('button', { name: 'ユーザーストーリー' }))
    await waitFor(() => expect(screen.getByRole('article').querySelector('[data-markdown]')?.textContent).toBe('# ユーザーストーリー\n'))
    expect([...(await box()).querySelectorAll('.ab-link')].map((link) => link.textContent)).toEqual([DOCUMENT.title])
  })

  it('says nothing of other documents when the stage has one', async () => {
    view()
    await reading(file(REQUIREMENTS))
    expect((await box()).textContent).not.toContain('ほかの文書')
  })

  it('is offered only under a document of a stage that waits', async () => {
    view()
    await reading(called('constraint-register')) // another stage
    noBox()
    fireEvent.click(row('reviews/review-01.md')) // the waiting stage's review file: read, not approved
    await waitFor(() => expect(screen.getByRole('article').querySelector('[data-markdown]')?.textContent).toBe('# レビュー 1\n'))
    noBox()
  })

  it('is not offered where nothing is known to wait', async () => {
    view({ withReview: false })
    await reading(file(REQUIREMENTS))
    noBox()
  })

  it('shows no answers where the dashboard sends nothing for a page', async () => {
    view({ withSend: false })
    await reading(file(REQUIREMENTS))
    const found = await box()
    expect(within(found).queryAllByRole('button')).toEqual([])
    expect(found.textContent).toContain('この版の Kiro Crew では、ここから答えを送れません。')
  })

  it('goes away once the stage no longer waits, and the document stays open', async () => {
    const documents = vi.fn(async () => DOCUMENTS)
    const document = vi.fn(async () => DOCUMENT)
    const board = { documents, document } as unknown as Board
    const review = (gates: GateApproval[]): Review => ({ work: WORK, gates, chats: null, send: undefined, onAnswered: vi.fn() })
    const drawn = render(<DocumentsView project={PROJECT} board={board} review={review([GATE])} again={0} />)
    await reading(file(REQUIREMENTS))
    await box()
    drawn.rerender(<DocumentsView project={PROJECT} board={board} review={review([])} again={0} />)
    noBox()
    expect(waits()).toEqual([])
    expect(screen.getByRole('article').querySelector('[data-markdown]')?.textContent).toBe(DOCUMENT.text)
  })
})

describe('the documents of a stage asked for from elsewhere on the page', () => {
  /** The view, and a way to ask it for a stage's documents as a card does. */
  function asking(lists: DocumentList[] = [DOCUMENTS]) {
    // Without a work named, the backend lists the work in hand: the first of `lists`.
    const documents = vi.fn(async (_project: string, work?: { space: string; intent: string }) => (work ? (lists.find((list) => list.intent === work.intent) ?? lists[0]) : lists[0]))
    const document = vi.fn(async (_project: string, path: string) => (path === REQUIREMENTS ? DOCUMENT : textOf([...DOCUMENTS.documents, ...OLDER_DOCUMENTS.documents].find((one) => one.path === path) as DocumentFile)))
    const board = { documents, document } as unknown as Board
    const review: Review = { work: WORK, gates: [GATE], chats: null, send: undefined, onAnswered: vi.fn() }
    const drawn = render(<DocumentsView project={PROJECT} board={board} review={review} show={null} />)
    let asked: { stage: string; unit: string; name?: string; label?: string } | null = null
    const show = (stage: string, unit = '', name?: string, label?: string) => {
      asked = { stage, unit, name, label }
      drawn.rerender(<DocumentsView project={PROJECT} board={board} review={review} show={asked} />)
    }
    // The work may have moved on: the list is read again by itself, what was asked for staying as it is.
    const again = (round: number) => drawn.rerender(<DocumentsView project={PROJECT} board={board} review={review} show={asked} again={round} />)
    return { documents, document, show, again, ...drawn }
  }
  const current = () => [...screen.getByRole('navigation', { name: '文書の一覧' }).querySelectorAll('button')].filter((one) => one.getAttribute('aria-current') === 'true').map(sub)

  it('opens the first document of that stage, after reading the list again', async () => {
    const { documents, show } = asking()
    await nav()
    expect(current()).toEqual([]) // nothing is opened until asked
    show('requirements-analysis')
    await waitFor(() => expect(current()).toEqual(['requirements.md']))
    expect(documents.mock.calls).toEqual([[PROJECT, undefined], [PROJECT, undefined]])
    await box() // the answers are right under what was opened
  })

  it('opens the document of the unit asked for, and the first unit\'s when none is named', async () => {
    const { show, document } = asking()
    await nav()
    show('functional-design', 'u2-admin')
    await waitFor(() => expect(document.mock.calls.map(([, path]) => path)).toEqual([called('functional-spec').path.replace('u1-booking', 'u2-admin')]))
    show('functional-design')
    await waitFor(() => expect(document.mock.calls.map(([, path]) => path).at(-1)).toBe(called('functional-spec').path))
  })

  it('opens it again when asked again, after the person looked at another document', async () => {
    const { show } = asking()
    await nav()
    show('requirements-analysis')
    await waitFor(() => expect(current()).toEqual(['requirements.md']))
    fireEvent.click(row('constraint-register.md'))
    await waitFor(() => expect(current()).toEqual(['constraint-register.md']))
    show('requirements-analysis')
    await waitFor(() => expect(current()).toEqual(['requirements.md']))
  })

  it('says that the stage has no document yet, and does not show another stage\'s as if it were its own', async () => {
    const { show, documents } = asking()
    await nav()
    fireEvent.click(row('constraint-register.md'))
    await waitFor(() => expect(current()).toEqual(['constraint-register.md']))
    show('user-stories')
    await waitFor(() => expect(documents).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(current()).toEqual([]))
    expect(within(screen.getByRole('article')).getByRole('status').textContent).toBe('「ユーザーストーリー」の文書は、まだありません。書かれたら、「一覧を読み直す」で出ます。')
    // A document the person opens instead is theirs: the stage is no longer looked for.
    fireEvent.click(row('constraint-register.md'))
    await waitFor(() => expect(current()).toEqual(['constraint-register.md']))
    expect(within(screen.getByRole('article')).queryByRole('status')).toBeNull()
  })

  it('names the unit whose stage has no document yet', async () => {
    const { show } = asking()
    await nav()
    show('code-generation', 'u9-none')
    expect((await within(screen.getByRole('article')).findByRole('status')).textContent).toBe('ユニット「u9-none」の「コードを書く」の文書は、まだありません。書かれたら、「一覧を読み直す」で出ます。')
  })

  it('opens the stage\'s document once it is written and the list is read again', async () => {
    const written: DocumentFile = { ...file(REQUIREMENTS), stage: 'user-stories', name: 'stories', path: REQUIREMENTS.replace('requirements-analysis/requirements.md', 'user-stories/stories.md') }
    const lists = [DOCUMENTS]
    const documents = vi.fn(async () => lists[0])
    const document = vi.fn(async (_project: string, path: string) => textOf([...lists[0].documents].find((one) => one.path === path) as DocumentFile))
    const board = { documents, document } as unknown as Board
    const review: Review = { work: WORK, gates: [], chats: null, send: undefined, onAnswered: vi.fn() }
    const drawn = render(<DocumentsView project={PROJECT} board={board} review={review} show={null} />)
    await nav()
    drawn.rerender(<DocumentsView project={PROJECT} board={board} review={review} show={{ stage: 'user-stories', unit: '' }} />)
    await within(screen.getByRole('article')).findByRole('status')
    lists[0] = { ...DOCUMENTS, documents: [...DOCUMENTS.documents, written] }
    fireEvent.click(screen.getByRole('button', { name: '一覧を読み直す' }))
    await waitFor(() => expect(document.mock.calls.map(([, path]) => path).at(-1)).toBe(written.path))
    expect(within(screen.getByRole('article')).queryByRole('status')).toBeNull()
  })

  it('opens the document named, and no other document in its place when the stage does not have it', async () => {
    const { show, document } = asking()
    await nav()
    show('functional-design', 'u1-booking', 'functional-spec')
    await waitFor(() => expect(document.mock.calls.map(([, path]) => path).at(-1)).toBe(called('functional-spec').path))
    // The stage has documents, and not the one asked for: another one is not shown as if it were that one.
    show('requirements-analysis', '', 'code-generation-plan')
    expect((await within(screen.getByRole('article')).findByRole('status')).textContent).toBe('「要件の整理」の文書（code-generation-plan）は、まだありません。書かれたら、「一覧を読み直す」で出ます。')
    expect(current()).toEqual([])
    // The card's own word for it, so that the person knows it for what the card spoke of.
    show('code-generation', 'u1-booking', 'code-generation-plan', '計画の文書')
    await waitFor(() => expect(within(screen.getByRole('article')).getByRole('status').textContent).toBe('ユニット「u1-booking」の「コードを書く」の計画の文書（code-generation-plan）は、まだありません。書かれたら、「一覧を読み直す」で出ます。'))
  })

  it('says where the results are, for a stage that writes them outside the record, and what to do then', async () => {
    // AI-DLC writes what reverse-engineering finds into the space's code knowledge base: reading the list again would never show it.
    const { show, documents } = asking()
    const word = () => within(screen.getByRole('article')).queryByRole('status')?.textContent
    await nav()
    show('reverse-engineering')
    await waitFor(() =>
      expect(word()).toBe(
        `「今あるコードを読み解く」の結果の文書は、この作業の記録の外（aidlc/spaces/${DOCUMENTS.space}/codekb/）に書かれます。この画面には出ません。読むときは、プロジェクトのそのフォルダをエディタで開いてください。読み終えたら、「あなたを待っているもの」のカードで、承認するか、直しを頼んでください。`,
      ),
    )
    // Where the results are is a side note; what to do next is not said in its grey.
    const lines = [...screen.getByRole('article').querySelectorAll('.ab-doc-missing p')]
    expect(lines.map((line) => line.className)).toEqual(['ab-muted', '', ''])
    expect(lines.slice(1).map((line) => line.textContent)).toEqual(['読むときは、プロジェクトのそのフォルダをエディタで開いてください。', '読み終えたら、「あなたを待っているもの」のカードで、承認するか、直しを頼んでください。'])
    // The list read again leaves the word: the person may not have read it yet.
    const calls = documents.mock.calls.length
    fireEvent.click(screen.getByRole('button', { name: '一覧を読み直す' }))
    await waitFor(() => expect(documents.mock.calls.length).toBe(calls + 1))
    await waitFor(() => expect(screen.getByRole('button', { name: '一覧を読み直す' }).hasAttribute('aria-busy')).toBe(false))
    expect(word()).toContain('この作業の記録の外')
    // Until the person turns to a document.
    fireEvent.click(row('constraint-register.md'))
    await waitFor(() => expect(current()).toEqual(['constraint-register.md']))
    expect(word()).toBeUndefined()
  })

  it('opens a note that such a stage left in the record, and says that the results are elsewhere', async () => {
    // The record of reverse-engineering holds the notes of its scan, when it holds anything: not what the gate asks the person to read.
    const note: DocumentFile = { ...file(REQUIREMENTS), stage: 'reverse-engineering', name: 'developer-scan', path: REQUIREMENTS.replace('requirements-analysis/requirements.md', 'reverse-engineering/developer-scan.md') }
    const list = { ...DOCUMENTS, documents: [...DOCUMENTS.documents, note] }
    const documents = vi.fn(async () => list)
    const document = vi.fn(async (_project: string, path: string) => textOf(list.documents.find((one) => one.path === path) as DocumentFile))
    const review: Review = { work: WORK, gates: [], chats: null, send: undefined, onAnswered: vi.fn() }
    const board = { documents, document } as unknown as Board
    const drawn = render(<DocumentsView project={PROJECT} board={board} review={review} show={null} />)
    await nav()
    drawn.rerender(<DocumentsView project={PROJECT} board={board} review={review} show={{ stage: 'reverse-engineering', unit: '' }} />)
    await waitFor(() => expect(document.mock.calls.map(([, path]) => path).at(-1)).toBe(note.path))
    await waitFor(() => expect(screen.getByRole('article').querySelector('[data-outside]')?.textContent).toBe(`この段階の結果の文書は、この作業の記録の外（aidlc/spaces/${DOCUMENTS.space}/codekb/）に書かれます。この画面には出ません。`))
    // A document of another stage has no such word.
    fireEvent.click(row('requirements.md'))
    await waitFor(() => expect(document.mock.calls.map(([, path]) => path).at(-1)).toBe(REQUIREMENTS))
    await waitFor(() => expect(screen.getByRole('article').querySelector('[data-outside]')).toBeNull())
  })

  it('brings what the person asked for into view, the document or the word that there is none', async () => {
    const into = vi.fn()
    Element.prototype.scrollIntoView = into
    try {
      const { show, again, documents } = asking()
      await nav()
      expect(into).not.toHaveBeenCalled() // nothing was asked for yet
      show('requirements-analysis')
      await waitFor(() => expect(current()).toEqual(['requirements.md']))
      await waitFor(() => expect(into.mock.contexts).toEqual([screen.getByRole('article')]))
      show('user-stories')
      await within(screen.getByRole('article')).findByRole('status')
      await waitFor(() => expect(into).toHaveBeenCalledTimes(2))
      // The list read again by itself, the stage still without documents: the page does not move under the person.
      const calls = documents.mock.calls.length
      again(1)
      await waitFor(() => expect(documents.mock.calls.length).toBe(calls + 1))
      await within(screen.getByRole('article')).findByRole('status')
      expect(into).toHaveBeenCalledTimes(2)
      // Read again by the person, who looks for the stage's document: it is brought into view.
      fireEvent.click(screen.getByRole('button', { name: '一覧を読み直す' }))
      await waitFor(() => expect(into).toHaveBeenCalledTimes(3))
    } finally {
      delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView
    }
  })

  it('does not move the page for a list read by itself after one that could not be read', async () => {
    const into = vi.fn()
    Element.prototype.scrollIntoView = into
    try {
      const { show, again, documents } = asking()
      await nav()
      documents.mockRejectedValueOnce(refusal(500, 'unreadable'))
      show('user-stories')
      await screen.findByRole('alert')
      // Nothing was answered. The list read again by itself finds the stage still without documents: the page stays where it is.
      again(1)
      await within(await screen.findByRole('article')).findByRole('status')
      expect(into).not.toHaveBeenCalled()
    } finally {
      delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView
    }
  })

  it('does not look for the stage in a piece of work AI-DLC has turned to since', async () => {
    // The card was of the sample's work; by the time the list is read, AI-DLC is on another one, whose list the backend gives.
    const { show, documents } = asking([DOCUMENTS])
    await nav()
    documents.mockResolvedValueOnce({ ...OLDER_DOCUMENTS, records: OLDER_DOCUMENTS.records.map((record) => ({ ...record, active: record.intent === OLDER_DOCUMENTS.intent })) })
    show('user-stories')
    await waitFor(() => expect(documents).toHaveBeenCalledTimes(2))
    await screen.findByText(/この作業の文書は、まだありません。/) // the other work's list, which has no document
    expect(screen.queryByText(/ユーザーストーリー/)).toBeNull() // not said to be missing from a work it was never asked of
    // Back on the first work, the stage is not looked for any more.
    fireEvent.click(screen.getByRole('button', { name: '一覧を読み直す' }))
    fireEvent.change(screen.getByRole('combobox', { name: '文書を見る作業' }), { target: { value: `${DOCUMENTS.space}/${DOCUMENTS.intent}` } })
    await waitFor(() => expect(rowsOf('requirements.md')).toHaveLength(1))
    expect(within(screen.getByRole('article')).queryByRole('status')).toBeNull()
  })

  it('stops looking for the stage when the person turns to another piece of work', async () => {
    const old = { ...OLDER_DOCUMENTS.documents[0], kind: 'document' as const, name: 'functional-spec', path: OLDER_DOCUMENTS.documents[0].path.replace('functional-design-questions.md', 'functional-spec.md') }
    const { show } = asking([DOCUMENTS, { ...OLDER_DOCUMENTS, documents: [old] }])
    const word = () => within(screen.getByRole('article')).queryByRole('status')
    await nav()
    show('user-stories')
    await waitFor(() => expect(word()).not.toBeNull())
    const pick = (list: DocumentList) => fireEvent.change(screen.getByRole('combobox', { name: '文書を見る作業' }), { target: { value: `${list.space}/${list.intent}` } })
    pick(OLDER_DOCUMENTS)
    await waitFor(() => expect(rowsOf('requirements.md')).toHaveLength(0))
    expect(word()).toBeNull()
    // Back on the work in hand, the stage is not looked for any more.
    pick(DOCUMENTS)
    await waitFor(() => expect(rowsOf('requirements.md')).toHaveLength(1))
    expect(word()).toBeNull()
  })

  it('goes back to the work in hand when another piece of work is shown', async () => {
    const old = { ...OLDER_DOCUMENTS.documents[0], kind: 'document' as const, name: 'functional-spec', path: OLDER_DOCUMENTS.documents[0].path.replace('functional-design-questions.md', 'functional-spec.md') }
    const { show } = asking([DOCUMENTS, { ...OLDER_DOCUMENTS, documents: [old] }])
    await nav()
    fireEvent.change(screen.getByRole('combobox', { name: '文書を見る作業' }), { target: { value: `${OLDER_DOCUMENTS.space}/${OLDER_DOCUMENTS.intent}` } })
    await waitFor(() => expect(rowsOf('requirements.md')).toHaveLength(0))
    show('requirements-analysis')
    await waitFor(() => expect(current()).toEqual(['requirements.md']))
  })
})

describe('the documents when the work may have moved on', () => {
  it('are read again, and the open document with them', async () => {
    const { documents, document, again } = view()
    await reading(file(REQUIREMENTS))
    expect([documents.mock.calls.length, document.mock.calls.length]).toEqual([1, 1])
    again(1)
    await waitFor(() => expect(documents.mock.calls.length).toBe(2))
    await waitFor(() => expect(document.mock.calls.length).toBe(2))
    expect(row('requirements.md').getAttribute('aria-current')).toBe('true')
    again(1) // drawn again without a move: nothing is read
    expect(documents.mock.calls.length).toBe(2)
  })
})

describe('a question file asked for from elsewhere on the page', () => {
  const OTHER = FILES[1]
  const NEW: FileSummary = { ...FILES[0], path: FILES[0].path.replace('requirements-analysis-questions.md', 'new-questions.md'), unanswered: 0 }

  function questions(lists: FileSummary[][]) {
    let asked = 0
    const files = vi.fn(async (_project: string) => lists[Math.min(asked++, lists.length - 1)])
    const read = vi.fn(async (_project: string, path: string) => ({ ...FILE, path }))
    const board = { files, file: read } as unknown as Board
    const drawn = render(<QuestionsView project={PROJECT} board={board} open={null} />)
    const open = (path: string, again = 0) => drawn.rerender(<QuestionsView project={PROJECT} board={board} open={{ path }} again={again} />)
    return { files, read, open, ...drawn }
  }
  const current = () => [...screen.getByRole('navigation', { name: '質問ファイル' }).querySelectorAll('button')].filter((one) => one.getAttribute('aria-current') === 'true')
  const shownPath = (read: ReturnType<typeof questions>['read']) => read.mock.calls[read.mock.calls.length - 1][1]

  it('is opened, after the list is read again', async () => {
    const { files, read, open } = questions([FILES])
    await screen.findByRole('navigation', { name: '質問ファイル' })
    await waitFor(() => expect(shownPath(read)).toBe(FILES[0].path)) // the first with something to answer
    open(OTHER.path)
    await waitFor(() => expect(shownPath(read)).toBe(OTHER.path))
    expect(files).toHaveBeenCalledTimes(2)
    expect(current()).toHaveLength(1)
    // Asked for again after the person looked at another file: it is opened again.
    fireEvent.click(screen.getByRole('navigation', { name: '質問ファイル' }).querySelectorAll('button')[0])
    await waitFor(() => expect(shownPath(read)).toBe(FILES[0].path))
    open(OTHER.path)
    await waitFor(() => expect(shownPath(read)).toBe(OTHER.path))
  })

  it('is opened once it is listed, when AI-DLC writes it later', async () => {
    const { read, open } = questions([FILES, FILES, [...FILES, NEW]])
    await screen.findByRole('navigation', { name: '質問ファイル' })
    await waitFor(() => expect(shownPath(read)).toBe(FILES[0].path))
    open(NEW.path)
    await waitFor(() => expect(screen.getByRole('navigation', { name: '質問ファイル' }).querySelectorAll('button')).toHaveLength(2))
    expect(shownPath(read)).toBe(FILES[0].path) // not listed yet: what is open stays
    open(NEW.path, 1) // the work moved on, and the list is read again
    await waitFor(() => expect(shownPath(read)).toBe(NEW.path))
    expect(read.mock.calls.every(([, path]) => [FILES[0].path, NEW.path].includes(path))).toBe(true) // never a file that is not listed
  })
})

describe('what waits, on the page', () => {
  const SLOTS = '/api/chat/slots'
  const slot = (key: string) => ({ key, title: `chat ${key}`, project: PROJECT, running: false, needs_full_chat: false, last_activity_ts: 1 })

  function page(read: Approvals, files: FileSummary[] = FILES) {
    window.localStorage.setItem('aidlc-board:project', PROJECT)
    const get = vi.fn(async (path: string): Promise<unknown> => {
      if (path === SLOTS) return [slot('chat-1')]
      if (path.startsWith('/apps/aidlc-board/api/approvals?')) return { project: PROJECT, ...read }
      if (path.startsWith('/apps/aidlc-board/api/progress?')) return { project: PROJECT, records: PROGRESS }
      if (path.startsWith('/apps/aidlc-board/api/setup?')) return SETUP.chosen
      if (path.startsWith('/apps/aidlc-board/api/questions?')) return { project: PROJECT, files }
      if (path.startsWith('/apps/aidlc-board/api/questions/file?')) return { ...FILE, path: new URLSearchParams(path.split('?')[1]).get('path') }
      if (path.startsWith('/apps/aidlc-board/api/documents?')) return DOCUMENTS
      if (path.startsWith('/apps/aidlc-board/api/documents/file?')) return DOCUMENT
      throw refusal(404, 'not_found')
    })
    const post = vi.fn()
    setApi({ get, post })
    render(<App />)
    return { get, post }
  }
  const tab = (name: string) => screen.getByRole('tab', { name })
  const readFiles = (get: ReturnType<typeof page>['get']) => get.mock.calls.map(([path]) => path).filter((path) => path.startsWith('/apps/aidlc-board/api/questions/file?')).map((path) => new URLSearchParams(path.split('?')[1]).get('path'))

  it('marks the waiting stage\'s documents, and takes the approval under the document', async () => {
    const { post } = page(APPROVALS)
    await screen.findByRole('article', { name: '「要件の整理」の承認' })
    fireEvent.click(tab('文書'))
    await nav()
    expect(waits()).toEqual(['requirements.md'])
    fireEvent.click(row('requirements.md'))
    const found = await box()
    fireEvent.click(within(found).getByRole('button', { name: '承認する' }))
    await waitFor(() => expect(words(found).value).toBe(APPROVE))
    fireEvent.click(sendButton(found))
    await waitFor(() => expect(sends).toEqual([['chat-1', APPROVE]]))
    expect(post).not.toHaveBeenCalled() // the answer goes to the person's chat, never to the app's backend
    await waitFor(() => expect(tab('対話').getAttribute('aria-selected')).toBe('true')) // where the answer went
  })

  it('opens the waiting stage\'s document from its card, with the answers under it', async () => {
    page(APPROVALS)
    const found = await screen.findByRole('article', { name: '「要件の整理」の承認' })
    fireEvent.click(within(found).getByRole('button', { name: '文書を読む' }))
    expect(tab('文書').getAttribute('aria-selected')).toBe('true')
    await waitFor(() => expect(row('requirements.md').getAttribute('aria-current')).toBe('true'))
    expect(within(await box()).getAllByRole('button').map((button) => button.textContent)).toEqual(['承認する', '直しを頼む'])
  })

  it('opens the file of the answers when asked to see them', async () => {
    const other = FILES[1].path
    page({ ...WAITING.answers, approvals: [{ ...WAITING.answers.approvals[0], path: other } as Approvals['approvals'][number]] })
    const found = await screen.findByRole('article', { name: '「要件の整理」の質問に答え終えた' })
    fireEvent.click(tab('文書'))
    fireEvent.click(within(found).getByRole('button', { name: '答えを見直す' }))
    expect(tab('質問').getAttribute('aria-selected')).toBe('true')
    await waitFor(() => expect(within(screen.getByRole('navigation', { name: '質問ファイル' })).getByRole('button', { name: /functional-design/ }).getAttribute('aria-current')).toBe('true'))
  })

  it('shows the chat when a card leads there, and reads no file for it', async () => {
    const { get } = page(WAITING.chat)
    const found = await screen.findByRole('article', { name: 'チャットでの確認' })
    await waitFor(() => expect(readFiles(get)).toHaveLength(1))
    fireEvent.click(within(found).getByRole('button', { name: '対話を開く' }))
    expect(tab('対話').getAttribute('aria-selected')).toBe('true')
    expect(readFiles(get)).toHaveLength(1)
    expect(sends).toEqual([])
  })

  it('opens the questions without a file when the card names none', async () => {
    page(WAITING.batch)
    const found = await screen.findByRole('article', { name: 'AI-DLC からの問い' })
    fireEvent.click(tab('文書'))
    fireEvent.click(within(found).getByRole('button', { name: '質問を開く' }))
    expect(tab('質問').getAttribute('aria-selected')).toBe('true')
  })
})
