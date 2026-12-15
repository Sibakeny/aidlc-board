import { Btn } from '@kirocrew/app-sdk/ui'
import { useEffect, useId, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { failure } from './api'
import { MAX_REPLY_LENGTH, outcome, saysMore, type Answered, type Reply } from './approvals'
import { chatName, RESUME, type Chat, type Chats, type Send } from './chats'

interface Props {
  project: string
  /** Missing on a dashboard that cannot open a chat from a page. */
  chats: Pick<Chats, 'list' | 'begun' | 'answered' | 'resume'> | null
  /** Missing where the dashboard cannot send for a page, or this app may not. */
  send: Send | undefined
  /** What is answered, for the form's name: `<name>への答え`. */
  name: string
  /** The form's whole name, where what is sent is not an answer. */
  called?: string
  /** The answers to offer, each a button; the first is the one made to stand out. */
  options: Reply[]
  /** What comes before the answers on their row, such as a way to read first. */
  before?: ReactNode
  /** What comes after the answers on their row. */
  after?: ReactNode
  /** None of the answers is made to stand out: what comes before them is the thing to do first. */
  quiet?: boolean
  /** What is answered is a question AI-DLC asked in a chat, which it asks again in a new one. Not so for written answers, or a word to go on. */
  asksAgain?: boolean
  /** What is said once a new chat was asked to go on, where nothing is asked again. */
  resumed?: string
  /** What is said once the message is in the chat. */
  sent: string
  /** An answer went to this chat, or may have: the page shows the chat. */
  onAnswered: Answered
}

/** How tall the message box grows with its message, in pixels; a longer message is scrolled. */
const MAX_BOX_HEIGHT = 280

/** The chat an answer goes to: the person's pick while it is in the list, else the one begun or answered in here, else the one that moved last. */
function target(found: Chat[], current: string | null, begun: string | null): string | null {
  const listed = (key: string | null) => (key !== null && found.some((one) => one.key === key) ? key : null)
  return listed(current) ?? listed(begun) ?? found[0]?.key ?? null
}

/**
 * The answers to something that waits, and the sending of one: the message is written here,
 * read by the person, and sent to one of their chats on the project as their own message.
 */
export function ReplyBox({ project, chats, send, name, called, options, before, after, quiet = false, asksAgain = true, resumed = '続きは「対話」に出ます。', sent, onAnswered }: Props) {
  const hint = useId()
  // The answer being written, when one is.
  const [reply, setReply] = useState<Reply | null>(null)
  const [message, setMessage] = useState('')
  const [list, setList] = useState<Chat[] | null>(null)
  const [to, setTo] = useState<string | null>(null)
  const [notice, setNotice] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  // One reading or sending at a time, and nothing is done for a box no longer on the page.
  const working = useRef(false)
  const alive = useRef(true)
  useEffect(
    () => () => {
      alive.current = false
    },
    [],
  )

  const begin = async (next: Reply) => {
    setReply(next)
    setMessage(next.words)
    setNotice(null)
    if (!chats || working.current) return
    working.current = true
    setBusy(true)
    try {
      const found = await listed()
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

  // The box is as tall as its message, up to a limit: a long message written for the person is not left half out of sight.
  // The page sets the height each time the message changes, so the box has no handle to drag: a height set by hand would be lost at the next letter.
  const box = useRef<HTMLTextAreaElement>(null)
  useLayoutEffect(() => {
    const element = box.current
    if (!element) return
    element.style.height = 'auto'
    // Where nothing can be measured the box keeps the height of its rows.
    if (element.scrollHeight > element.clientHeight) element.style.height = `${Math.min(element.scrollHeight + 2, MAX_BOX_HEIGHT)}px`
  }, [message, list])
  // An answer just chosen: the place to write is the end of the message, which is brought into view.
  const chosen = useRef<Reply | null>(null)
  useEffect(() => {
    const element = box.current
    if (!element || !reply || chosen.current === reply) return
    chosen.current = reply
    element.setSelectionRange(element.value.length, element.value.length)
    element.scrollTop = element.scrollHeight
  }, [reply, list])

  // The chats opened here that the message did not get into: empty, and so none to answer in.
  const empty = useRef(new Set<string>())
  const listed = async () => (await chats!.list(project)).filter((one) => !empty.current.has(one.key))

  const complete = reply !== null && message.trim() !== '' && (!reply.wordsNeeded || saysMore(message, reply))

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!chats || !send || !complete || working.current) return
    working.current = true
    setBusy(true)
    setNotice(null)
    try {
      // Read again just before sending: since the list was read, the chat may have gone or begun a turn.
      const found = await listed()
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
        setNotice(came === 'sent' ? { tone: 'ok', text: sent } : { tone: 'error', text: '送れたかどうかが分かりません。もう一度送る前に、「対話」でチャットを確かめてください。' })
        // The page shows this chat next, to follow the work or to see whether the message arrived.
        onAnswered(chat.key, came)
      }
    } catch (error) {
      if (alive.current) setNotice({ tone: 'error', text: `送れませんでした。${failure(error).message}` })
    } finally {
      working.current = false
      if (alive.current) setBusy(false)
    }
  }

  // No chat of the project is left to answer in: a new one is opened, and AI-DLC is asked there to go on.
  // The answer itself is not sent with it: AI-DLC takes one for the question it asked in the same chat, so it has to ask again first.
  const resume = async (event: FormEvent) => {
    event.preventDefault()
    if (!chats || working.current) return
    working.current = true
    setBusy(true)
    setNotice(null)
    try {
      // Read again just before: a chat may have been opened elsewhere since.
      const found = await listed()
      if (!alive.current) return
      if (found.length > 0) {
        setList(found)
        setTo(target(found, null, chats.begun(project)))
        setNotice({ tone: 'error', text: 'このプロジェクトのチャットが見つかりました。送り先を確かめて、送ってください。' })
        return
      }
      const begun = await chats.resume(project)
      if (begun.how === 'unsent') empty.current.add(begun.key)
      if (!alive.current) return
      if (begun.how === 'unsent') {
        setNotice({ tone: 'error', text: `新しいチャットに文を送れませんでした${begun.reason ? `（${begun.reason}）` : ''}。空のチャットが 1 つ残りました。もう一度押すと、別のチャットで送ります。` })
      } else if (begun.how === 'draft') {
        setNotice({ tone: 'error', text: 'チャットのフォルダが、このプロジェクトと同じか確かめられませんでした。文は送っていません。チャットのフォルダを見てから、送ってください。' })
      } else {
        const came = begun.how === 'unsure' ? 'unsure' : 'sent'
        setReply(null)
        setNotice(
          came === 'sent'
            ? { tone: 'ok', text: `新しいチャットで、続きを頼みました。${asksAgain ? 'AI-DLC がもう一度聞いたら、ここから答えてください。' : resumed}` }
            : { tone: 'error', text: '送れたかどうかが分かりません。「対話」で確かめてください。文が届いていなければ、そのチャットで「/aidlc --resume」と打ってください。' },
        )
        onAnswered(begun.key, came)
      }
    } catch (error) {
      if (alive.current) setNotice({ tone: 'error', text: `新しいチャットを開けませんでした。${failure(error).message}` })
    } finally {
      working.current = false
      if (alive.current) setBusy(false)
    }
  }

  const able = chats !== null && send !== undefined
  const none = list !== null && list.length === 0

  return (
    <>
      <div className="ab-foot">
        {before}
        {able
          ? options.map((one, index) => (
              <Btn key={one.label} primary={index === 0 && !quiet} aria-pressed={reply?.label === one.label} onClick={() => void begin(one)}>
                {one.label}
              </Btn>
            ))
          : null}
        {after}
      </div>
      {able ? null : <p className="ab-muted">この版の Kiro Crew では、ここから答えを送れません。AI-DLC を動かしているチャットで答えてください。</p>}
      {reply && able ? (
        <form className="ab-reply" aria-label={called ?? `${name}への答え`} onSubmit={(event) => void (none ? resume(event) : submit(event))}>
          {list === null ? (
            busy ? <p className="ab-muted">チャットを読んでいます…</p> : null
          ) : list.length === 0 ? (
            <>
              <p>
                このプロジェクトのチャットがありません。先に新しいチャットを開いて、AI-DLC に作業の続きを頼みます。
                {asksAgain ? '答えは、まだ送りません。AI-DLC がそこでもう一度聞いたら、ここから答えてください。' : null}
              </p>
              <p className="ab-muted">あなたの文として送る文: 「{RESUME}」</p>
              <div className="ab-foot">
                <Btn type="submit" primary busy={busy}>
                  新しいチャットで続きを頼む
                </Btn>
                <Btn onClick={() => setReply(null)}>やめる</Btn>
              </div>
            </>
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
              {/* Which chat to pick is said only where there is a pick to make. */}
              {(list.length > 1 && reply.where) || reply.elsewhere ? (
                <p className="ab-muted">
                  {list.length > 1 ? reply.where : null}
                  {reply.elsewhere ? (
                    <>
                      {reply.elsewhere.before}
                      <code className="ab-typed">{reply.elsewhere.typed}</code>
                      {reply.elsewhere.after}
                    </>
                  ) : null}
                </p>
              ) : null}
              <label className="ab-note">
                チャットへ送る文（あなたの文として送ります。書き足したり、書きかえたりできます）
                {/* What is still to be written is said to whoever is in the box, not only shown under it. */}
                <textarea
                  ref={box}
                  rows={4}
                  maxLength={MAX_REPLY_LENGTH}
                  value={message}
                  aria-describedby={reply.wordsNeeded && !saysMore(message, reply) ? hint : undefined}
                  onChange={(event) => setMessage(event.target.value)}
                />
              </label>
              {reply.wordsNeeded && !saysMore(message, reply) ? (
                <p className="ab-muted" id={hint}>
                  {reply.hint ?? '何を直してほしいかを、文に書き足してください。'}
                </p>
              ) : null}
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
    </>
  )
}
