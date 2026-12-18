import * as sdk from '@kirocrew/app-sdk'
import { Btn, PageHeader } from '@kirocrew/app-sdk/ui'
import { useCallback, useId, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { board } from './api'
import { ApprovalsView } from './ApprovalsView'
import { ChatView } from './ChatView'
import { chats, type Send } from './chats'
import { DocumentsView } from './DocumentsView'
import { GuideView } from './GuideView'
import { inHand } from './next'
import { ProgressView } from './ProgressView'
import { QuestionsView } from './QuestionsView'
import { requestAddress } from './request'
import { SetupPanel } from './SetupPanel'
import { STYLES } from './styles'
import type { Approvals, GateApproval, Progress, SetupState, StageDocuments } from './types'
import { stageName } from './words'

const REMEMBERED = 'aidlc-board:project'

// What the lower part of the page shows, one at a time.
const TABS = [
  ['questions', '質問'],
  ['documents', '文書'],
  ['chat', '対話'],
] as const
type Tab = (typeof TABS)[number][0]

// Parts a newer dashboard has and an older one lacks are read by name at run
// time. A plain named import of a missing part would stop the whole page loading.
function hostPart<T>(name: string): T | undefined {
  return (sdk as unknown as Record<string, T | undefined>)[name]
}

function remembered(): string {
  try {
    return window.localStorage.getItem(REMEMBERED) ?? ''
  } catch {
    return ''
  }
}

export default function AidlcBoard() {
  const api = sdk.useAppApi()
  const client = useMemo(() => board(api), [api])
  const [project, setProject] = useState(remembered)
  const [picking, setPicking] = useState(false)
  const [typed, setTyped] = useState('')
  const browse = useRef<HTMLButtonElement>(null)
  const [tab, setTab] = useState<Tab>('questions')
  // The documents and the chats are read once someone looks at them; from then on they stay as they were left while another tab is shown.
  const [opened, setOpened] = useState<readonly Tab[]>(['questions'])
  const tabs = useRef<HTMLDivElement>(null)

  const show = (next: Tab) => {
    setTab(next)
    setOpened((before) => (before.includes(next) ? before : [...before, next]))
  }

  // Arrow keys move between the tabs, as they do in a tab list.
  const move = (event: KeyboardEvent) => {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0
    if (!step) return
    event.preventDefault()
    const next = TABS[(TABS.findIndex(([name]) => name === tab) + step + TABS.length) % TABS.length][0]
    show(next)
    tabs.current?.querySelector<HTMLElement>(`#ab-tab-${next}`)?.focus()
  }

  // Hooks the dashboard has or lacks for the whole life of the page, so the calls stay in one order.
  const openChat = hostPart<typeof sdk.useChatLauncher>('useChatLauncher')?.().openChat
  const version = hostPart<typeof sdk.useAppInfo>('useAppInfo')?.()?.version
  // The dashboard's way for a page to write in the person's chats, where it has one and this app may use it.
  const sessions = hostPart<NonNullable<typeof sdk.useHostSessions>>('useHostSessions')?.()
  const latest = useRef(sessions)
  latest.current = sessions
  const maySend = sessions?.can.send === true
  // One function for as long as the app may send, so what is made from it is not made again at every drawing.
  const send = useMemo<Send | undefined>(() => (maySend ? (key, message) => latest.current!.send(key, message) : undefined), [maySend])
  const starter = useMemo(() => (openChat ? chats(api, openChat, send) : null), [api, openChat, send])
  // Counted up when a chat's turn ends, and when the person asks: the records may have changed, and every part reads them again.
  const [moved, setMoved] = useState(0)
  const again = useCallback(() => setMoved((count) => count + 1), [])
  // The chat a message went to from the page, a new object for each message: the chat tab shows it. `sure` is false where the dashboard could not say whether the message left.
  const [sent, setSent] = useState<{ key: string; sure: boolean } | null>(null)
  const lead = (key: string, came: 'sent' | 'unsure' = 'sent') => {
    setSent({ key, sure: came === 'sent' })
    show('chat')
  }
  // Counted up when an answer is written into a question file from the page: what waits for the person is read again.
  const [written, setWritten] = useState(0)
  const saved = useCallback(() => setWritten((count) => count + 1), [])
  // What the work in hand waits for, as the list of it last read; the documents show which of them wait.
  const [waiting, setWaiting] = useState<Approvals | null>(null)
  const found = useCallback((read: Approvals | null) => setWaiting(read), [])
  const gates = useMemo(() => (waiting?.approvals ?? []).filter((one): one is GateApproval => one.kind === 'gate'), [waiting])
  // How AI-DLC is set up and the project's pieces of work, as last read; null until then. The line at the top says the next thing from them.
  const [setup, setSetup] = useState<SetupState | null>(null)
  const [records, setRecords] = useState<Progress[] | null>(null)
  // How many questions have no answer: the tab that holds them says so.
  const [unanswered, setUnanswered] = useState(0)
  const counted = useId()
  // Every question of the stage in hand has its answer, and AI-DLC has yet to be told: the questions say where that is done.
  const told = (waiting?.approvals ?? []).find((one) => one.kind === 'answers' && one.open === 0)
  const ready = told ? stageName(told.stage) : null
  const page = useRef<HTMLDivElement>(null)
  const toWaiting = () => {
    const section = page.current?.querySelector<HTMLElement>('.ab-approvals')
    section?.focus()
    section?.scrollIntoView?.({ block: 'start' })
  }
  // The question file another part of the page asked to see, a new object for each asking.
  const [asked, setAsked] = useState<{ path: string } | null>(null)
  const questions = (path?: string) => {
    if (path) setAsked({ path })
    show('questions')
  }
  // The stage whose documents another part of the page asked to see, a new object for each asking.
  const [toRead, setToRead] = useState<StageDocuments | null>(null)
  const documents = (of?: StageDocuments) => {
    if (of) setToRead({ ...of })
    show('documents')
  }

  const level = hostPart<number>('APP_SDK_LEVEL') ?? 0
  const Picker = level >= 7 ? hostPart<NonNullable<typeof sdk.ProjectPicker>>('ProjectPicker') : undefined
  const Embed = hostPart<NonNullable<typeof sdk.ChatEmbed>>('ChatEmbed')

  const open = (path: string) => {
    setProject(path)
    setPicking(false)
    // An answer went to a chat of the project left behind: the next project's chat tab is not led by it.
    setSent(null)
    setWaiting(null)
    setAsked(null)
    setToRead(null)
    setSetup(null)
    setRecords(null)
    setUnanswered(0)
    try {
      window.localStorage.setItem(REMEMBERED, path)
    } catch {
      // Remembering the project is a convenience; the page works without it.
    }
  }

  const openTyped = (event: FormEvent) => {
    event.preventDefault()
    if (typed.trim()) open(typed.trim())
  }

  // The parts keep one order, whatever the project is at: the next thing, the set-up with what the person wants to build, what waits, how far the work is, and the rest in tabs.
  // While work is in hand the set-up is one line, so what waits stays near the top, and the settings are still one press away.
  const work = inHand(records)
  const guide = (
    <GuideView
      key={`guide:${project}`}
      project={project}
      known={{ setup, records, waiting }}
      chats={starter}
      send={send}
      again={moved}
      sent={sent}
      onChat={() => show('chat')}
      onAgain={again}
      onAnswered={lead}
    />
  )
  const settings = (
    // Until the work is read nothing says whether this is one line: it is not shown whole only to fold up.
    <div hidden={records === null}>
      <SetupPanel key={`setup:${project}`} project={project} board={client} chats={starter} works={records?.length ?? null} onBegun={lead} onState={setSetup} folded={work !== null} wish={work && (work.wish || work.title)} />
    </div>
  )
  const waits = (
    <ApprovalsView
      key={`approvals:${project}`}
      project={project}
      board={client}
      chats={starter}
      send={send}
      again={moved + written}
      onDocuments={documents}
      onQuestions={questions}
      onChat={() => show('chat')}
      onAnswered={lead}
      onFound={found}
    />
  )
  const progress = <ProgressView key={`progress:${project}`} project={project} board={client} again={moved} onFound={setRecords} />
  const views = (
    <div>
      <div className="ab-tabs" role="tablist" aria-label="見るもの" ref={tabs} onKeyDown={move}>
        {TABS.map(([name, label]) => (
          <button
            key={name}
            type="button"
            role="tab"
            id={`ab-tab-${name}`}
            className="ab-tab"
            aria-selected={tab === name}
            aria-controls={`ab-panel-${name}`}
            tabIndex={tab === name ? 0 : -1}
            // The tab keeps its name. The number beside it is said as a word about the tab, and shown to a pointer that rests on it.
            title={name === 'questions' && unanswered > 0 ? `未回答 ${unanswered} 件` : undefined}
            aria-describedby={name === 'questions' && unanswered > 0 ? counted : undefined}
            onClick={() => show(name)}
          >
            {label}
            {name === 'questions' && unanswered > 0 ? (
              <span className="ab-count" aria-hidden="true">
                {unanswered}
              </span>
            ) : null}
          </button>
        ))}
      </div>
      {/* Not every reader says a title: the words about the tab are on the page too, out of sight and outside the list of tabs. */}
      {unanswered > 0 ? (
        <span className="ab-hidden" id={counted}>
          未回答 {unanswered} 件
        </span>
      ) : null}
      {/* Each stays on the page once opened, so a half-written answer survives a look at a document or a chat. */}
      <div role="tabpanel" id="ab-panel-questions" aria-labelledby="ab-tab-questions" hidden={tab !== 'questions'}>
        <QuestionsView key={project} project={project} board={client} again={moved} open={asked} onCount={setUnanswered} onSaved={saved} ready={ready} onTell={toWaiting} />
      </div>
      <div role="tabpanel" id="ab-panel-documents" aria-labelledby="ab-tab-documents" hidden={tab !== 'documents'}>
        {opened.includes('documents') ? (
          <DocumentsView
            key={`documents:${project}`}
            project={project}
            board={client}
            again={moved}
            show={toRead}
            review={{ work: waiting?.work ?? null, gates, chats: starter, send, onAnswered: lead }}
          />
        ) : null}
      </div>
      <div role="tabpanel" id="ab-panel-chat" aria-labelledby="ab-tab-chat" hidden={tab !== 'chat'}>
        {opened.includes('chat') ? <ChatView key={`chat:${project}`} project={project} chats={starter} Embed={Embed} shown={tab === 'chat'} sent={sent} onTurnEnd={again} /> : null}
      </div>
    </div>
  )

  return (
    <>
      <style>{STYLES}</style>
      <PageHeader
        title="AI-DLC ボード"
        subtitle="作りたいものから始めて、AI-DLC の質問に画面で答えます"
        actions={
          <a className="ab-request" href={requestAddress(version)} target="_blank" rel="noopener noreferrer">
            GitHub で要望・不具合を送る
            {/* Said, not shown: the page stays where it is. A browser opens a tab, the desktop app the person's own browser. */}
            <span className="ab-hidden">（別の画面で開きます）</span>
          </a>
        }
      />
      <div className="ab-page" ref={page}>
        <div className="ab-bar">
          <span className="ab-path ab-grow">{project || 'プロジェクトを選んでください'}</span>
          {Picker ? (
            <>
              <Btn ref={browse} onClick={() => setPicking(true)}>
                プロジェクトを選ぶ
              </Btn>
              <Picker open={picking} onOpenChange={setPicking} anchorRef={browse} startPath={project} onSelect={open} />
            </>
          ) : (
            <form className="ab-bar" onSubmit={openTyped}>
              <label className="ab-note">
                プロジェクトのフォルダ（絶対パス）
                <input type="text" value={typed} onChange={(event) => setTyped(event.target.value)} />
              </label>
              <Btn type="submit">開く</Btn>
            </form>
          )}
        </div>
        {project ? (
          <>
            {guide}
            {settings}
            {waits}
            {progress}
            {views}
          </>
        ) : null}
      </div>
    </>
  )
}
