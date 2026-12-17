import { Btn } from '@kirocrew/app-sdk/ui'
import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { failure } from './api'
import { MAX_WISH_LENGTH, namedScope, type Begun, type Chats } from './chats'

interface Props {
  project: string
  chats: Pick<Chats, 'begin'>
  /** The scope the project has chosen; null or missing when none is chosen or it could not be read. */
  scope?: string | null
  /** How many pieces of work the project has; null or missing when that is not known. */
  works?: number | null
  /** What the work in hand was begun with, as its record says; null or missing when no work is in hand. */
  inHand?: string | null
  /** The wish went to this chat, or may have, and the page is still here to show it. */
  onBegun?: (key: string) => void
}

const REFUSALS: Record<string, string> = {
  not_a_directory: 'このプロジェクトのフォルダが見つかりません。',
  sensitive_path: 'このフォルダではチャットを開けません。',
  workspace_overlaps_data_home: 'このフォルダではチャットを開けません。',
}

/**
 * Write what you want to build; it goes to a new chat on the project, where AI-DLC starts. The page stays.
 * Once work is begun its wish is shown in the place of the box: an empty box would read as if nothing had been written.
 * Another piece of work can still be begun, from a button under it.
 */
export function StartPanel({ project, chats, scope = null, works = null, inHand = null, onBegun }: Props) {
  const field = useId()
  const [wish, setWish] = useState('')
  const [sending, setSending] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const [went, setWent] = useState<Begun | null>(null)
  // The wish that just went to a chat, until AI-DLC's record of the work says it itself. With work in hand it is not kept:
  // AI-DLC asks first whether the words are part of that work, and the work in hand stays what it is unless the person says no.
  const [told, setTold] = useState<string | null>(null)
  // The person asked for the box though work is begun.
  const [anew, setAnew] = useState(false)
  // They gave it up again: the place in the page goes back to the button they came from.
  const [left, setLeft] = useState(false)
  const card = useRef<HTMLElement>(null)
  useEffect(() => {
    // The button pressed is gone with the box. Its place goes to what came instead, and not to a button that begins yet another work.
    if (went?.how === 'sent' && document.activeElement === document.body) card.current?.focus({ preventScroll: true })
  }, [went])
  useEffect(() => {
    setTold(null)
    setLeft(false)
    setWent((before) => (before?.how === 'sent' ? null : before))
  }, [inHand])
  const begun = told ?? inHand
  // What is half written is never put out of sight.
  const boxed = begun === null || anew || wish !== ''
  const ready = wish.trim() !== '' && !sending
  const plan = namedScope(scope)

  const begin = async (event: FormEvent) => {
    event.preventDefault()
    if (!ready) return
    setSending(true)
    setProblem(null)
    setWent(null)
    try {
      const came = await chats.begin(project, wish, plan, works)
      setWent(came)
      // Only a wish known to be in the chat leaves the box: of any other, nothing is lost.
      if (came.how === 'sent') {
        setTold(inHand === null ? wish.trim() : null)
        setWish('')
        setAnew(false)
        setLeft(false)
      }
      if (came.how === 'sent' || came.how === 'unsure') onBegun?.(came.key)
    } catch (error) {
      const refused = failure(error)
      setProblem(REFUSALS[refused.code] ?? refused.message)
    } finally {
      setSending(false)
    }
  }

  return (
    <>
      {begun !== null ? (
        <section ref={card} tabIndex={-1} className="ab-start" aria-label="始めた作業の「作りたいもの」">
          <h3 className="ab-section-name">作りたいもの{told === null && begun ? '（AI-DLC の記録から）' : ''}</h3>
          <p className="ab-wish">{begun || '記録に書かれていません。'}</p>
          {went?.how === 'sent' ? (
            <p className="ab-ok" role="status">
              {told !== null
                ? '始めました。AI-DLC の動きは「対話」に出ます。質問ができたら「質問」で答えます。'
                : '送りました。AI-DLC が、今の作業の一部か、別の作業かを聞いたら、「対話」で「別の作業」と答えてください。そこで新しい作業になります。'}
            </p>
          ) : null}
          {boxed ? null : (
            <div className="ab-foot">
              <Btn autoFocus={left} onClick={() => setAnew(true)}>別の作業を新しく始める</Btn>
            </div>
          )}
        </section>
      ) : null}
      {boxed ? (
        <form className="ab-start" aria-label="作りたいものから始める" onSubmit={begin}>
          <label htmlFor={field}>{begun === null ? '作りたいもの' : '新しく作りたいもの'}</label>
          <textarea
            id={field}
            autoFocus={anew}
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
            {begun !== null ? (
              <Btn
                disabled={sending}
                onClick={() => {
                  setAnew(false)
                  setLeft(true)
                  setWish('')
                  setProblem(null)
                  setWent(null)
                }}
              >
                やめる
              </Btn>
            ) : null}
            <span className="ab-muted">
              このプロジェクトの新しいチャットに送ります。{plan ? `「スコープは ${plan}」と、` : ''}「質問には、質問ファイルに書いて答える」と添えます。質問には、この画面の「質問」で答えます。
              {plan ? '' : 'スコープは添えません。AI-DLC が進め方を提案して、チャットで聞きます。'}
              {begun === null ? '' : '今の作業があるので、AI-DLC は先に、その一部か、別の作業かを聞きます。'}
            </span>
          </div>
          {problem ? (
            <p className="ab-warn" role="alert">
              チャットを開けませんでした。{problem}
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
      ) : null}
    </>
  )
}
