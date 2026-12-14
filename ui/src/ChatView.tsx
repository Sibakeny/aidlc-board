import type { ChatEmbedProps } from '@kirocrew/app-sdk'
import { Btn } from '@kirocrew/app-sdk/ui'
import { useCallback, useEffect, useRef, useState, type ComponentType } from 'react'
import { failure } from './api'
import { chatName as name, type Chat, type Chats } from './chats'

interface Props {
  project: string
  /** Missing on a dashboard that cannot open a chat from a page. */
  chats: Pick<Chats, 'list' | 'begun' | 'open'> | null
  /** The dashboard's chat embed; missing on an older dashboard. */
  Embed: ComponentType<ChatEmbedProps> | undefined
  /** Whether this view is the one on show. The list is read each time it comes to the front. */
  shown: boolean
  /** The chat the page sent a message to, a new object for each message: the list is read again, and that chat is the one shown. */
  sent?: { key: string } | null
  /** A turn of the chat on show ended: what the project's records say may have changed. */
  onTurnEnd?: () => void
}

// A file sent from the embed needs an upload grant this app does not ask for.
const HIDE = ['attach'] as const

/**
 * The chat to show after a reading. The one on show stays while it is in the list, so a
 * message being written is not taken away because another chat moved. A chat the page sent
 * a message to since the last reading comes first, then one begun from this page since
 * then; with nothing on show, the one begun here, or else the one that moved last.
 */
export function chosen(found: Chat[], current: string | null, begun: string | null, begunBefore: string | null | undefined, went: string | null = null): string | null {
  const listed = (key: string | null) => (key !== null && found.some((one) => one.key === key) ? key : null)
  const fresh = listed(went) ?? (begun !== begunBefore ? listed(begun) : null)
  return fresh ?? listed(current) ?? listed(begun) ?? found[0]?.key ?? null
}

/** The person's chats on the project, and the chosen one drawn by the dashboard's own chat embed. */
export function ChatView({ project, chats, Embed, shown, sent = null, onTurnEnd }: Props) {
  const [list, setList] = useState<Chat[] | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  // The chat on show: picked by the person, or chosen at a reading.
  const [picked, setPicked] = useState<string | null>(null)
  // An answer that comes back late, after a newer reading began, is dropped.
  const latest = useRef(0)
  // The chat this page had begun on the project at the last reading; undefined before the first.
  const begunBefore = useRef<string | null | undefined>(undefined)
  // The chat a message went to that no reading has shown yet. It waits for a reading that works.
  const went = useRef<string | null>(null)
  // The chats the dashboard said it no longer has: each makes one reading, not one after another.
  const gone = useRef(new Set<string>())

  // The dashboard may hand the page a new launcher at any render: a reading does not start again for that.
  const source = useRef(chats)
  source.current = chats
  const able = chats !== null && Embed !== undefined

  const load = useCallback(async () => {
    const from = source.current
    if (!from || !able) return
    const turn = ++latest.current
    setLoading(true)
    setNotice(null)
    try {
      const found = await from.list(project)
      if (turn !== latest.current) return
      const begun = from.begun(project)
      const before = begunBefore.current
      begunBefore.current = begun
      const to = went.current
      went.current = null
      setList(found)
      setPicked((current) => chosen(found, current, begun, before, to))
    } catch (error) {
      if (turn !== latest.current) return
      // The list read before stays, and with it the chat on show and what is being written in it.
      setNotice(failure(error).message)
    } finally {
      if (turn === latest.current) setLoading(false)
    }
  }, [project, able])

  // Before the reading below, so that reading shows the chat.
  useEffect(() => {
    if (sent) went.current = sent.key
  }, [sent])

  useEffect(() => {
    if (shown) void load()
  }, [shown, load, sent])

  const chat = list?.find((one) => one.key === picked)

  // Whether the shown chat was running at its last read. A turn that starts or ends changes
  // what the chat waits for, so the list is read again then.
  const ran = useRef<{ key: string; running: boolean } | null>(null)
  const read = ({ running }: { running: boolean }) => {
    if (!chat) return
    const before = ran.current?.key === chat.key ? ran.current.running : chat.running
    ran.current = { key: chat.key, running }
    if (before !== running) void load()
    if (before && !running) onTurnEnd?.()
  }
  // A chat closed somewhere else: read the list, which no longer has it, so nothing is sent to it from here.
  const told = ({ state }: { state: string }) => {
    if (!chat || state !== 'gone' || gone.current.has(chat.key)) return
    gone.current.add(chat.key)
    void load()
  }

  if (!chats || !Embed) {
    return <p className="ab-notice">この版の Kiro Crew では、チャットをここに出せません。Kiro Crew のチャットのページで見てください。</p>
  }

  return (
    <>
      <div className="ab-bar">
        <span className="ab-grow" role="status">
          {list ? `チャット ${list.length} 件` : notice ? '' : '読み込んでいます…'}
        </span>
        {list && list.length > 1 && chat ? (
          <select aria-label="見るチャット" value={chat.key} onChange={(event) => setPicked(event.target.value)}>
            {list.map((one) => (
              <option key={one.key} value={one.key}>
                {name(one)}
                {one.running ? '（進行中）' : ''}
              </option>
            ))}
          </select>
        ) : null}
        {chat ? <Btn onClick={() => chats.open(chat.key)}>チャットのページで開く</Btn> : null}
        <Btn busy={loading} onClick={() => void load()}>
          チャットを読み直す
        </Btn>
      </div>
      {notice ? (
        <p className="ab-notice" data-tone="error" role="alert">
          {list ? 'チャットの一覧を読み直せませんでした。前に読んだ一覧のままです。' : 'チャットの一覧を読めませんでした。'}
          {notice}
        </p>
      ) : null}
      {list && list.length === 0 ? (
        <p className="ab-notice">このプロジェクトのチャットは、まだありません。上の「作りたいもの」から始めると、ここに出ます。</p>
      ) : null}
      {chat?.elsewhere ? (
        <p className="ab-warn">このチャットは、ここには出ないカードで止まっています。「チャットのページで開く」を押して、そこで答えてください。</p>
      ) : null}
      {chat ? (
        <section className="ab-chat" aria-label={name(chat)}>
          <Embed key={chat.key} slotKey={chat.key} startAtBottom hide={HIDE} composerMaxHeight={160} onRead={read} onStatus={told} />
        </section>
      ) : null}
    </>
  )
}
