import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApprovalsView } from '../src/ApprovalsView'
import type { Board } from '../src/api'
import { ANSWERS_WRITTEN, ANSWER_WAY, approvalId, approvalTitle, byLetter, replies, told } from '../src/approvals'
import type { Chat, Send } from '../src/chats'
import type { AnswersApproval, Approvals, AskedApproval, ChatApproval } from '../src/types'
import { APPROVALS, APPROVALS_WITH_PLAN, FILE, WAITING } from './sample'

afterEach(() => {
  cleanup()
  window.localStorage.clear()
})

const PROJECT = '/work/demo'
const WAY = WAITING.way.approvals[0] as AskedApproval
const ONE = WAITING.one.approvals[0] as AskedApproval
const BATCH = WAITING.batch.approvals[0] as AskedApproval
const SUMMARY = WAITING.summary.approvals[0] as AskedApproval
const ANSWERS = WAITING.answers.approvals[0] as AnswersApproval
const OPEN = WAITING.open.approvals[0] as AnswersApproval
const CHAT = WAITING.chat.approvals[0] as ChatApproval
const BY_FILE = "質問への答え方: I'll edit the file（質問ファイルに直接書いて答えます）。"
const LOOKS = '「要件の整理（requirements-analysis）」の答えのまとめ: Looks correct（この内容で作ってください）。'
const CHANGES = '「要件の整理（requirements-analysis）」の答えのまとめ: Request changes（直してほしいところ）:'

const chat = (key: string, more: Partial<Chat> = {}): Chat => ({ key, title: `chat ${key}`, running: false, elsewhere: false, ...more })

function refusal(status: number, error: string) {
  return Object.assign(new Error(`API ${status}`), { name: 'AppApiError', status, body: JSON.stringify({ error, message: error }) })
}

function view(read: Approvals | Error, { withSend = true }: { withSend?: boolean } = {}) {
  const approvals = vi.fn(async (_project: string) => {
    if (read instanceof Error) throw read
    return read
  })
  const fake = { list: vi.fn(async (_project: string) => [chat('a')]), begun: vi.fn((_project: string) => null), answered: vi.fn(), resume: vi.fn() }
  const send = vi.fn(async (_key: string, _message: string): ReturnType<Send> => ({ status: 'dispatched' }) as never)
  const on = { documents: vi.fn(), questions: vi.fn(), chat: vi.fn(), answered: vi.fn(), found: vi.fn() }
  const backend = { approvals } as unknown as Board
  const draw = (again: number) => (
    <ApprovalsView
      project={PROJECT}
      board={backend}
      chats={fake}
      send={withSend ? send : undefined}
      again={again}
      onDocuments={on.documents}
      onQuestions={on.questions}
      onChat={on.chat}
      onAnswered={on.answered}
      onFound={on.found}
    />
  )
  let turn = 0
  const drawn = render(draw(turn))
  /** The page says the work may have moved on: what waits is read again. */
  const again = () => drawn.rerender(draw(++turn))
  return { approvals, send, list: fake.list, on, again, ...drawn }
}

const card = (name: string) => screen.findByRole('article', { name })
const buttons = (within_: HTMLElement) => within(within_).getAllByRole('button').map((button) => button.textContent)
/** The buttons made to stand out. */
const standing = (within_: HTMLElement) => [...within_.querySelectorAll('button[data-primary]')].map((button) => button.textContent)
const press = (within_: HTMLElement, name: string) => fireEvent.click(within(within_).getByRole('button', { name }))
const words = (within_: HTMLElement) => within(within_).getByRole('textbox') as HTMLTextAreaElement
const sendButton = (within_: HTMLElement) => within(within_).getByRole('button', { name: 'チャットへ送る' }) as HTMLButtonElement
/** Press the answer and wait for the message that is written for it. */
async function answering(within_: HTMLElement, name: string) {
  press(within_, name)
  await waitFor(() => expect(words(within_)).toBeTruthy())
  return words(within_).value
}

