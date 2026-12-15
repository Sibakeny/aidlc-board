import { Btn } from '@kirocrew/app-sdk/ui'
import { useCallback, useEffect, useRef, useState } from 'react'
import { CONTINUE, type Answered } from './approvals'
import type { Chats, Send, Started } from './chats'
import { nextStep, type Known } from './next'
import { ReplyBox } from './ReplyBox'

interface Props {
  project: string
  /** What the page has read of the project. */
  known: Omit<Known, 'running' | 'told' | 'started'>
  /** Missing on a dashboard that cannot open a chat from a page. */
  chats: Pick<Chats, 'list' | 'begun' | 'answered' | 'resume' | 'started'> | null
  /** Missing where the dashboard cannot send for a page, or this app may not. */
  send: Send | undefined
  /** Changes each time the work may have moved on: whether a chat is in a turn is read again then. */
  again: number
  /** The chat the page sent a message to, a new object for each message: a turn has begun there, or may have where the sending is not `sure`. */
  sent: { key: string; sure: boolean } | null
  /** The person wants to see the chat. */
  onChat: () => void
  /** The person asks for everything to be read again, or a turn was seen to end: the records may have changed. */
  onAgain: () => void
  /** The message that asks AI-DLC to go on went to this chat, or may have: the page shows the chat. */
  onAnswered: Answered
}

/** How long after a message from the page the chats are read again, to see that its turn began. */
export const CONFIRM_AFTER = 2500
/** How often the chats are read while a turn goes on, to see it end. */
export const WATCH_EVERY = 5000
/** How long the button that reads again shows that it was pressed: the reading itself may change nothing on the page. */
export const PRESSED_FOR = 800
/** How long a reading of the chats may take. One that takes longer is given up, so that the watch reads again. */
export const READ_WITHIN = 10000

const LATE = Symbol('late')

/** The promise's own end, or a refusal with `LATE` when it has not come in `time`. */
function within<T>(promise: Promise<T>, time: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => reject(LATE), time)
    promise.then(
      (value) => {
        window.clearTimeout(timer)
        resolve(value)
      },
      (error) => {
        window.clearTimeout(timer)
        reject(error)
      },
    )
  })
}

/**
 * The line at the top of the page: whose move it is, and the one thing to do next.
 * Whether AI-DLC is at work is read from the person's chats on the project: one of them in a turn is taken for AI-DLC at work.
 * While a turn goes on the chats are read again every few seconds, and the page reads the records again when the turn has ended.
 */
