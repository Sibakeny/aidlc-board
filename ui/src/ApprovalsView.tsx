import { Badge, Btn, MarkdownRenderer } from '@kirocrew/app-sdk/ui'
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { failure, type Board } from './api'
import { approvalId, approvalTitle, byLetter, replies, together, togetherLine, type Answered } from './approvals'
import type { Chats, Send } from './chats'
import { ReplyBox } from './ReplyBox'
import type { AnswersApproval, Approval, Approvals, AskedApproval, ChatApproval, GateApproval, PlanApproval, StageDocuments, Way } from './types'
import { stageName } from './words'

interface Props {
  project: string
  board: Board
  /** Missing on a dashboard that cannot open a chat from a page. */
  chats: Pick<Chats, 'list' | 'begun' | 'answered' | 'resume'> | null
  /** Missing where the dashboard cannot send for a page, or this app may not. */
  send: Send | undefined
  /** Changes each time the work may have moved on: what waits is read again then. */
  again: number
  /** The person wants to read the documents: those of this stage, when one is named. */
  onDocuments: (of?: StageDocuments) => void
  /** The person wants to see the questions: those of this file, when one is named. */
  onQuestions?: (path?: string) => void
  /** The person wants to see the chat. */
  onChat?: () => void
  /** An answer went to this chat, or may have: the page shows the chat. */
  onAnswered: Answered
  /** What was read, each time it is read; null while nothing is known. */
  onFound?: (found: Approvals | null) => void
}

/** What tells a sent answer from the page's other words, by what was answered. */
const SENT: Record<Approval['kind'], string> = {
  gate: '答えを送りました。AI-DLC が読むと、この承認待ちは消えます。続きは「対話」に出ます。',
  plan: '答えを送りました。AI-DLC が読むと、この承認待ちは消えます。続きは「対話」に出ます。',
  ask: '答えを送りました。AI-DLC が読むと、この問いは消えます。続きは「対話」に出ます。',
  answers: '伝えました。AI-DLC が答えを読んで、続きを始めます。続きは「対話」に出ます。',
  chat: '',
}

/** What is said once the way to answer went to the chat: the next thing is not in the chat. */
const SENT_WAY = '答え方を送りました。AI-DLC が質問を書き終えたら、「質問」で答えます。'

/** AI-DLC's own questions that only the chat shows, in the page's words. One that is not here is a "確認". */
const CHAT_ASKS: Record<string, string> = {
  'scope-confirm': '進め方（スコープ）の確認',
  'compose-offer': '進め方の提案への返事',
  'intent-pick': 'どの作業の続きかの確認',
  'unit-paused': '止まっているユニットの確認',
  'new-work-routing': '新しい作業にするかどうかの確認',
  'project-type': 'プロジェクトの種類の確認',
  'construction-staffing': 'ユニットをだれが作るかの確認',
  'repo-scope': 'どのリポジトリを読むかの確認',
  'units-repos': 'リポジトリが変わったあとのユニットの確認',
  'unit-plan-change': 'ユニットの分け方を変えるかの確認',
  'guard-recovery': 'ガードで止まった作業の進め方の確認',
  'unit-claim': 'ユニットの受け持ちの確認',
  'legacy-plan-approval-recovery': 'コードの計画の承認についての確認',
  'team-handover': 'チームへの引きつぎの確認',
  'ai-dlc-update': 'AI-DLC を更新するかどうかの確認',
}

/** What comes first when several things wait: what only needs a word, then what needs an answer, then what needs reading, then what is answered elsewhere. */
const ORDER: Record<Approval['kind'], number> = { answers: 0, ask: 1, gate: 2, plan: 2, chat: 3 }

/** When AI-DLC showed its question, in the reader's own clock; nothing when the time cannot be read. */
function asked(time: string): string | null {
  const at = new Date(time)
  return time && !Number.isNaN(at.getTime()) ? at.toLocaleString('ja-JP') : null
}

interface CardProps extends Pick<Props, 'project' | 'chats' | 'send' | 'onDocuments' | 'onQuestions' | 'onChat' | 'onAnswered'> {
  approval: Approval
  way: Way | null
  /** The first of the things that wait: the one to do next, which stands out. */
  first: boolean
}

/** The frame of one thing that waits: what kind it is, where in the work, and what it says. */
function Card({ approval, first, badge, ids, children }: { approval: Approval; first: boolean; badge: ReactNode; ids: string[]; children: ReactNode }) {
  return (
    <article className="ab-card" data-open={first} aria-label={approvalTitle(approval)}>
      <div className="ab-head">
        {badge}
        {ids.filter(Boolean).map((id) => (
          <span key={id} className="ab-id">
            {id}
          </span>
        ))}
      </div>
      {children}
    </article>
  )
}