describe('the words that answer what AI-DLC asked in the chat', () => {
  it('offer AI-DLC\'s three ways to answer in the page\'s words, the page\'s own way first', () => {
    expect(replies(WAY)).toEqual([
      { label: 'この画面で答える', words: BY_FILE, wordsNeeded: false },
      { label: 'チャットで 1 問ずつ答える', words: '質問への答え方: Guide me（チャットで 1 問ずつ聞いてください）。', wordsNeeded: false },
      { label: 'チャットで話して決める', words: '質問への答え方: Chat（チャットで話しながら決めます）。', wordsNeeded: false },
    ])
  })

  it('offer only the ways AI-DLC offered, and one it names that the page has no words for as it is', () => {
    const offered = replies({ ...WAY, choices: ['Chat', 'i’ll edit the FILE', 'A new way'] })
    expect(offered.map((one) => one.label)).toEqual(['この画面で答える', 'チャットで話して決める', 'A new way'])
    expect(offered[2].words).toBe('質問への答え方: A new way')
    expect(replies({ ...WAY, choices: [] })).toEqual([])
  })

  it('confirm the answers, or ask for a change to them, by AI-DLC\'s own two labels', () => {
    expect(replies(SUMMARY)).toEqual([
      { label: 'この答えで作る', words: LOOKS, wordsNeeded: false },
      { label: '答えを直してもらう', words: `${CHANGES}\n\n`, wordsNeeded: true },
    ])
    expect(replies({ ...SUMMARY, unit: 'u1-booking' })[0].words).toBe('「要件の整理（requirements-analysis）」（ユニット u1-booking）の答えのまとめ: Looks correct（この内容で作ってください）。')
    expect(replies({ ...SUMMARY, choices: ['Looks correct', 'Something else'] })[1]).toEqual({ label: 'Something else', words: '「要件の整理（requirements-analysis）」の答えのまとめ: Something else', wordsNeeded: false })
  })

  it('answer a question with each choice AI-DLC wrote, naming the question, or in the person\'s own words', () => {
    const named = '「Q4: 通知の送り先（Q1 と Q2 の食い違い）」への答え'
    expect(replies(ONE)).toEqual([
      { label: 'メールで送る', words: `${named}: メールで送る`, wordsNeeded: false },
      { label: 'チャットで送る', words: `${named}: チャットで送る`, wordsNeeded: false },
      { label: 'Not yet defined', words: `${named}: Not yet defined`, wordsNeeded: false },
      { label: '自分の言葉で答える', words: `${named}:\n\n`, wordsNeeded: true, hint: '答えを、文に書き足してください。' },
    ])
  })

  it('name a long question by the start of its first line, and one without words by its stage', () => {
    const long = `${'問'.repeat(80)}\n二行め`
    expect(replies({ ...ONE, question: long, choices: ['はい'] })[0].words).toBe(`「${'問'.repeat(60)}…」への答え: はい`)
    expect(replies({ ...ONE, question: ' ', choices: ['はい'] })[0].words).toBe('「要件の整理（requirements-analysis）」の問いへの答え: はい')
  })

  it('point to the answers in the question file when AI-DLC logged only the letters of the choices', () => {
    expect(byLetter(BATCH.choices)).toBe(true)
    expect(replies(BATCH, 'guide').map((one) => one.label)).toEqual(['「質問」に書いた答えを使ってもらう', '自分の言葉で答える'])
    expect(replies(BATCH, 'guide')[0].words).toBe(`${ANSWER_WAY}${ANSWERS_WRITTEN}`)
    expect(replies(BATCH, 'file')[0].words).toBe(ANSWERS_WRITTEN)
    for (const choices of [['A', 'B'], ['1', '2', '3'], [' x ']]) expect(byLetter(choices)).toBe(true)
    for (const choices of [[], ['A', 'はい'], ['AB'], ['Yes', 'No']]) expect(byLetter(choices)).toBe(false)
  })

  it('tell AI-DLC the answers are written, naming the way first unless AI-DLC is known to use it', () => {
    expect(told('file')).toBe('質問ファイルに答えを書きました。ファイルの答えを読んで、続けてください（done）。')
    for (const way of ['guide', 'chat', null] as const) {
      expect(told(way)).toBe("質問には、質問ファイルに直接書いて答えます（I'll edit the file）。質問ファイルに答えを書きました。ファイルの答えを読んで、続けてください（done）。")
    }
    expect(replies(ANSWERS, 'file')).toEqual([{ label: '答え終えたと伝える', words: told('file'), wordsNeeded: false }])
    expect(replies(ANSWERS)[0].words).toBe(told(null))
  })

  it('have nothing to send for a question only the chat shows', () => {
    expect(replies(CHAT)).toEqual([])
  })

  it('are told apart by what they answer, and a question asked later is another question', () => {
    const all = [WAY, ONE, SUMMARY, ANSWERS, CHAT, { ...ONE, unit: 'u1' }, { ...ANSWERS, unit: 'u1' }, { ...CHAT, type: 'scope-confirm' }]
    const ids = all.map(approvalId)
    expect(new Set(ids).size).toBe(ids.length)
    expect(approvalId({ ...ONE, asked: '2026-12-02T04:00:00Z' })).not.toBe(approvalId(ONE))
    expect(approvalId({ ...ONE, question: 'the same asking, read again' })).toBe(approvalId(ONE))
    expect([WAY, SUMMARY, ONE, ANSWERS, CHAT].map(approvalTitle)).toEqual(['質問への答え方', '「要件の整理」の答えの確認', 'AI-DLC からの問い', '「要件の整理」の質問に答え終えた', 'チャットでの確認'])
  })
})

