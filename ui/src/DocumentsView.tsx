import { Badge, Btn, MarkdownRenderer } from '@kirocrew/app-sdk/ui'
import { useCallback, useEffect, useRef, useState } from 'react'
import { failure, type Board } from './api'
import type { DocumentFile, DocumentList, DocumentText } from './types'
import { phaseName, stageName } from './words'

interface Props {
  project: string
  board: Board
}

type Work = { space: string; intent: string }

// What a file is, when it is not a stage's own output.
const KINDS: Record<DocumentFile['kind'], string> = { document: '', review: 'レビュー', questions: '質問', memory: 'メモ' }

const key = (work: Work) => `${work.space}/${work.intent}`

/** Where a document sits in its work, in the page's words. */
function where(file: Pick<DocumentFile, 'phase' | 'unit' | 'stage' | 'folder'>): string {
  return [phaseName(file.phase), file.unit, file.stage ? stageName(file.stage) : '', file.folder].filter(Boolean).join(' › ')
}

/** The documents of a piece of work on the left, the chosen one drawn on the right. */
export function DocumentsView({ project, board }: Props) {
  const [list, setList] = useState<DocumentList | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  // Question files have their own form and a stage's diary is AI-DLC's own: both stay out of the list until asked for.
  const [everything, setEverything] = useState(false)
  // The open document is one of a project: on another project it is not open, from the first moment on.
  const [open, setOpen] = useState<{ project: string; path: string } | null>(null)
  const path = open?.project === project ? open.path : null
  const [round, setRound] = useState(0)
  const [text, setText] = useState<DocumentText | null>(null)
  const [unread, setUnread] = useState<string | null>(null)
  // An answer that comes back late, for a list or a document no longer asked for, is dropped.
  const latest = useRef(0)
  const latestRead = useRef(0)

  const load = useCallback(
    async (work?: Work) => {
      const turn = ++latest.current
      setLoading(true)
      setNotice(null)
      try {
        let found: DocumentList
        try {
          found = await board.documents(project, work)
        } catch (error) {
          // The work that was shown may be gone: fall back to the one AI-DLC is on.
          if (!work || failure(error).code !== 'not_found') throw error
          found = await board.documents(project)
        }
        if (turn !== latest.current) return
        setList(found)
        setOpen((current) => (current?.project === project && found.documents.some((file) => file.path === current.path) ? current : null))
      } catch (error) {
        if (turn !== latest.current) return
        const problem = failure(error)
        setList(null)
        setOpen(null)
        setNotice(problem.code === 'not_found' ? 'このプロジェクトには AI-DLC の記録（aidlc フォルダ）がまだありません。' : problem.message)
      } finally {
        if (turn === latest.current) setLoading(false)
      }
    },
    [board, project],
  )

  useEffect(() => {
    setList(null)
    void load()
  }, [load])

  useEffect(() => {
    const turn = ++latestRead.current
    setText(null)
    setUnread(null)
    if (!path) return
    board.document(project, path).then(
      (read) => {
        if (turn === latestRead.current) setText(read)
      },
      (error) => {
        if (turn !== latestRead.current) return
        const problem = failure(error)
        setUnread(problem.code === 'not_found' ? 'この文書は見つかりませんでした。一覧を読み直してください。' : problem.message)
      },
    )
  }, [board, project, path, round])

  const shown = list && list.intent ? { space: list.space, intent: list.intent } : undefined
  const again = () => {
    void load(shown)
    setRound((before) => before + 1)
  }
  const pick = (value: string) => {
    const work = list?.records.find((record) => key(record) === value)
    if (work) void load({ space: work.space, intent: work.intent })
  }

  const visible = (list?.documents ?? []).filter((file) => everything || file.kind === 'document' || file.kind === 'review')
  const held = (list?.documents.length ?? 0) - visible.length

  return (
    <>
      <div className="ab-bar">
        <span className="ab-grow" role="status">
          {list ? `文書 ${visible.length} 件` : notice ? '' : '読み込んでいます…'}
        </span>
        {list && list.records.length > 1 && shown ? (
          <select aria-label="文書を見る作業" value={key(shown)} onChange={(event) => pick(event.target.value)}>
            {list.records.map((record) => (
              <option key={key(record)} value={key(record)}>
                {record.intent}
                {record.active ? '（今の作業）' : ''}
              </option>
            ))}
          </select>
        ) : null}
        <label className="ab-check">
          <input type="checkbox" checked={everything} onChange={(event) => setEverything(event.target.checked)} />
          質問とメモも出す
        </label>
        <Btn busy={loading} onClick={again}>
          一覧を読み直す
        </Btn>
      </div>
      {notice ? (
        <p className="ab-notice" data-tone="error" role="alert">
          {notice}
        </p>
      ) : null}
      {list && list.records.length === 0 ? <p className="ab-notice">AI-DLC の作業がまだありません。作業が始まると、その文書がここに並びます。</p> : null}
      {list && list.records.length > 0 && visible.length === 0 ? (
        <p className="ab-notice">
          この作業の文書は、まだありません。{held > 0 ? `質問とメモは ${held} 件あります。` : ''}
        </p>
      ) : null}
      {list?.cut ? <p className="ab-notice">文書が多いので、はじめの {list.documents.length} 件だけを並べています。</p> : null}
      {visible.length > 0 ? (
        <div className="ab-layout">
          <nav className="ab-files" aria-label="文書の一覧">
            {visible.map((file, index) => (
              <Row key={file.path} file={file} before={visible[index - 1]} current={file.path === path} onOpen={(next) => setOpen({ project, path: next })} />
            ))}
          </nav>
          <article className="ab-card ab-doc" aria-label={text ? text.title || text.name : '文書の中身'}>
            {path === null ? <p className="ab-muted">一覧から文書を選ぶと、ここに出ます。</p> : null}
            {path !== null && unread ? (
              <p className="ab-warn" role="alert">
                {unread}
              </p>
            ) : null}
            {path !== null && !unread && text === null ? <p className="ab-muted">読み込んでいます…</p> : null}
            {text ? (
              <>
                <header className="ab-doc-head">
                  <p>{where(text)}</p>
                  <p className="ab-path">aidlc/{text.path}</p>
                </header>
                {text.text.trim() ? <MarkdownRenderer content={text.text} readOnlyCode /> : <p className="ab-muted">この文書は空です。</p>}
              </>
            ) : null}
          </article>
        </div>
      ) : null}
    </>
  )
}

/** One document in the list, under the heading of its phase and of its unit and stage when those change. */
function Row({ file, before, current, onOpen }: { file: DocumentFile; before: DocumentFile | undefined; current: boolean; onOpen: (path: string) => void }) {
  const stage = [file.unit, file.stage ? stageName(file.stage) : ''].filter(Boolean).join(' / ') || 'そのほか'
  const newPhase = !before || before.phase !== file.phase
  const newStage = newPhase || before.unit !== file.unit || before.stage !== file.stage
  return (
    <>
      {newPhase ? <div className="ab-group">{phaseName(file.phase)}</div> : null}
      {newStage ? <div className="ab-subgroup">{stage}</div> : null}
      <button type="button" className="ab-file" aria-current={current} onClick={() => onOpen(file.path)}>
        <span className="ab-file-name">
          {file.title || file.name}
          <span className="ab-file-sub">{[file.folder, `${file.name}.md`].filter(Boolean).join('/')}</span>
        </span>
        {KINDS[file.kind] ? <Badge variant="muted">{KINDS[file.kind]}</Badge> : null}
      </button>
    </>
  )
}
