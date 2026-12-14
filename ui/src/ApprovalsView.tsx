import type { HostSessionSendResult } from '@kirocrew/app-sdk'
import { Badge, Btn } from '@kirocrew/app-sdk/ui'
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { failure, type Board } from './api'
import { MAX_REPLY_LENGTH, approvalId, outcome, replies, saysMore, type Reply } from './approvals'
import { chatName, type Chat, type Chats } from './chats'
import type { Approval, Approvals } from './types'
import { stageName } from './words'

/** Sends a message to one of the person's chats, in their name. */
export type Send = (key: string, message: string) => Promise<HostSessionSendResult>

interface Props {
  project: string
  board: Board
  /** Missing on a dashboard that cannot open a chat from a page. */
  chats: Pick<Chats, 'list' | 'begun' | 'answered'> | null
  /** Missing where the dashboard cannot send for a page, or this app may not. */
  send: Send | undefined
  /** Changes each time the work may have moved on: what waits is read again then. */
  again: number
  /** The person wants to read the documents. */
  onDocuments: () => void
  /** An answer went to this chat, or may have: the page shows the chat. */
  onAnswered: (key: string) => void
}

/** The chat an answer goes to: the person's pick while it is in the list, else the one begun or answered in here, else the one that moved last. */
function target(found: Chat[], current: string | null, begun: string | null): string | null {
  const listed = (key: string | null) => (key !== null && found.some((one) => one.key === key) ? key : null)
  return listed(current) ?? listed(begun) ?? found[0]?.key ?? null
}

/** When AI-DLC showed its question, in the reader's own clock; nothing when the time cannot be read. */
function asked(time: string): string | null {
  const at = new Date(time)
  return time && !Number.isNaN(at.getTime()) ? at.toLocaleString('ja-JP') : null
}

interface CardProps extends Pick<Props, 'project' | 'chats' | 'send' | 'onDocuments' | 'onAnswered'> {
  approval: Approval
}