describe('a question AI-DLC asked in the chat', () => {
  it('asks how to answer with the page\'s own way first, and sends the choice as the person\'s message', async () => {
    const { send, on } = view(WAITING.way)
    const found = await card('質問への答え方')
    expect(found.querySelector('[data-variant="warn"]')?.textContent).toBe('返事待ち')
    expect(within(found).getByRole('heading').textContent).toBe('AI-DLC が、質問への答え方を聞いています。')
    expect(buttons(found)).toEqual(['この画面で答える', 'チャットで 1 問ずつ答える', 'チャットで話して決める'])
    expect(found.textContent).not.toContain('How would you like') // the page says it in its own words
    expect(await answering(found, 'この画面で答える')).toBe(BY_FILE)
    fireEvent.click(sendButton(found))
    await waitFor(() => expect(send.mock.calls).toEqual([['a', BY_FILE]]))
    // The next thing is not in the chat: the questions come to this page.
    expect((await within(found).findByRole('status')).textContent).toBe('答え方を送りました。AI-DLC が質問を書き終えたら、「質問」で答えます。')
    expect(on.answered.mock.calls).toEqual([['a', 'sent']])
    expect(standing(found)).toEqual(['この画面で答える'])
  })

  it('shows a question as AI-DLC wrote it, with its choices as buttons', async () => {
    const { send } = view(WAITING.one)
    const found = await card('AI-DLC からの問い')
    expect(within(found).getByRole('heading').textContent).toBe('AI-DLC が、チャットで聞いています。')
    expect(found.querySelector('.ab-answer')?.textContent).toBe(ONE.question)
    expect(buttons(found)).toEqual(['メールで送る', 'チャットで送る', 'Not yet defined', '自分の言葉で答える'])
    expect(found.textContent).toContain(`聞かれた時刻: ${new Date(ONE.asked).toLocaleString('ja-JP')}`)
    await answering(found, 'チャットで送る')
    fireEvent.click(sendButton(found))
    await waitFor(() => expect(send.mock.calls).toEqual([['a', '「Q4: 通知の送り先（Q1 と Q2 の食い違い）」への答え: チャットで送る']]))
    expect((await within(found).findByRole('status')).textContent).toBe('答えを送りました。AI-DLC が読むと、この問いは消えます。続きは「対話」に出ます。')
  })

  it('sends an answer in the person\'s own words only once they have written it', async () => {
    const { send } = view(WAITING.one)
    const found = await card('AI-DLC からの問い')
    const written = await answering(found, '自分の言葉で答える')
    expect(sendButton(found).disabled).toBe(true)
    expect(found.textContent).toContain('答えを、文に書き足してください。')
    fireEvent.change(words(found), { target: { value: `${written}どちらにも送る` } })
    expect(sendButton(found).disabled).toBe(false)
    fireEvent.click(sendButton(found))
    await waitFor(() => expect(send).toHaveBeenCalledTimes(1))
    expect(send.mock.calls[0][1]).toBe('「Q4: 通知の送り先（Q1 と Q2 の食い違い）」への答え:\n\nどちらにも送る')
  })

  it('draws AI-DLC\'s words as text, whatever they hold', async () => {
    const question = '<img src=x onerror="alert(1)"> **太字** [link](javascript:alert(1))'
    view({ ...WAITING.one, approvals: [{ ...ONE, question, choices: ['<b>はい</b>'] }] })
    const found = await card('AI-DLC からの問い')
    expect(found.querySelector('.ab-answer')?.textContent).toBe(question)
    expect(found.querySelector('img, a, strong, b')).toBeNull()
    expect(buttons(found)).toEqual(['<b>はい</b>', '自分の言葉で答える'])
  })

  it('points to the questions when AI-DLC logged only letters, and has AI-DLC read the answers written there', async () => {
    const { send, on } = view(WAITING.batch)
    const found = await card('AI-DLC からの問い')
    // What to do first is said first, and is the button that stands out: the answers are written before AI-DLC is told to read them.
    expect(within(found).getByRole('heading').textContent).toBe('「要件の整理」の質問に、「質問」で答えてください。答え終えたら、ここから伝えます。')
    expect(found.querySelector('.ab-answer')?.textContent).toBe('Q1-Q3: 通知, 上限, 設定')
    expect(buttons(found)).toEqual(['質問を開く', '「質問」に書いた答えを使ってもらう', '自分の言葉で答える']) // no button for a bare letter
    expect(standing(found)).toEqual(['質問を開く'])
    press(found, '質問を開く')
    expect(on.questions.mock.calls).toEqual([[undefined]])
    await answering(found, '「質問」に書いた答えを使ってもらう')
    fireEvent.click(sendButton(found))
    // The work answers in the chat so far: the message says first that the answers are in the file from now on.
    await waitFor(() => expect(send.mock.calls).toEqual([['a', `${ANSWER_WAY}${ANSWERS_WRITTEN}`]]))
  })

  it('asks whether the answers look correct, with a way to see them and the chat\'s summary', async () => {
    const { send, on } = view(WAITING.summary)
    const found = await card('「要件の整理」の答えの確認')
    expect(within(found).getByRole('heading').textContent).toBe('「要件の整理」の答えを、AI-DLC がまとめました。この内容で文書を作ってよいですか。')
    // What is confirmed is on the card: the summary AI-DLC wrote, drawn by the dashboard's Markdown part.
    const summary = within(found).getByRole('group', { name: '答えのまとめ' })
    expect(summary.querySelector('[data-markdown]')?.textContent).toBe(SUMMARY.summary)
    expect(summary.querySelector('[data-markdown]')?.getAttribute('data-code')).toBe('copy-only')
    expect(SUMMARY.summary).toContain('- 通知: 急ぎだけすぐ送る（Q1）')
    expect(found.textContent).toContain('ここで答えれば、「質問」の確認の欄は書かなくてかまいません。')
    expect(buttons(found)).toEqual(['答えを見る', 'この答えで作る', '答えを直してもらう']) // nothing sends the person to the chat
    expect(standing(found)).toEqual(['この答えで作る'])
    press(found, '答えを見る')
    expect(on.questions.mock.calls).toEqual([[FILE.path]])
    expect(on.chat).not.toHaveBeenCalled()
    expect(await answering(found, 'この答えで作る')).toBe(LOOKS)
    fireEvent.click(sendButton(found))
    await waitFor(() => expect(send.mock.calls).toEqual([['a', LOOKS]]))
  })

  /** The page measures how tall the summary is drawn: here it is given a height. */
  const drawn = (height: number) => vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(height)
  const state = (summary: HTMLElement) => [summary.hasAttribute('data-cut'), summary.style.maxHeight]

  it('cuts a long summary short, with a button that shows all of it', async () => {
    const height = drawn(900)
    try {
      view(WAITING.summary)
      const found = await card(approvalTitle(SUMMARY))
      const summary = within(found).getByRole('group', { name: '答えのまとめ' })
      expect(state(summary)).toEqual([true, '320px'])
      const more = within(found).getByRole('button', { name: 'まとめをすべて読む' })
      expect(more.getAttribute('aria-expanded')).toBe('false')
      fireEvent.click(more)
      expect(state(summary)).toEqual([false, ''])
      const less = within(found).getByRole('button', { name: 'まとめをたたむ' })
      expect(less.getAttribute('aria-expanded')).toBe('true')
      fireEvent.click(less)
      expect(state(summary)).toEqual([true, '320px'])
      // The browser moves the cut box to show what the keyboard, or a search in the page, reaches in the hidden part: all of it is shown then.
      fireEvent.scroll(summary)
      expect(state(summary)).toEqual([false, ''])
      expect(within(found).getByRole('button', { name: 'まとめをたたむ' })).toBeTruthy()
    } finally {
      height.mockRestore()
    }
  })

  it('shows a summary whole when it is not measured to be long: nothing is cut without the button', async () => {
    // Not measured (no height is known here), and a few lines over the cut: both are shown whole.
    for (const height of [null, 320 + 80]) {
      const given = height === null ? null : drawn(height)
      try {
        const shown = view(WAITING.summary)
        const found = await card(approvalTitle(SUMMARY))
        expect(state(within(found).getByRole('group', { name: '答えのまとめ' }))).toEqual([false, ''])
        expect(within(found).queryByRole('button', { name: 'まとめをすべて読む' })).toBeNull()
        shown.unmount()
      } finally {
        given?.mockRestore()
      }
    }
  })

  it('cuts another summary again, after the first was opened', async () => {
    const height = drawn(900)
    try {
      const shown = view(WAITING.summary)
      const found = await card(approvalTitle(SUMMARY))
      fireEvent.click(within(found).getByRole('button', { name: 'まとめをすべて読む' }))
      expect(within(found).getByRole('button', { name: 'まとめをたたむ' })).toBeTruthy()
      // AI-DLC wrote the summary again: what waits is read again.
      shown.approvals.mockImplementation(async () => ({ ...WAITING.summary, approvals: [{ ...SUMMARY, summary: `${SUMMARY.summary}\n- 追加: 書き直した` }] }))
      shown.again()
      const summary = () => within(screen.getByRole('article', { name: approvalTitle(SUMMARY) })).getByRole('group', { name: '答えのまとめ' })
      await waitFor(() => expect(summary().textContent).toContain('書き直した'))
      expect(state(summary())).toEqual([true, '320px'])
      expect(screen.getByRole('button', { name: 'まとめをすべて読む' })).toBeTruthy()
    } finally {
      height.mockRestore()
    }
  })

  it('leads to the chat for the summary when the question file holds none', async () => {
    const { on } = view({ ...WAITING.summary, approvals: [{ ...SUMMARY, summary: ' ' }] })
    const found = await card('「要件の整理」の答えの確認')
    expect(within(found).queryByRole('group', { name: '答えのまとめ' })).toBeNull()
    expect(found.textContent).toContain('まとめは「対話」に出ています。答えそのものは「質問」で見られます。')
    expect(buttons(found)).toEqual(['答えを見る', '対話を見る', 'この答えで作る', '答えを直してもらう'])
    press(found, '対話を見る')
    expect(on.chat).toHaveBeenCalledTimes(1)
  })

  it('draws the summary as the dashboard draws Markdown, never as HTML of its own', async () => {
    const summary = '<img src=x onerror="alert(1)"> **太字**'
    view({ ...WAITING.summary, approvals: [{ ...SUMMARY, summary }] })
    const found = await card('「要件の整理」の答えの確認')
    expect(found.querySelector('[data-markdown]')?.textContent).toBe(summary)
    expect(found.querySelector('img, strong')).toBeNull()
  })

  it('asks for a change to the answers only with what to change', async () => {
    const { send } = view(WAITING.summary)
    const found = await card('「要件の整理」の答えの確認')
    const written = await answering(found, '答えを直してもらう')
    expect(written).toBe(`${CHANGES}\n\n`)
    expect(sendButton(found).disabled).toBe(true)
    expect(found.textContent).toContain('何を直してほしいかを、文に書き足してください。')
    fireEvent.change(words(found), { target: { value: `${written}Q2 は B にしてください。` } })
    fireEvent.click(sendButton(found))
    await waitFor(() => expect(send.mock.calls).toEqual([['a', `${CHANGES}\n\nQ2 は B にしてください。`]]))
  })

  it('says so when other questions wait on the same reply', async () => {
    const { on } = view({ ...WAITING.one, approvals: [{ ...ONE, more: 2 }] })
    const found = await card('AI-DLC からの問い')
    expect(found.textContent).toContain('ほかに 2 件の問いが、同じ返事を待っています。「対話」で確かめてください。')
    press(found, '対話を見る')
    expect(on.chat).toHaveBeenCalledTimes(1)
  })

  it('names the unit it is about, and leaves out a time that cannot be read', async () => {
    view({ ...WAITING.one, approvals: [{ ...ONE, unit: 'u1-booking', asked: 'yesterday' }] })
    const found = await card('AI-DLC からの問い')
    expect(within(found).getByText('ユニット u1-booking')).toBeTruthy()
    expect(found.textContent).not.toContain('聞かれた時刻')
  })

  it('shows the question and no answers where the dashboard sends nothing for a page', async () => {
    view(WAITING.one, { withSend: false })
    const found = await card('AI-DLC からの問い')
    expect(within(found).queryAllByRole('button')).toEqual([])
    expect(found.textContent).toContain('この版の Kiro Crew では、ここから答えを送れません。')
  })
})

