import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from '../src/App'
import { DocumentsView } from '../src/DocumentsView'
import { board, type Board } from '../src/api'
import type { DocumentFile, DocumentList, DocumentText } from '../src/types'
import { setApi } from './host'
import { phaseName, stageName } from '../src/words'
import { DOCUMENT, DOCUMENTS, FILE, FILES, OLDER_DOCUMENTS, SETUP } from './sample'

afterEach(() => {
  cleanup()
  setApi(null)
  window.localStorage.clear()
})

const PROJECT = '/work/demo'
const OLDER = { space: 'default', intent: '261105-older' }
const NEWER = { space: 'default', intent: '261201-sample' }
const REQUIREMENTS = DOCUMENT.path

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

type Listing = DocumentList | Error | Promise<DocumentList>

/** The text the backend would give for a listed file. */
const textOf = (file: DocumentFile, text = `# ${file.title || file.name}\n`): DocumentText => {
  const { bytes: _bytes, ...rest } = file
  return { ...rest, space: DOCUMENTS.space, intent: DOCUMENTS.intent, text }
}

/** The view on a backend that gives `lists`, one for each time it is asked (the last one from then on), and `read` for a document. */
function view(lists: Listing[], read: (path: string) => DocumentText | Error | Promise<DocumentText> = (path) => (path === REQUIREMENTS ? DOCUMENT : textOf(file(path)))) {
  let asked = 0
  const documents = vi.fn(async (_project: string, _work?: { space: string; intent: string }) => {
    const answer = lists[Math.min(asked++, lists.length - 1)]
    if (answer instanceof Error) throw answer
    return answer
  })
  const document = vi.fn(async (_project: string, path: string) => {
    const answer = read(path)
    if (answer instanceof Error) throw answer
    return answer
  })
  const drawn = render(<DocumentsView project={PROJECT} board={{ documents, document } as unknown as Board} />)
  return { documents, document, ...drawn }
}

const file = (path: string) => DOCUMENTS.documents.find((one) => one.path === path) as DocumentFile
const nav = () => screen.findByRole('navigation', { name: '文書の一覧' })
const rows = async () => within(await nav()).getAllByRole('button')
const row = (name: RegExp | string) => screen.getByRole('button', { name })
const status = () => screen.getByRole('status').textContent
const reader = () => screen.getByRole('article')
const drawn = () => reader().querySelector('[data-markdown]')?.textContent
const again = () => screen.getByRole('button', { name: '一覧を読み直す' })
const everything = () => screen.getByRole('checkbox', { name: '質問とメモも出す' }) as HTMLInputElement
const picker = () => screen.getByRole('combobox', { name: '文書を見る作業' }) as HTMLSelectElement