export function GuideView({ project, known, chats, send, again, sent, onChat, onAgain, onAnswered }: Props) {
  // Whether a chat of the project is in a turn; null while that is not known.
  const [running, setRunning] = useState<boolean | null>(null)
  // A message went from the page to a chat, and the turn it began has not been seen to end.
  const [told, setTold] = useState(false)
  // The chat the page started new work in, while the dashboard still has it.
  const [start, setStart] = useState<Started | null>(null)
  const [pressed, setPressed] = useState(false)
  // The dashboard may hand the page new functions at any drawing: a reading does not start again for that.
  const source = useRef(chats)
  source.current = chats
  const tell = useRef(onAgain)
  tell.current = onAgain
  // An answer that comes back late, after a newer reading began, is dropped.
  const latest = useRef(0)
  // What the reading before this one said: a turn that was going on and is not any more has ended.
  const was = useRef<boolean | null>(null)
  // How many readings are on their way. The watch starts none while one is: a slow answer is then not dropped for a newer reading, time after time.
  const flying = useRef(0)
  // A message just went out, and the reading that looks for its turn has not begun: the chat list does not show the turn yet.
  const confirming = useRef(false)
  const listed = chats !== null
  // A reading that ends after the line is gone is of a project no longer shown: it tells nothing.
  useEffect(
    () => () => {
      latest.current += 1
    },
    [],
  )

  // `ends` says whether a turn seen to have ended makes the page read the records again: not where the page is reading them already.
  const read = useCallback(
    async (ends: boolean) => {
      const from = source.current
      if (!from) return
      const turn = ++latest.current
      flying.current += 1
      let now: boolean | null
      let began: Started | null = null
      try {
        const found = await within(from.list(project), READ_WITHIN)
        now = found.some((one) => one.running)
        const last = from.started(project)
        began = last && found.some((one) => one.key === last.key) ? last : null
      } catch (error) {
        // No answer in time says nothing: the line stays as it is, and the next reading is free to begin.
        if (error === LATE) return
        // Not known: the line then says less, and claims nothing about AI-DLC.
        now = null
      } finally {
        flying.current -= 1
      }
      // A list read before the message's turn can show does not take back what the page said of the message.
      if (turn !== latest.current || confirming.current) return
      const ended = was.current === true && now === false
      was.current = now
      setRunning(now)
      setStart(began)
      if (now !== true) setTold(false)
      if (ended && ends) tell.current()
    },
    [project, listed],
  )

  // The reading as it is now, for what calls it later: a new reading function does not start that again.
  const reading = useRef(read)
  reading.current = read

  // The page reads everything again (`again`): a turn that ended meanwhile needs no second reading.
  useEffect(() => {
    void read(false)
  }, [read, again])

  // A message from the page begins a turn: the chat is taken to be in one at once, and the chats are read a moment later to see it.
  // Where the dashboard could not say whether the message left, nothing is claimed until that reading.
  // It is said once for a message: not again when the dashboard hands the page its chats anew.
  useEffect(() => {
    if (!sent) return
    latest.current += 1 // a reading from before the message says nothing of the turn
    was.current = true
    if (sent.sure) {
      setRunning(true)
      setTold(true)
    }
    confirming.current = true
    const timer = window.setTimeout(() => {
      confirming.current = false
      void reading.current(true)
    }, CONFIRM_AFTER)
    return () => {
      confirming.current = false
      window.clearTimeout(timer)
    }
  }, [sent])

  // While a turn goes on, its end is looked for: nobody has to press a button to see that it is their move.
  useEffect(() => {
    if (running !== true) return
    const timer = window.setInterval(() => {
      if (document.visibilityState !== 'hidden' && flying.current === 0) void read(true)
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

  useEffect(() => {
    if (!pressed) return
    const timer = window.setTimeout(() => setPressed(false), PRESSED_FOR)
    return () => window.clearTimeout(timer)
  }, [pressed])

  // One more piece of work than there was at the start: AI-DLC has written its record, and the page tells of the work itself.
  const started = start !== null && known.records !== null && known.records.length <= start.works
  const next = nextStep({ ...known, running, told, started })
  if (!next) return null
  const toChat = next.leads.includes('chat')
  const toAsk = next.leads.includes('continue')
  // Asking AI-DLC to go on is a message to a chat: where the page cannot send one, the chat is the way.
  const asks = toAsk && chats !== null && send !== undefined
  // On the person's move the way to the chat is the button that stands out: the chat is to be looked at first, or is the only way to ask.
  const chat = (
    <Btn primary={next.turn === 'you'} onClick={onChat}>
      対話を見る
    </Btn>
  )
  const reread = (
    <Btn
      busy={pressed}
      onClick={() => {
        setPressed(true)
        onAgain()
      }}
    >
      読み直す
    </Btn>
  )

  return (
    <section className="ab-guide" aria-label="次にすること" data-turn={next.turn}>
      {/* Shown here, and said with the line below: see the words kept out of sight there. */}
      <span className="ab-guide-mark" aria-hidden="true" data-live={next.turn === 'aidlc' && running === true ? '' : undefined}>
        {next.mark}
      </span>
      {/* Whose move it is changes without the person doing anything: the change is said, not only shown, and with it whose move it now is. */}
      <div className="ab-guide-text" role="status">
        <span className="ab-hidden">{next.mark}。</span>
        <h2 className="ab-guide-title">{next.title}</h2>
        <p>{next.detail}</p>
      </div>
      {/* The buttons that do the next thing come first, the one that reads again last, at every width. */}
      {asks ? (
        <div className="ab-guide-ask">
          <ReplyBox
            project={project}
            chats={chats}
            send={send}
            name="AI-DLC の続き"
            called="AI-DLC に続きを頼む文"
            options={[CONTINUE]}
            asksAgain={false}
            before={toChat ? chat : null}
            after={reread}
            quiet={toChat}
            sent="AI-DLC に頼みました。続きは「対話」に出ます。"
            onAnswered={onAnswered}
          />
        </div>
      ) : (
        <div className="ab-guide-foot">
          {toChat || toAsk ? chat : null}
          {reread}
        </div>
      )}
    </section>
  )
}