describe('a question file with answers still to be written', () => {
  it('says how many questions wait and leads to them, and offers no word to AI-DLC yet', async () => {
    const { send, list, on } = view(WAITING.open)
    const found = await card('「要件の整理」の質問')
    expect([found.querySelector('[data-variant]')?.textContent, found.querySelector('[data-variant]')?.getAttribute('data-variant')]).toEqual(['答える番', 'warn'])
    expect(within(found).getByRole('heading').textContent).toBe('「要件の整理」の質問が 1 件、答えを待っています。')
    expect(found.textContent).toContain('全部に答えると、ここから AI-DLC に伝えられます。')
    // The one button is the way to the questions: there is nothing to tell AI-DLC before they are answered.
    expect(buttons(found)).toEqual(['質問を開く'])
    expect(standing(found)).toEqual(['質問を開く'])
    expect(replies(OPEN)).toEqual([]) // no word to send, whoever asks for the answers on offer
    expect(approvalId(OPEN)).toBe(approvalId(ANSWERS)) // one thing that waits, at either step
    press(found, '質問を開く')
    expect(on.questions.mock.calls).toEqual([[OPEN.path]])
    expect(list).not.toHaveBeenCalled()
    expect(send).not.toHaveBeenCalled()
  })

  it('counts the answers still to be written as the backend counts them', async () => {
    view({ ...WAITING.open, approvals: [{ ...OPEN, open: 3 }] })
    expect(within(await card('「要件の整理」の質問')).getByRole('heading').textContent).toBe('「要件の整理」の質問が 3 件、答えを待っています。')
  })

  it('is the same card as the one that tells AI-DLC, so it stays in its place when the last answer is written', async () => {
    const drawn = view(WAITING.open)
    const before = await card('「要件の整理」の質問')
    drawn.approvals.mockResolvedValue(WAITING.answers)
    drawn.again()
    const after = await card('「要件の整理」の質問に答え終えた')
    expect(after).toBe(before) // not taken away and drawn anew
    expect(buttons(after)).toEqual(['答えを見直す', '答え終えたと伝える'])
  })
})

