import { Btn } from '@kirocrew/app-sdk/ui'
import { useId, useState, type FormEvent } from 'react'
import { failure } from './api'
import { MAX_WISH_LENGTH, type Chats } from './chats'

interface Props {
  project: string
  chats: Pick<Chats, 'begin'>
}

const REFUSALS: Record<string, string> = {
  not_a_directory: 'このプロジェクトのフォルダが見つかりません。',
  sensitive_path: 'このフォルダではチャットを開けません。',
  workspace_overlaps_data_home: 'このフォルダではチャットを開けません。',
}

/** Write what you want to build; it goes to a new chat on the project, where AI-DLC starts. */
export function StartPanel({ project, chats }: Props) {
  const field = useId()
  const [wish, setWish] = useState('')
  const [sending, setSending] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const [draft, setDraft] = useState(false)
  const ready = wish.trim() !== '' && !sending

  const begin = async (event: FormEvent) => {
    event.preventDefault()
    if (!ready) return
    setSending(true)
    setProblem(null)
    setDraft(false)
    try {
      // The words stay in the box. When the dashboard opens the chat this page
      // goes away; when it does not (a hidden page), nothing is lost.
      if ((await chats.begin(project, wish)) === 'draft') setDraft(true)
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
          チャットで始める
        </Btn>
        <span className="ab-muted">このプロジェクトの新しいチャットに送ります。続きは AI-DLC が質問します。</span>
      </div>
      {problem ? (
        <p className="ab-warn" role="alert">
          チャットを開けませんでした。{problem}
        </p>
      ) : null}
      {draft ? (
        <p className="ab-warn" role="alert">
          チャットのフォルダが、このプロジェクトと同じか確かめられませんでした。文は送っていません。チャットのフォルダを見てから、送ってください。
        </p>
      ) : null}
    </form>
  )
}