/** One thing that waits, and the answer to it: written here, read by the person, sent to their chat as their message. */
function ApprovalCard({ approval, project, chats, send, onDocuments, onAnswered }: CardProps) {
  // The answer being written, when one is.
  const [reply, setReply] = useState<Reply | null>(null)
  const [message, setMessage] = useState('')
  const [list, setList] = useState<Chat[] | null>(null)
  const [to, setTo] = useState<string | null>(null)
  const [notice, setNotice] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  // One reading or sending at a time, and nothing is done for a card no longer on the page.
  const working = useRef(false)
  const alive = useRef(true)
  useEffect(
    () => () => {
      alive.current = false
    },
    [],
  )

  const gate = approval.kind === 'gate'
  const title = gate ? `「${stageName(approval.stage)}」の承認` : 'コードの計画の承認'
  const when = gate ? null : asked(approval.asked)

  const begin = async (next: Reply) => {
    setReply(next)
    setMessage(next.words)
    setNotice(null)
    if (!chats || working.current) return
    working.current = true
    setBusy(true)
    try {
      const found = await chats.list(project)
      if (!alive.current) return
      setList(found)
      setTo((current) => target(found, current, chats.begun(project)))
    } catch (error) {
      if (alive.current) setNotice({ tone: 'error', text: `チャットの一覧を読めませんでした。${failure(error).message}` })
    } finally {
      working.current = false
      if (alive.current) setBusy(false)
    }
  }

  const complete = reply !== null && message.trim() !== '' && (!reply.wordsNeeded || saysMore(message, reply))

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!chats || !send || !complete || working.current) return
    working.current = true
    setBusy(true)
    setNotice(null)
    try {
      // Read again just before sending: since the list was read, the chat may have gone or begun a turn.
      const found = await chats.list(project)
      if (!alive.current) return
      setList(found)
      const chat = found.find((one) => one.key === to)
      if (!chat) {
        setTo(target(found, null, chats.begun(project)))
        setNotice({ tone: 'error', text: '選んだチャットは、もうありません。送り先を確かめて、もう一度送ってください。' })
        return
      }
      if (chat.running) {
        setNotice({ tone: 'error', text: 'そのチャットは今動いています。止まってから、もう一度送ってください。' })
        return
      }
      const result = await send(chat.key, message.trim())
      if (!alive.current) return
      const came = outcome(result.status)
      if (came === 'refused') {
        setNotice({ tone: 'error', text: `チャットが受け取りませんでした${result.reason ? `（${result.reason}）` : ''}。` })
      } else if (came === 'failed') {
        setNotice({ tone: 'error', text: '送れませんでした。もう一度試してください。' })
      } else {
        chats.answered(project, chat.key)
        setReply(null)
        setNotice(
          came === 'sent'
            ? { tone: 'ok', text: '答えを送りました。AI-DLC が読むと、この承認待ちは消えます。続きは「対話」に出ます。' }
            : { tone: 'error', text: '送れたかどうかが分かりません。もう一度送る前に、「対話」でチャットを確かめてください。' },
        )
        // The page shows this chat next, to follow the work or to see whether the message arrived.
        onAnswered(chat.key)
      }
    } catch (error) {
      if (alive.current) setNotice({ tone: 'error', text: `送れませんでした。${failure(error).message}` })
    } finally {
      working.current = false
      if (alive.current) setBusy(false)
    }
  }

  return (
    <article className="ab-card" data-open="true" aria-label={title}>
      <div className="ab-head">
        <Badge variant="warn">承認待ち</Badge>
        <span className="ab-id">{approval.stage}</span>
        {gate ? approval.unit ? <span className="ab-id">ユニット {approval.unit}</span> : null : approval.units.map((unit) => (
          <span key={unit} className="ab-id">
            ユニット {unit}
          </span>
        ))}
      </div>
      {gate ? (
        <h3 className="ab-title">「{stageName(approval.stage)}」ができました。読んで、承認するか、直しを頼んでください。</h3>
      ) : (
        <>
          <h3 className="ab-title">コードの計画ができました。作り始める前に、答えてください。</h3>
          {/* AI-DLC's own words, shown as text. */}
          <p className="ab-answer">{approval.question}</p>
          {when ? <p className="ab-muted">聞かれた時刻: {when}</p> : null}
        </>
      )}
      <div className="ab-foot">
        <Btn onClick={onDocuments}>文書を読む</Btn>
        {chats && send
          ? replies(approval).map((one, index) => (
              <Btn key={one.label} primary={index === 0} aria-pressed={reply?.label === one.label} onClick={() => void begin(one)}>
                {one.label}
              </Btn>
            ))
          : null}
      </div>
      {chats && send ? null : <p className="ab-muted">この版の Kiro Crew では、ここから答えを送れません。AI-DLC を動かしているチャットで答えてください。</p>}
      {reply && chats && send ? (
        <form className="ab-reply" aria-label={`${title}への答え`} onSubmit={(event) => void submit(event)}>
          {list === null ? (
            busy ? <p className="ab-muted">チャットを読んでいます…</p> : null
          ) : list.length === 0 ? (
            <p className="ab-notice">このプロジェクトのチャットがありません。AI-DLC を動かしているチャットで答えてください。</p>
          ) : (
            <>
              {list.length > 1 ? (
                <label className="ab-note">
                  送り先のチャット
                  <select value={to ?? ''} onChange={(event) => setTo(event.target.value)}>
                    {list.map((one) => (
                      <option key={one.key} value={one.key}>
                        {chatName(one)}
                        {one.running ? '（進行中）' : ''}
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                <p className="ab-muted">
                  送り先のチャット: {chatName(list[0])}
                  {list[0].running ? '（進行中）' : ''}
                </p>
              )}
              <label className="ab-note">
                チャットへ送る文（あなたの文として送ります。書き足したり、書きかえたりできます）
                <textarea rows={4} maxLength={MAX_REPLY_LENGTH} value={message} onChange={(event) => setMessage(event.target.value)} />
              </label>
              {reply.wordsNeeded && !saysMore(message, reply) ? <p className="ab-muted">何を直してほしいかを、文に書き足してください。</p> : null}
              <div className="ab-foot">
                <Btn type="submit" primary busy={busy} disabled={!complete}>
                  チャットへ送る
                </Btn>
                <Btn onClick={() => setReply(null)}>やめる</Btn>
              </div>
            </>
          )}
        </form>
      ) : null}
      {notice ? (
        <p className={notice.tone === 'ok' ? 'ab-ok' : 'ab-warn'} role={notice.tone === 'ok' ? 'status' : 'alert'}>
          {notice.text}
        </p>
      ) : null}
    </article>
  )
}

/** What the work AI-DLC is on waits for the person to approve, each with a way to answer in their chat. */
export function ApprovalsView({ project, board, chats, send, again, onDocuments, onAnswered }: Props) {
  const [found, setFound] = useState<Approvals | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  // An answer that comes back late, after a newer reading began, is dropped.
  const latest = useRef(0)

  const load = useCallback(async () => {
    const turn = ++latest.current
    setLoading(true)
    setProblem(null)
    try {
      const read = await board.approvals(project)
      if (turn === latest.current) setFound(read)
    } catch (error) {
      if (turn !== latest.current) return
      const refused = failure(error)
      if (refused.code === 'not_found') {
        setFound(null) // a project without AI-DLC's records: nothing waits, and the questions list says so already
      } else {
        // What was read before stays, and with it an answer being written.
        setProblem(refused.message)
      }
    } finally {
      if (turn === latest.current) setLoading(false)
    }
  }, [board, project])

  useEffect(() => {
    void load()
  }, [load, again])

  if (!found && !problem) return null
  const waiting = found?.approvals ?? []

  return (
    <section className="ab-approvals" aria-label="承認待ち">
      <div className="ab-progress-head">
        <h3 className="ab-progress-title">{found ? (waiting.length ? `あなたの承認を待っているものが ${waiting.length} 件あります` : '承認待ちはありません') : '承認待ち'}</h3>
        <Btn busy={loading} onClick={() => void load()}>
          承認待ちを読み直す
        </Btn>
      </div>
      {problem ? (
        <p className="ab-notice" data-tone="error" role="alert">
          {found ? '承認待ちを読み直せませんでした。前に読んだままです。' : '承認待ちを読めませんでした。'}
          {problem}
        </p>
      ) : null}
      {waiting.length ? (
        <div className="ab-cards">
          {waiting.map((approval) => (
            <ApprovalCard key={approvalId(approval)} approval={approval} project={project} chats={chats} send={send} onDocuments={onDocuments} onAnswered={onAnswered} />
          ))}
        </div>
      ) : null}
    </section>
  )
}