describe('answers that are all written', () => {
  it('say what to do next, and tell AI-DLC when the person says so', async () => {
    const { send, on } = view(WAITING.answers)
    const found = await card('「要件の整理」の質問に答え終えた')
    // Not a thing that is done: the person's word is what AI-DLC waits for.
    expect([found.querySelector('[data-variant]')?.textContent, found.querySelector('[data-variant]')?.getAttribute('data-variant')]).toEqual(['伝える番', 'warn'])
    expect(found.textContent).toContain('AI-DLC は、伝えられるまで答えを読みません。')
    expect(found.textContent).not.toContain('送らなくてかまいません')
    expect(within(found).getByRole('heading').textContent).toBe('「要件の整理」の質問 3 件に、全部答えました。AI-DLC に伝えると、続きが始まります。')
    expect(buttons(found)).toEqual(['答えを見直す', '答え終えたと伝える'])
    press(found, '答えを見直す')
    expect(on.questions.mock.calls).toEqual([[ANSWERS.path]])
    expect(send).not.toHaveBeenCalled() // nothing is sent before the person reads the message and sends it
    expect(await answering(found, '答え終えたと伝える')).toBe(ANSWERS_WRITTEN) // the work answers in the file already
    fireEvent.click(sendButton(found))
    await waitFor(() => expect(send.mock.calls).toEqual([['a', ANSWERS_WRITTEN]]))
    expect((await within(found).findByRole('status')).textContent).toBe('伝えました。AI-DLC が答えを読んで、続きを始めます。続きは「対話」に出ます。')
    expect(on.answered.mock.calls).toEqual([['a', 'sent']])
  })

  it('name the way to answer first in a work whose log names none', async () => {
    view(WAITING.unsaid)
    const found = await card('「要件の整理」の質問に答え終えた')
    expect(await answering(found, '答え終えたと伝える')).toBe(`${ANSWER_WAY}${ANSWERS_WRITTEN}`)
  })

  it('do not go to a chat that is in the middle of a turn', async () => {
    const { send, list } = view(WAITING.answers)
    const found = await card('「要件の整理」の質問に答え終えた')
    await answering(found, '答え終えたと伝える')
    list.mockResolvedValue([chat('a', { running: true })]) // AI-DLC went on in the meantime
    fireEvent.click(sendButton(found))
    expect((await within(found).findByRole('alert')).textContent).toBe('そのチャットは今動いています。止まってから、もう一度送ってください。')
    expect(send).not.toHaveBeenCalled()
  })
})

