import { Btn } from '@kirocrew/app-sdk/ui'
import { useCallback, useEffect, useRef, useState } from 'react'
import { CONTINUE } from './approvals'
import type { Chats, Send } from './chats'
import { nextStep, type Known } from './next'
import { ReplyBox } from './ReplyBox'

interface Props {
  project: string
  /** What the page has read of the project. */
  known: Omit<Known, 'running'>
  /** Missing on a dashboard that cannot open a chat from a page. */
  chats: Pick<Chats, 'list' | 'begun' | 'answered'> | null
  /** Missing where the dashboard cannot send for a page, or this app may not. */
  send: Send | undefined
  /** Changes each time the work may have moved on: whether a chat is in a turn is read again then. */
  again: number
  /** The chat the page sent a message to, a new object for each message: a turn has begun there. */
  sent: { key: string } | null
  /** The person wants to see the chat. */
  onChat: () => void
  /** The person asks for everything to be read again, or a turn was seen to end: the records may have changed. */
  onAgain: () => void
  /** The message that asks AI-DLC to go on went to this chat, or may have: the page shows the chat. */
  onAnswered: (key: string) => void
}

/** How long after a message from the page the chats are read again, to see that its turn began. */
export const CONFIRM_AFTER = 2500
/** How often the chats are read while a turn goes on, to see it end. */
export const WATCH_EVERY = 5000

/**
 * The line at the top of the page: whose move it is, and the one thing to do next.
 * Whether AI-DLC is at work is read from the person's chats on the project: one of them in a turn is taken for AI-DLC at work.
 * While a turn goes on the chats are read again every few seconds, and the page reads the records again when the turn has ended.
 */
export function GuideView({ project, known, chats, send, again, sent, onChat, onAgain, onAnswered }: Props) {
  // Whether a chat of the project is in a turn; null while that is not known.
  const [running, setRunning] = useState<boolean | null>(null)
  // The dashboard may hand the page new functions at any drawing: a reading does not start again for that.
  const source = useRef(chats)
  source.current = chats
  const tell = useRef(onAgain)
  tell.current = onAgain
  // An answer that comes back late, after a newer reading began, is dropped.
  const latest = useRef(0)
  // What the reading before this one said: a turn that was going on and is not any more has ended.
  const was = useRef<boolean | null>(null)
  const listed = chats !== null
  // A reading that ends after the line is gone is of a project no longer shown: it tells nothing.
  useEffect(
    () => () => {
      latest.current += 1
    },
    [],
  )

  const read = useCallback(async () => {
    const from = source.current
    if (!from) return
    const turn = ++latest.current
    let now: boolean | null
    try {
      now = (await from.list(project)).some((one) => one.running)
    } catch {
      // Not known: the line then says less, and claims nothing about AI-DLC.
      now = null
    }
    if (turn !== latest.current) return
    const ended = was.current === true && now === false
    was.current = now
    setRunning(now)
    if (ended) tell.current()
  }, [project, listed])

  useEffect(() => {
    void read()
  }, [read, again])

  // A message from the page begins a turn: the chat is taken to be in one at once, and the chats are read a moment later to see it.
  useEffect(() => {
    if (!sent) return
    latest.current += 1 // a reading from before the message says nothing of the turn
    was.current = true
    setRunning(true)
    const timer = window.setTimeout(() => void read(), CONFIRM_AFTER)
    return () => window.clearTimeout(timer)
  }, [sent, read])

  // While a turn goes on, its end is looked for: nobody has to press a button to see that it is their move.
  useEffect(() => {
    if (running !== true) return
    const timer = window.setInterval(() => {
      if (document.visibilityState !== 'hidden') void read()
    }, WATCH_EVERY)
    return () => window.clearInterval(timer)
  }, [running, read])

  // A person who comes back to the page sees it as it is now, not as they left it.
  useEffect(() => {
    const back = () => {
      if (document.visibilityState === 'visible') tell.current()
    }
    document.addEventListener('visibilitychange', back)
    return () => document.removeEventListener('visibilitychange', back)
  }, [])

  const next = nextStep({ ...known, running })
  if (!next) return null
  const toChat = next.leads.includes('chat')
  // Asking AI-DLC to go on is a message to a chat: where the page cannot send one, the chat is the way.
  const asks = next.leads.includes('continue') && chats !== null && send !== undefined
  const chat = <Btn onClick={onChat}>対話を見る</Btn>

  return (
    <section className="ab-guide" aria-label="次にすること" data-turn={next.turn}>
      <span className="ab-guide-mark" data-live={next.turn === 'aidlc' && running === true ? '' : undefined}>
        {next.mark}
      </span>
      {/* Whose move it is changes without the person doing anything: the change is said, not only shown. */}
      <div className="ab-guide-text" role="status">
        <h2 className="ab-guide-title">{next.title}</h2>
        <p>{next.detail}</p>
      </div>
      <div className="ab-guide-foot">
        {(toChat || next.leads.includes('continue')) && !asks ? chat : null}
        <Btn onClick={onAgain}>読み直す</Btn>
      </div>
      {asks ? (
        <div className="ab-guide-ask">
          <ReplyBox
            project={project}
            chats={chats}
            send={send}
            name="AI-DLC の続き"
            called="AI-DLC に続きを頼む文"
            options={[CONTINUE]}
            before={toChat ? chat : null}
            sent="AI-DLC に頼みました。続きは「対話」に出ます。"
            onAnswered={onAnswered}
          />
        </div>
      ) : null}
    </section>
  )
}
