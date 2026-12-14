import type { ChatEmbedProps } from '@kirocrew/app-sdk'
import { Btn } from '@kirocrew/app-sdk/ui'
import { useCallback, useEffect, useRef, useState, type ComponentType } from 'react'
import { failure } from './api'
import type { Chat, Chats } from './chats'

interface Props {
  project: string
  /** Missing on a dashboard that cannot open a chat from a page. */
  chats: Chats | null
  /** The dashboard's chat embed; missing on an older dashboard. */
  Embed: ComponentType<ChatEmbedProps> | undefined
  /** Whether this view is the one on show. The list is read each time it comes to the front. */
  shown: boolean
}

// A file sent from the embed needs an upload grant this app does not ask for.
const HIDE = ['attach'] as const

const name = (chat: Chat) => chat.title || '無題のチャット'

/** The person's chats on the project, and the chosen one drawn by the dashboard's own chat embed. */
export function ChatView({ project, chats, Embed, shown }: Props) {
  const [list, setList] = useState<Chat[] | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [picked, setPicked] = useState<string | null>(null)
  // An answer that comes back late, after a newer reading began, is dropped.
  const latest = useRef(0)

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
      setList(found)
    } catch (error) {
      if (turn !== latest.current) return
      setList(null)
      setNotice(`チャットの一覧を読めませんでした。${failure(error).message}`)
    } finally {
      if (turn === latest.current) setLoading(false)
    }
  }, [project, able])

  useEffect(() => {
    if (shown) void load()
  }, [shown, load])

  // The chat picked here; or the one this page began on the project; or the one that moved last.
  const begun = chats?.begun(project) ?? null
  const chat = list?.find((one) => one.key === picked) ?? list?.find((one) => one.key === begun) ?? list?.[0]

  // Whether the shown chat was running at its last read. A turn that starts or ends changes
  // what the chat waits for, so the list is read again then.
  const ran = useRef<{ key: string; running: boolean } | null>(null)
  const read = ({ running }: { running: boolean }) => {
    if (!chat) return
    const before = ran.current?.key === chat.key ? ran.current.running : chat.running
    ran.current = { key: chat.key, running }
    if (before !== running) void load()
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
          {notice}
        </p>
      ) : null}
      {list && list.length === 0 ? (
        <p className="ab-notice">このプロジェクトのチャットは、まだありません。上の「作りたいもの」から始めると、ここに出ます。</p>
      ) : null}
      {chat?.elsewhere ? (
        <p className="ab-warn">このチャットは、ここには出ない問いで止まっています。「チャットのページで開く」を押して、そこで答えてください。</p>
      ) : null}
      {chat ? (
        <section className="ab-chat" aria-label={name(chat)}>
          <Embed key={chat.key} slotKey={chat.key} startAtBottom hide={HIDE} composerMaxHeight={160} onRead={read} />
        </section>
      ) : null}
    </>
  )
}