describe('a question only the chat shows', () => {
  it('says what AI-DLC waits for and leads to the chat', async () => {
    const { on, send } = view({ ...WAITING.chat, approvals: [{ ...CHAT, type: 'scope-confirm' }] })
    const found = await card('チャットでの確認')
    expect(found.querySelector('[data-variant="warn"]')?.textContent).toBe('チャットで確認')
    expect(within(found).getByRole('heading').textContent).toBe('AI-DLC が、チャットで進め方（スコープ）の確認を待っています。')
    expect(buttons(found)).toEqual(['対話を開く'])
    press(found, '対話を開く')
    expect(on.chat).toHaveBeenCalledTimes(1)
    expect(send).not.toHaveBeenCalled()
  })

  it('says what kind of question it is in the page\'s words, and keeps AI-DLC\'s name for it out of the way', async () => {
    view(WAITING.chat)
    const found = await card('チャットでの確認')
    expect(within(found).getByRole('heading').textContent).toBe('AI-DLC が、チャットで止まっているユニットの確認を待っています。')
    expect(within(found).getByRole('heading').title).toBe('unit-paused')
    expect(found.textContent).not.toContain('unit-paused')
  })

  it('calls a question it has no words for a check', async () => {
    view({ ...WAITING.chat, approvals: [{ ...CHAT, type: 'something-new' }] })
    const found = await card('チャットでの確認')
    expect(within(found).getByRole('heading').textContent).toBe('AI-DLC が、チャットで確認を待っています。')
    expect(found.textContent).not.toContain('something-new')
  })

  it('has words for the question about updating AI-DLC', async () => {
    view({ ...WAITING.chat, approvals: [{ ...CHAT, type: 'ai-dlc-update' }] })
    expect(within(await card('チャットでの確認')).getByRole('heading').textContent).toBe('AI-DLC が、チャットでAI-DLC を更新するかどうかの確認を待っています。')
  })
})