/** The file AI-DLC writes its code plan in, without `.md`: what the plan's question is about. */
const PLAN_DOCUMENT = 'code-generation-plan'

/** A stage's gate or a code plan: read the documents, then approve or ask for changes. */
function ApprovalCard({ approval, first, project, chats, send, onDocuments, onAnswered }: CardProps & { approval: GateApproval | PlanApproval }) {
  const gate = approval.kind === 'gate'
  const when = gate ? null : asked(approval.asked)
  const units = gate ? (approval.unit ? [approval.unit] : []) : approval.units
  // The stages one approval answers together, when AI-DLC says there are several.
  const all = gate ? together(approval) : []
  return (
    <Card approval={approval} first={first} badge={<Badge variant="warn">承認待ち</Badge>} ids={[...(all.length > 0 ? [all[0], `ほか ${all.length - 1}`] : [approval.stage]), ...units.map((unit) => `ユニット ${unit}`)]}>
      {all.length > 0 ? (
        <>
          <h3 className="ab-title">
            「{stageName(approval.stage)}」など {all.length} つの段階ができました。読んで、まとめて承認するか、直しを頼んでください。
          </h3>
          {/* AI-DLC takes one answer for these stages: the person sees what the answer covers before giving it. Their names are here, so the row above names only the first. */}
          <p className="ab-muted" data-together>
            {togetherLine(all)}
          </p>
        </>
      ) : gate ? (
        <h3 className="ab-title">「{stageName(approval.stage)}」ができました。読んで、承認するか、直しを頼んでください。</h3>
      ) : (
        <>
          <h3 className="ab-title">コードの計画ができました。作り始める前に、答えてください。</h3>
          {/* AI-DLC's own words, shown as text. */}
          <p className="ab-answer">{approval.question}</p>
          {when ? <p className="ab-muted">聞かれた時刻: {when}</p> : null}
        </>
      )}
      <ReplyBox
        project={project}
        chats={chats}
        send={send}
        name={approvalTitle(approval)}
        options={replies(approval)}
        before={
          <Btn onClick={() => onDocuments(gate ? { stage: approval.stage, unit: approval.unit } : { stage: approval.stage, unit: approval.units[0] ?? '', name: PLAN_DOCUMENT, label: '計画の文書' })}>
            文書を読む
          </Btn>
        }
        sent={SENT[approval.kind]}
        onAnswered={onAnswered}
      />
    </Card>
  )
}

/** The height a long summary is cut at, and how much taller than that it must be drawn to be cut: a few hidden lines are not worth a button. */
const SUMMARY_CUT = 320
const SUMMARY_SLACK = 80

/**
 * AI-DLC's summary of the answers, in its own words from the question file: drawn by the dashboard's Markdown part, never as HTML.
 * A long one is cut short, with a button that shows the rest, so the answer buttons and the cards under it stay in reach.
 * It is cut only once it is measured to be long: a summary that could not be measured is shown whole, never cut without the button.
 */
function Summary({ text }: { text: string }) {
  const box = useRef<HTMLDivElement>(null)
  const [all, setAll] = useState(false)
  // Whether the summary is drawn taller than the cut: measured, as the length of the text does not say how tall it is drawn.
  const [long, setLong] = useState(false)
  useLayoutEffect(() => {
    const element = box.current
    if (!element) return
    // The whole height, cut or not.
    const measure = () => setLong(element.scrollHeight > SUMMARY_CUT + SUMMARY_SLACK)
    measure()
    if (typeof ResizeObserver === 'undefined') return
    // The box changes when the page gets narrower or wider, and when the Markdown part draws late.
    const watcher = new ResizeObserver(measure)
    watcher.observe(element)
    return () => watcher.disconnect()
  }, [text])
  const cut = long && !all
  return (
    <>
      <div
        ref={box}
        className="ab-summary"
        role="group"
        aria-label="答えのまとめ"
        data-cut={cut ? '' : undefined}
        style={cut ? { maxHeight: SUMMARY_CUT } : undefined}
        // The browser moves a cut box to show what the keyboard, or a search in the page, reaches in its hidden part: the whole summary is shown then.
        onScroll={() => (cut ? setAll(true) : undefined)}
      >
        <MarkdownRenderer content={text} readOnlyCode />
      </div>
      {long ? (
        <p className="ab-summary-more">
          <Btn aria-expanded={all} onClick={() => setAll(!all)}>
            {all ? 'まとめをたたむ' : 'まとめをすべて読む'}
          </Btn>
        </p>
      ) : null}
    </>
  )
}

