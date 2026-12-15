import { Btn } from '@kirocrew/app-sdk/ui'
import { useId, useState, type FormEvent } from 'react'
import { failure } from './api'
import { MAX_WISH_LENGTH, namedScope, type Begun, type Chats } from './chats'

interface Props {
  project: string
  chats: Pick<Chats, 'begin'>
  /** The scope the project has chosen; null or missing when none is chosen or it could not be read. */
  scope?: string | null
  /** How many pieces of work the project has; null or missing when that is not known. */
  works?: number | null
  /** The wish went to this chat, or may have, and the page is still here to show it. */
  onBegun?: (key: string) => void
}

const REFUSALS: Record<string, string> = {
  not_a_directory: 'このプロジェクトのフォルダが見つかりません。',
  sensitive_path: 'このフォルダではチャットを開けません。',
  workspace_overlaps_data_home: 'このフォルダではチャットを開けません。',
}

/** Write what you want to build; it goes to a new chat on the project, where AI-DLC starts. The page stays. */
export function StartPanel({ project, chats, scope = null, works = null, onBegun }: Props) {
  const field = useId()
  const [wish, setWish] = useState('')
  const [sending, setSending] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const [went, setWent] = useState<Begun | null>(null)
  const ready = wish.trim() !== '' && !sending
  const plan = namedScope(scope)

  const begin = async (event: FormEvent) => {
    event.preventDefault()
    if (!ready) return
    setSending(true)
    setProblem(null)
    setWent(null)
    try {
      const begun = await chats.begin(project, wish, plan, works)
      setWent(begun)
      // Only a wish known to be in the chat leaves the box: of any other, nothing is lost.
      if (begun.how === 'sent') setWish('')
      if (begun.how === 'sent' || begun.how === 'unsure') onBegun?.(begun.key)
    } catch (error) {
      const refused = failure(error)
      setProblem(REFUSALS[refused.code] ?? refused.message)
    } finally {
      setSending(false)
    }
  }

  return (
    <form className="ab-start" aria-label="作りたいものから始める" onSubmit={begin}>
      <label htmlFor={field}>作りたいもの</label>
      <textarea
        id={field}
        rows={3}
        maxLength={MAX_WISH_LENGTH}
        value={wish}
        placeholder="例: 社内の備品を予約できる小さな Web アプリ"
        onChange={(event) => setWish(event.target.value)}
      />
      <div className="ab-foot">
        <Btn primary type="submit" busy={sending} disabled={wish.trim() === ''}>
          AI-DLC を始める
        </Btn>
        <span className="ab-muted">
          このプロジェクトの新しいチャットに送ります。{plan ? `「スコープは ${plan}」と、` : ''}「質問には、質問ファイルに書いて答える」と添えます。質問には、この画面の「質問」で答えます。
          {plan ? '' : 'スコープは添えません。AI-DLC が進め方を提案して、チャットで聞きます。'}
        </span>
      </div>
      {problem ? (
        <p className="ab-warn" role="alert">
          チャットを開けませんでした。{problem}
        </p>
      ) : null}
      {went?.how === 'sent' ? (
        <p className="ab-notice" role="status">
          始めました。AI-DLC の動きは「対話」に出ます。質問ができたら「質問」で答えます。
        </p>
      ) : null}
      {went?.how === 'unsure' ? (
        <p className="ab-warn" role="alert">
          文が届いたか確かめられませんでした。「対話」で確かめてください。届いていれば、もう一度送らないでください。
        </p>
      ) : null}
      {went?.how === 'unsent' ? (
        <p className="ab-warn" role="alert">
          チャットに文を送れませんでした。{went.reason ? `${went.reason} ` : ''}空のチャットが 1 つ残りました。もう一度押すと、新しいチャットで送ります。
        </p>
      ) : null}
      {went?.how === 'draft' ? (
        <p className="ab-warn" role="alert">
          チャットのフォルダが、このプロジェクトと同じか確かめられませんでした。文は送っていません。チャットのフォルダを見てから、送ってください。
        </p>
      ) : null}
    </form>
  )
}