describe('several things that wait', () => {
  it('come in the order to do them: what needs only a word, then an answer, then reading, then the chat', async () => {
    const gate = APPROVALS.approvals[0]
    const plan = APPROVALS_WITH_PLAN.approvals.find((one) => one.kind === 'plan')!
    view({ ...WAITING.one, approvals: [gate, plan, CHAT, ONE, ANSWERS] })
    await card('AI-DLC からの問い')
    const cards = screen.getAllByRole('article')
    expect(cards.map((one) => one.getAttribute('aria-label'))).toEqual(['「要件の整理」の質問に答え終えた', 'AI-DLC からの問い', '「要件の整理」の承認', 'コードの計画の承認', 'チャットでの確認'])
    // The one to do next is the one that stands out.
    expect(cards.map((one) => one.getAttribute('data-open'))).toEqual(['true', 'false', 'false', 'false', 'false'])
  })

  it('makes the only thing that waits stand out', async () => {
    view(WAITING.one)
    expect((await card('AI-DLC からの問い')).getAttribute('data-open')).toBe('true')
  })
})

describe('a stage that waits for approval', () => {
  it('leads to the documents of that stage', async () => {
    const { on } = view(APPROVALS)
    press(await card('「要件の整理」の承認'), '文書を読む')
    expect(on.documents.mock.calls).toEqual([[{ stage: 'requirements-analysis', unit: '' }]])
  })

  it('leads to the documents of the stage and of the first unit asked about, for a code plan', async () => {
    const { on } = view({ ...APPROVALS_WITH_PLAN, approvals: APPROVALS_WITH_PLAN.approvals.filter((one) => one.kind === 'plan') })
    press(await card('コードの計画の承認'), '文書を読む')
    // The plan itself is what is asked about: it is opened when the stage has it.
    expect(on.documents.mock.calls).toEqual([[{ stage: 'code-generation', unit: 'u1-booking', name: 'code-generation-plan', label: '計画の文書' }]])
  })

  it('leads to the documents of the stage for a code plan of the whole work', async () => {
    const plan = APPROVALS_WITH_PLAN.approvals.find((one) => one.kind === 'plan')!
    const { on } = view({ ...APPROVALS_WITH_PLAN, approvals: [{ ...plan, units: [] }] })
    press(await card('コードの計画の承認'), '文書を読む')
    expect(on.documents.mock.calls).toEqual([[{ stage: 'code-generation', unit: '', name: 'code-generation-plan', label: '計画の文書' }]])
  })
})

describe('what was read', () => {
  it('is handed to the page each time, and nothing for a project without AI-DLC\'s records', async () => {
    const { on } = view(WAITING.summary)
    await card('「要件の整理」の答えの確認')
    expect(on.found.mock.calls).toEqual([[WAITING.summary]])
    cleanup()
    const other = view(refusal(404, 'not_found'))
    await waitFor(() => expect(other.on.found.mock.calls).toEqual([[null]]))
    cleanup()
    const failed = view(refusal(500, 'server_error'))
    await screen.findByRole('alert')
    expect(failed.on.found).not.toHaveBeenCalled() // what was known before stays
  })

  it('draws everything that waits, whatever its kind', async () => {
    view({ ...WAITING.one, approvals: [ONE, CHAT] })
    await card('AI-DLC からの問い')
    expect(within(screen.getByRole('region', { name: 'あなたを待っているもの' })).getAllByRole('article')).toHaveLength(2)
  })
})