describe('the list of documents', () => {
  it('lists the documents of the work in hand under their phases and stages, by their titles', async () => {
    const { documents } = view([DOCUMENTS])
    expect(status()).toBe('読み込んでいます…')
    const list = await nav()
    expect(documents.mock.calls).toEqual([[PROJECT, undefined]])
    expect(status()).toBe('文書 8 件')
    // Headings and documents in the order the backend gave: phase, then unit and stage, then the files.
    expect([...list.children].map((child) => child.textContent)).toEqual([
      '構想',
      'やりたいことの聞き取り',
      'やりたいことintent-statement.md',
      'できるかどうかと制約',
      'constraint-registerconstraint-register.md',
      '要件と設計',
      '要件の整理',
      '要件requirements.md',
      'レビュー 1reviews/review-01.mdレビュー',
      '作る',
      'u1-booking / 機能の設計',
      '予約の機能functional-spec.md',
      'u1-booking / コードを書く',
      'コードのまとめcode-summary.md',
      'u2-admin / 機能の設計',
      '管理の機能functional-spec.md',
      'ビルドとテスト',
      'テストの結果test-results.md',
    ])
    expect(reader().textContent).toBe('一覧から文書を選ぶと、ここに出ます。')
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('keeps question files and diaries out of the list until they are asked for', async () => {
    view([DOCUMENTS])
    expect((await rows()).map((button) => button.textContent)).not.toContain('Memorymemory.mdメモ')
    expect(everything().checked).toBe(false)

    fireEvent.click(everything())
    expect(status()).toBe(`文書 ${DOCUMENTS.documents.length} 件`)
    const shown = (await rows()).map((button) => button.textContent)
    expect(shown).toContain('Memorymemory.mdメモ')
    expect(shown.filter((text) => text?.endsWith('質問'))).toHaveLength(1)
    expect((await rows()).length).toBe(DOCUMENTS.documents.length)

    fireEvent.click(everything())
    expect(status()).toBe('文書 8 件')
  })

  it('says so when the work has only question files and diaries', async () => {
    view([OLDER_DOCUMENTS])
    expect(await screen.findByText('この作業の文書は、まだありません。質問とメモは 1 件あります。')).toBeTruthy()
    expect(screen.queryByRole('navigation')).toBeNull()
    fireEvent.click(everything())
    expect((await rows()).map((button) => button.textContent)).toEqual(['Sample Stage — 質問functional-design-questions.md質問'])
    expect(within(await nav()).getByText('u1-first / 機能の設計')).toBeTruthy()
  })

  it('says so when the work has no file at all, when the project has no work, and when the list was cut', async () => {
    const none = view([{ ...DOCUMENTS, documents: [] }])
    expect(await screen.findByText('この作業の文書は、まだありません。')).toBeTruthy()
    none.unmount()

    const empty = view([{ ...DOCUMENTS, space: '', intent: '', records: [], documents: [] }])
    expect(await screen.findByText('AI-DLC の作業がまだありません。作業が始まると、その文書がここに並びます。')).toBeTruthy()
    expect(screen.queryByText(/この作業の文書は/)).toBeNull()
    expect(screen.queryByRole('combobox')).toBeNull()
    empty.unmount()

    view([{ ...DOCUMENTS, cut: true }])
    expect(await screen.findByText(`文書が多いので、はじめの ${DOCUMENTS.documents.length} 件だけを並べています。`)).toBeTruthy()
  })

  it('shows names the page has no words for as they are, and files without a stage under their own heading', async () => {
    const odd: DocumentFile[] = [
      { path: 'spaces/default/intents/w/rollout/canary-watch/plan.md', phase: 'rollout', unit: '', stage: 'canary-watch', folder: '', name: 'plan', kind: 'document', title: '', bytes: 1 },
      { path: 'spaces/default/intents/w/rollout/notes/meeting.md', phase: 'rollout', unit: '', stage: '', folder: 'notes', name: 'meeting', kind: 'document', title: '', bytes: 1 },
    ]
    view([{ ...DOCUMENTS, documents: odd }], (path) => textOf(odd.find((one) => one.path === path) as DocumentFile, ''))
    expect([...(await nav()).children].map((child) => child.textContent)).toEqual(['rollout', 'canary-watch', 'planplan.md', 'そのほか', 'meetingnotes/meeting.md'])

    fireEvent.click(row(/^meeting/))
    await waitFor(() => expect(reader().textContent).toContain('rollout › notes'))
    expect(reader().getAttribute('aria-label')).toBe('meeting') // no title: the file's name
    expect(reader().textContent).toContain('この文書は空です。')
    expect(reader().querySelector('[data-markdown]')).toBeNull()
  })
})

describe('the headings of the list', () => {
  it('puts a heading over each unit, also when the stage is the same', async () => {
    const two: DocumentFile[] = ['u1-booking', 'u2-admin'].map((unit) => ({
      path: `spaces/default/intents/w/construction/${unit}/functional-design/functional-spec.md`,
      phase: 'construction',
      unit,
      stage: 'functional-design',
      folder: '',
      name: 'functional-spec',
      kind: 'document',
      title: '',
      bytes: 1,
    }))
    view([{ ...DOCUMENTS, documents: two }])
    const stage = stageName('functional-design')
    expect([...(await nav()).children].map((child) => child.textContent)).toEqual([
      phaseName('construction'),
      `u1-booking / ${stage}`,
      'functional-specfunctional-spec.md',
      `u2-admin / ${stage}`,
      'functional-specfunctional-spec.md',
    ])
  })
})

describe('choosing a piece of work', () => {
  it('offers the pieces of work, and lists another one when it is picked', async () => {
    const { documents } = view([DOCUMENTS, OLDER_DOCUMENTS])
    await nav()
    expect(picker().value).toBe('default/261201-sample')
    expect([...picker().options].map((option) => option.textContent)).toEqual(['261201-sample（今の作業）', '261105-older'])

    fireEvent.click(row(/^要件/))
    await waitFor(() => expect(drawn()).toBe(DOCUMENT.text))
    fireEvent.change(picker(), { target: { value: 'default/261105-older' } })
    await waitFor(() => expect(picker().value).toBe('default/261105-older'))
    expect(documents.mock.calls).toEqual([[PROJECT, undefined], [PROJECT, OLDER]])
    expect(screen.queryByRole('navigation')).toBeNull() // its only file is a question file
    expect(screen.queryByText(DOCUMENT.text)).toBeNull() // the other work's document is no longer shown
  })

  it('offers no choice when there is one piece of work', async () => {
    view([{ ...DOCUMENTS, records: DOCUMENTS.records.slice(0, 1) }])
    await nav()
    expect(screen.queryByRole('combobox')).toBeNull()
  })

  it('shows the work asked for last when an earlier answer comes back late', async () => {
    const slow = later<DocumentList>()
    const { documents } = view([DOCUMENTS, slow.promise, { ...DOCUMENTS, documents: DOCUMENTS.documents.slice(0, 1) }])
    await nav()
    fireEvent.change(picker(), { target: { value: 'default/261105-older' } }) // answered late
    fireEvent.change(picker(), { target: { value: 'default/261201-sample' } })
    await waitFor(() => expect(status()).toBe('文書 1 件'))
    slow.send(OLDER_DOCUMENTS)
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(status()).toBe('文書 1 件')
    expect(picker().value).toBe('default/261201-sample')
    expect(documents.mock.calls.map(([, work]) => work)).toEqual([undefined, OLDER, NEWER])
  })
})

describe('reading the list', () => {
  it('says so for a project without AI-DLC\'s records, and for a list that could not be read', async () => {
    const none = view([refusal(404, 'not_found')])
    expect((await screen.findByRole('alert')).textContent).toBe('このプロジェクトには AI-DLC の記録（aidlc フォルダ）がまだありません。')
    expect(status()).toBe('')
    expect(screen.queryByRole('navigation')).toBeNull()
    none.unmount()

    view([refusal(500, 'server_error'), DOCUMENTS])
    expect((await screen.findByRole('alert')).textContent).toBe('バックエンドで問題が起きました。もう一度試してください。')
    fireEvent.click(again())
    await nav()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('reads the list and the open document again when asked, for the work that is shown', async () => {
    let text = '# 古い中身\n'
    const added: DocumentFile = { ...file(REQUIREMENTS), path: REQUIREMENTS.replace('requirements.md', 'added.md'), name: 'added', title: '足した文書' }
    const { documents, document } = view([DOCUMENTS, OLDER_DOCUMENTS, { ...OLDER_DOCUMENTS, documents: [added] }], (path) => textOf(added, path === added.path ? text : ''))
    await nav()
    fireEvent.change(picker(), { target: { value: 'default/261105-older' } })
    await waitFor(() => expect(picker().value).toBe('default/261105-older'))

    fireEvent.click(again())
    fireEvent.click(await screen.findByRole('button', { name: /^足した文書/ }))
    await waitFor(() => expect(drawn()).toBe('# 古い中身\n'))
    expect(documents.mock.calls.map(([, work]) => work)).toEqual([undefined, OLDER, OLDER])

    text = '# 新しい中身\n'
    fireEvent.click(again())
    await waitFor(() => expect(drawn()).toBe('# 新しい中身\n'))
    expect(row(/^足した文書/).getAttribute('aria-current')).toBe('true') // still the open one
    expect(document.mock.calls.map(([, path]) => path)).toEqual([added.path, added.path])
  })

  it('goes back to the work in hand when the one shown is gone', async () => {
    const { documents } = view([DOCUMENTS, OLDER_DOCUMENTS, refusal(404, 'not_found'), DOCUMENTS])
    await nav()
    fireEvent.change(picker(), { target: { value: 'default/261105-older' } })
    await waitFor(() => expect(picker().value).toBe('default/261105-older'))
    fireEvent.click(again())
    await waitFor(() => expect(picker().value).toBe('default/261201-sample'))
    expect(documents.mock.calls.map(([, work]) => work)).toEqual([undefined, OLDER, OLDER, undefined])
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('shows the failure, and no old list, when the work shown could not be read', async () => {
    const { documents } = view([DOCUMENTS, OLDER_DOCUMENTS, refusal(500, 'server_error'), DOCUMENTS])
    await nav()
    fireEvent.change(picker(), { target: { value: 'default/261105-older' } })
    await waitFor(() => expect(picker().value).toBe('default/261105-older'))
    fireEvent.click(again())
    expect((await screen.findByRole('alert')).textContent).toBe('バックエンドで問題が起きました。もう一度試してください。')
    expect(documents.mock.calls.map(([, work]) => work)).toEqual([undefined, OLDER, OLDER]) // not asked for another piece of work
    expect(screen.queryByRole('navigation')).toBeNull()
    expect(screen.queryByRole('combobox')).toBeNull()
    expect(status()).toBe('')
  })

  it('closes a document that is no longer in the list', async () => {
    view([DOCUMENTS, { ...DOCUMENTS, documents: DOCUMENTS.documents.filter((one) => one.path !== REQUIREMENTS) }])
    await nav()
    fireEvent.click(row(/^要件/))
    await waitFor(() => expect(drawn()).toBe(DOCUMENT.text))
    fireEvent.click(again())
    await waitFor(() => expect(status()).toBe('文書 7 件'))
    expect(reader().textContent).toBe('一覧から文書を選ぶと、ここに出ます。')
  })

  it('stays busy for the newer reading when an older one comes back, and shows only the newer project', async () => {
    const first = later<DocumentList>()
    const second = later<DocumentList>()
    const failing = later<DocumentList>()
    const answers: Record<string, Promise<DocumentList>> = { '/work/first': first.promise, '/work/failing': failing.promise, '/work/second': second.promise }
    const backend = { documents: vi.fn((project: string) => answers[project]), document: vi.fn() } as unknown as Board
    const { rerender } = render(<DocumentsView project="/work/first" board={backend} />)
    rerender(<DocumentsView project="/work/failing" board={backend} />)
    rerender(<DocumentsView project="/work/second" board={backend} />)
    await waitFor(() => expect(again().getAttribute('aria-busy')).toBe('true'))

    first.send(DOCUMENTS)
    failing.send(Promise.reject(refusal(500, 'server_error')))
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(again().getAttribute('aria-busy')).toBe('true') // the reading for the project shown is still on its way
    expect(status()).toBe('読み込んでいます…')
    expect(screen.queryByRole('navigation')).toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()

    second.send(OLDER_DOCUMENTS)
    await waitFor(() => expect(again().getAttribute('aria-busy')).toBeNull())
    expect(status()).toBe('文書 0 件')
  })

  it('shows nothing of the last project while the next one is read', async () => {
    const slow = later<DocumentList>()
    const answers: Record<string, Promise<DocumentList>> = { '/work/first': Promise.resolve(DOCUMENTS), '/work/second': slow.promise }
    const backend = { documents: vi.fn((project: string) => answers[project]), document: vi.fn(async () => DOCUMENT) } as unknown as Board
    const { rerender } = render(<DocumentsView project="/work/first" board={backend} />)
    await nav()
    fireEvent.click(row(/^要件/))
    await waitFor(() => expect(drawn()).toBe(DOCUMENT.text))

    rerender(<DocumentsView project="/work/second" board={backend} />)
    expect(screen.queryByRole('navigation')).toBeNull()
    expect(screen.queryByText(DOCUMENT.text)).toBeNull()
    expect(status()).toBe('読み込んでいます…')
    slow.send(DOCUMENTS)
    await nav()
    expect(reader().textContent).toBe('一覧から文書を選ぶと、ここに出ます。') // the last project's open document is not open here
    expect(backend.document).toHaveBeenCalledTimes(1)
  })
})

describe('reading a document', () => {
  it('draws the chosen document, and says where it sits', async () => {
    const { document } = view([DOCUMENTS])
    await nav()
    fireEvent.click(row(/^要件/))
    expect(reader().textContent).toBe('読み込んでいます…')
    await waitFor(() => expect(drawn()).toBe(DOCUMENT.text))
    expect(document.mock.calls).toEqual([[PROJECT, REQUIREMENTS]])
    expect(reader().getAttribute('aria-label')).toBe('要件')
    expect(reader().querySelector('.ab-doc-head')?.textContent).toBe(`要件と設計 › 要件の整理aidlc/${REQUIREMENTS}`)
    expect(row(/^要件/).getAttribute('aria-current')).toBe('true')
    expect((await rows()).filter((button) => button.getAttribute('aria-current') === 'true')).toHaveLength(1)
  })

  it('hands the text to the dashboard\'s Markdown part and never puts it on the page as HTML', async () => {
    const { container } = view([DOCUMENTS])
    await nav()
    fireEvent.click(row(/^要件/))
    await waitFor(() => expect(drawn()).toBe(DOCUMENT.text))
    expect(DOCUMENT.text).toContain('<script>alert(1)</script>') // the sample document carries a tag
    expect(container.querySelector('script')).toBeNull()
    expect(container.querySelectorAll('[data-markdown]')).toHaveLength(1)
    // A record's code is not offered to be run on this machine from the page.
    expect(container.querySelector('[data-markdown]')?.getAttribute('data-code')).toBe('copy-only')
  })

  it('says where a unit\'s document and a review sit', async () => {
    view([DOCUMENTS])
    await nav()
    fireEvent.click(row(/^予約の機能/))
    await waitFor(() => expect(reader().querySelector('.ab-doc-head')?.textContent).toContain('作る › u1-booking › 機能の設計'))
    fireEvent.click(row(/^レビュー 1/))
    await waitFor(() => expect(reader().querySelector('.ab-doc-head')?.textContent).toContain('要件と設計 › 要件の整理 › reviews'))
  })

  it('says so when the document is gone or cannot be shown, and shows the next one picked', async () => {
    view([DOCUMENTS], (path) => {
      if (path === REQUIREMENTS) return refusal(404, 'not_found')
      if (path.endsWith('intent-statement.md')) return refusal(400, 'bad_request')
      return textOf(file(path))
    })
    await nav()
    fireEvent.click(row(/^要件/))
    expect((await screen.findByRole('alert')).textContent).toBe('この文書は見つかりませんでした。一覧を読み直してください。')
    expect(reader().querySelector('[data-markdown]')).toBeNull()

    fireEvent.click(row(/^やりたいこと/))
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('できませんでした（bad_request）'))

    fireEvent.click(row(/^テストの結果/))
    await waitFor(() => expect(drawn()).toBe('# テストの結果\n'))
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('shows the document picked last when an earlier one comes back late', async () => {
    const slow = later<DocumentText>()
    const failing = later<DocumentText>()
    view([DOCUMENTS], (path) => (path === REQUIREMENTS ? slow.promise : path.endsWith('intent-statement.md') ? failing.promise : textOf(file(path))))
    await nav()
    fireEvent.click(row(/^要件/))
    fireEvent.click(row(/^やりたいこと/))
    fireEvent.click(row(/^テストの結果/))
    await waitFor(() => expect(drawn()).toBe('# テストの結果\n'))

    slow.send(DOCUMENT)
    failing.send(Promise.reject(refusal(500, 'server_error')))
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(drawn()).toBe('# テストの結果\n')
    expect(reader().getAttribute('aria-label')).toBe('テストの結果')
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('asks the backend for one piece of work\'s documents and for one document', async () => {
    const get = vi.fn(async (_path: string): Promise<unknown> => DOCUMENTS)
    const client = board({ get, post: vi.fn() } as never)
    await client.documents('/work/de mo')
    await client.documents('/work/demo', { space: 'team-b', intent: '261210-a&b' })
    await client.document('/work/demo', 'spaces/default/intents/w/ideation/a b/c&d.md')
    expect(get.mock.calls.map(([path]) => path)).toEqual([
      '/apps/aidlc-board/api/documents?project=%2Fwork%2Fde+mo',
      '/apps/aidlc-board/api/documents?project=%2Fwork%2Fdemo&space=team-b&intent=261210-a%26b',
      '/apps/aidlc-board/api/documents/file?project=%2Fwork%2Fdemo&path=spaces%2Fdefault%2Fintents%2Fw%2Fideation%2Fa+b%2Fc%26d.md',
    ])
  })
})

describe('the page', () => {
  const LIST = `/apps/aidlc-board/api/documents?project=${encodeURIComponent(PROJECT)}`

  function page() {
    window.localStorage.setItem('aidlc-board:project', PROJECT)
    const get = vi.fn(async (path: string): Promise<unknown> => {
      if (path.startsWith('/apps/aidlc-board/api/documents?')) return DOCUMENTS
      if (path.startsWith('/apps/aidlc-board/api/documents/file?')) return DOCUMENT
      if (path.startsWith('/apps/aidlc-board/api/setup?')) return SETUP.chosen
      if (path.startsWith('/apps/aidlc-board/api/questions?')) return { project: PROJECT, files: FILES }
      if (path.startsWith('/apps/aidlc-board/api/questions/file?')) return FILE
      throw refusal(404, 'not_found')
    })
    setApi({ get, post: vi.fn() })
    render(<App />)
    return get
  }
  const tab = (name: string) => screen.getByRole('tab', { name })
  const asked = (get: ReturnType<typeof page>, start: string) => get.mock.calls.filter(([path]) => path.startsWith(start)).length

  it('shows the questions first, and reads the documents when their tab is opened', async () => {
    const get = page()
    await screen.findByRole('navigation', { name: '質問ファイル' })
    expect([tab('質問').getAttribute('aria-selected'), tab('文書').getAttribute('aria-selected')]).toEqual(['true', 'false'])
    expect(screen.getByRole('tabpanel').getAttribute('aria-labelledby')).toBe(tab('質問').id)
    expect(asked(get, '/apps/aidlc-board/api/documents')).toBe(0)

    fireEvent.click(tab('文書'))
    await nav()
    expect([tab('質問').getAttribute('aria-selected'), tab('文書').getAttribute('aria-selected')]).toEqual(['false', 'true'])
    expect(screen.getByRole('tabpanel').getAttribute('aria-labelledby')).toBe(tab('文書').id)
    expect(screen.queryByRole('navigation', { name: '質問ファイル' })).toBeNull() // hidden, not shown beside the documents
    expect(get.mock.calls.filter(([path]) => path === LIST)).toHaveLength(1)
  })

  it('keeps a half-written answer and an open document while the other tab is shown', async () => {
    const get = page()
    const title = '見本の設定ファイルはこの形でよいですか？'
    await screen.findByRole('heading', { name: title })
    // An answer picked and not yet saved, in the questions' own part of the page.
    const choice = () => within(screen.getByRole('heading', { name: title }).closest('section') as HTMLElement).getByRole('radio', { name: /変えたい/ }) as HTMLInputElement
    expect(screen.getByRole('tabpanel').contains(choice())).toBe(true)
    fireEvent.click(choice())
    expect(choice().checked).toBe(true)

    fireEvent.click(tab('文書'))
    fireEvent.click(await screen.findByRole('button', { name: /^要件/ }))
    await waitFor(() => expect(drawn()).toBe(DOCUMENT.text))

    fireEvent.click(tab('質問'))
    expect(choice().checked).toBe(true)
    expect(asked(get, '/apps/aidlc-board/api/questions/file?')).toBe(1) // not read again
    fireEvent.click(tab('文書'))
    expect(drawn()).toBe(DOCUMENT.text)
    expect(asked(get, '/apps/aidlc-board/api/documents?')).toBe(1) // not read again
    expect(asked(get, '/apps/aidlc-board/api/documents/file?')).toBe(1)
  })

  it('starts the documents afresh on another project', async () => {
    const get = page()
    fireEvent.click(tab('文書'))
    await nav()
    fireEvent.click(everything())
    expect(everything().checked).toBe(true)

    fireEvent.click(screen.getByRole('button', { name: 'プロジェクトを選ぶ' }))
    fireEvent.click(screen.getByRole('button', { name: 'pick /work/picked' }))
    await waitFor(() => expect(get.mock.calls.map(([path]) => path)).toContain(`/apps/aidlc-board/api/documents?project=${encodeURIComponent('/work/picked')}`))
    await nav()
    expect(tab('文書').getAttribute('aria-selected')).toBe('true') // still on the documents
    expect(everything().checked).toBe(false)
  })

  it('moves between the tabs with the arrow keys', async () => {
    page()
    await screen.findByRole('navigation', { name: '質問ファイル' })
    expect([tab('質問').tabIndex, tab('文書').tabIndex]).toEqual([0, -1])
    tab('質問').focus()
    fireEvent.keyDown(tab('質問'), { key: 'ArrowRight' })
    expect(tab('文書').getAttribute('aria-selected')).toBe('true')
    expect(document.activeElement).toBe(tab('文書'))
    expect([tab('質問').tabIndex, tab('文書').tabIndex]).toEqual([-1, 0])
    await nav()
    fireEvent.keyDown(tab('文書'), { key: 'ArrowRight' })
    expect(tab('対話').getAttribute('aria-selected')).toBe('true')
    fireEvent.keyDown(tab('対話'), { key: 'ArrowRight' }) // round to the first
    expect(tab('質問').getAttribute('aria-selected')).toBe('true')
    fireEvent.keyDown(tab('質問'), { key: 'ArrowLeft' }) // and back round to the last
    expect(tab('対話').getAttribute('aria-selected')).toBe('true')
    expect(document.activeElement).toBe(tab('対話'))
    fireEvent.keyDown(tab('対話'), { key: 'ArrowLeft' })
    expect(tab('文書').getAttribute('aria-selected')).toBe('true')
    fireEvent.keyDown(tab('文書'), { key: 'a' })
    expect(tab('文書').getAttribute('aria-selected')).toBe('true')
    expect([tab('質問').tabIndex, tab('文書').tabIndex, tab('対話').tabIndex]).toEqual([-1, 0, -1])
  })
})