/** A question AI-DLC asked in the chat: its words, and its answers as buttons. */
function AskCard({ approval, first, way, project, chats, send, onQuestions, onChat, onAnswered }: CardProps & { approval: AskedApproval }) {
  const when = asked(approval.asked)
  const mode = approval.type === 'answer-mode'
  const summary = approval.type === 'summary-confirmation'
  const letters = !mode && !summary && byLetter(approval.choices)
  // Letters say nothing here: the answers are written in the questions first, and that is the button that stands out.
  const toQuestions = letters && onQuestions !== undefined
  return (
    <Card approval={approval} first={first} badge={<Badge variant="warn">返事待ち</Badge>} ids={[approval.stage, approval.unit ? `ユニット ${approval.unit}` : '']}>
      {mode ? (
        <>
          <h3 className="ab-title">AI-DLC が、質問への答え方を聞いています。</h3>
          <p className="ab-muted">「この画面で答える」を選ぶと、質問にはこの画面の「質問」で答えられます。</p>
        </>
      ) : summary ? (
        <>
          <h3 className="ab-title">「{stageName(approval.stage)}」の答えを、AI-DLC がまとめました。この内容で文書を作ってよいですか。</h3>
          {approval.summary.trim() ? (
            <>
              {/* Another summary starts cut again. */}
              <Summary key={approval.summary} text={approval.summary} />
              <p className="ab-muted">ここで答えれば、「質問」の確認の欄は書かなくてかまいません。</p>
            </>
          ) : (
            <p className="ab-muted">まとめは「対話」に出ています。答えそのものは「質問」で見られます。</p>
          )}
        </>
      ) : letters ? (
        <>
          <h3 className="ab-title">「{stageName(approval.stage)}」の質問に、「質問」で答えてください。答え終えたら、ここから伝えます。</h3>
          {/* AI-DLC's own words, shown as text. */}
          {approval.question.trim() ? <p className="ab-answer">{approval.question}</p> : null}
        </>
      ) : (
        <>
          <h3 className="ab-title">AI-DLC が、チャットで聞いています。</h3>
          {/* AI-DLC's own words, shown as text. */}
          {approval.question.trim() ? <p className="ab-answer">{approval.question}</p> : null}
        </>
      )}
      {approval.more > 0 ? <p className="ab-muted">ほかに {approval.more} 件の問いが、同じ返事を待っています。「対話」で確かめてください。</p> : null}
      {when ? <p className="ab-muted">聞かれた時刻: {when}</p> : null}
      <ReplyBox
        project={project}
        chats={chats}
        send={send}
        name={approvalTitle(approval)}
        options={replies(approval, way)}
        before={
          <>
            {(summary || letters) && onQuestions ? (
              <Btn primary={toQuestions} onClick={() => onQuestions(approval.file || undefined)}>
                {summary ? '答えを見る' : '質問を開く'}
              </Btn>
            ) : null}
            {((summary && !approval.summary.trim()) || approval.more > 0) && onChat ? <Btn onClick={onChat}>対話を見る</Btn> : null}
          </>
        }
        quiet={toQuestions}
        sent={mode ? SENT_WAY : SENT.ask}
        onAnswered={onAnswered}
      />
    </Card>
  )
}

/** The stage's question file. While an answer is still to be written, the way to the questions; once every one has its answer, AI-DLC is told, and goes on. */
function AnswersCard({ approval, first, way, project, chats, send, onQuestions, onAnswered }: CardProps & { approval: AnswersApproval }) {
  if (approval.open > 0) {
    return (
      <Card approval={approval} first={first} badge={<Badge variant="warn">答える番</Badge>} ids={[approval.stage, approval.unit ? `ユニット ${approval.unit}` : '']}>
        <h3 className="ab-title">
          「{stageName(approval.stage)}」の質問が {approval.open} 件、答えを待っています。
        </h3>
        <p className="ab-muted">全部に答えると、ここから AI-DLC に伝えられます。</p>
        {onQuestions ? (
          <div className="ab-foot">
            <Btn primary onClick={() => onQuestions(approval.path)}>
              質問を開く
            </Btn>
          </div>
        ) : null}
      </Card>
    )
  }
  return (
    <Card approval={approval} first={first} badge={<Badge variant="warn">伝える番</Badge>} ids={[approval.stage, approval.unit ? `ユニット ${approval.unit}` : '']}>
      <h3 className="ab-title">
        「{stageName(approval.stage)}」の質問 {approval.total} 件に、全部答えました。AI-DLC に伝えると、続きが始まります。
      </h3>
      <p className="ab-muted">AI-DLC は、伝えられるまで答えを読みません。</p>
      <ReplyBox
        project={project}
        chats={chats}
        send={send}
        name={approvalTitle(approval)}
        options={replies(approval, way)}
        before={onQuestions ? <Btn onClick={() => onQuestions(approval.path)}>答えを見直す</Btn> : null}
        asksAgain={false}
        resumed="AI-DLC が答えを読まずに待っていたら、もう一度ここから伝えてください。"
        sent={SENT.answers}
        onAnswered={onAnswered}
      />
    </Card>
  )
}

/** A question whose words only the chat has: the way to it. */
function ChatCard({ approval, first, onChat }: CardProps & { approval: ChatApproval }) {
  return (
    <Card approval={approval} first={first} badge={<Badge variant="warn">チャットで確認</Badge>} ids={[approval.stage]}>
      {/* AI-DLC's own name for the question is kept for whoever looks for it, and is not the page's word. */}
      <h3 className="ab-title" title={approval.type}>
        AI-DLC が、チャットで{CHAT_ASKS[approval.type] ?? '確認'}を待っています。
      </h3>
      <p className="ab-muted">この問いの文は、チャットにだけ出ます。「対話」を開いて、そこで答えてください。</p>
      {onChat ? (
        <div className="ab-foot">
          <Btn primary onClick={onChat}>
            対話を開く
          </Btn>
        </div>
      ) : null}
    </Card>
  )
}

function WaitingCard(props: CardProps) {
  const { approval } = props
  switch (approval.kind) {
    case 'gate':
    case 'plan':
      return <ApprovalCard {...props} approval={approval} />
    case 'ask':
      return <AskCard {...props} approval={approval} />
    case 'answers':
      return <AnswersCard {...props} approval={approval} />
    case 'chat':
      return <ChatCard {...props} approval={approval} />
  }
}

/**
 * What the work AI-DLC is on waits for the person to do, each with a way to answer in their chat.
 * It is read when the page says the work may have moved on (`again`): the button for that is at the top of the page.
 */
export function ApprovalsView({ project, board, chats, send, again, onDocuments, onQuestions, onChat, onAnswered, onFound }: Props) {
  const [found, setFound] = useState<Approvals | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  // An answer that comes back late, after a newer reading began, is dropped.
  const latest = useRef(0)
  // The page may hand a new function at any drawing: a reading does not start again for that.
  const tell = useRef(onFound)
  tell.current = onFound
  // A reading that ends after the view is gone is of a project no longer shown: nothing is told of it.
  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])

  const load = useCallback(async () => {
    const turn = ++latest.current
    setProblem(null)
    try {
      const read = await board.approvals(project)
      if (turn !== latest.current || !alive.current) return
      setFound(read)
      tell.current?.(read)
    } catch (error) {
      if (turn !== latest.current || !alive.current) return
      const refused = failure(error)
      if (refused.code === 'not_found') {
        setFound(null) // a project without AI-DLC's records: nothing waits, and the questions list says so already
        tell.current?.(null)
      } else {
        // What was read before stays, and with it an answer being written.
        setProblem(refused.message)
      }
    }
  }, [board, project])

  useEffect(() => {
    void load()
  }, [load, again])

  // What only needs a word comes first; things of one kind stay in the order they were read in.
  const waiting = (found?.approvals ?? []).map((approval, place) => ({ approval, place })).sort((a, b) => ORDER[a.approval.kind] - ORDER[b.approval.kind] || a.place - b.place).map(({ approval }) => approval)
  // With nothing that waits there is nothing to draw: the line at the top of the page says whose move it is.
  if (waiting.length === 0 && !problem) return null

  return (
    // The section takes the focus when another part of the page sends the person here.
    <section className="ab-approvals" aria-label="あなたを待っているもの" tabIndex={-1}>
      {/* How many wait is said by the line above, once. */}
      <h3 className="ab-section-name">あなたを待っているもの</h3>
      {problem ? (
        <p className="ab-notice" data-tone="error" role="alert">
          {found ? '待っているものを読み直せませんでした。前に読んだままです。' : '待っているものを読めませんでした。'}
          {problem}
        </p>
      ) : null}
      {waiting.length ? (
        <div className="ab-cards">
          {waiting.map((approval, place) => (
            <WaitingCard
              key={approvalId(approval)}
              approval={approval}
              first={place === 0}
              way={found?.way ?? null}
              project={project}
              chats={chats}
              send={send}
              onDocuments={onDocuments}
              onQuestions={onQuestions}
              onChat={onChat}
              onAnswered={onAnswered}
            />
          ))}
        </div>
      ) : null}
    </section>
  )
}
