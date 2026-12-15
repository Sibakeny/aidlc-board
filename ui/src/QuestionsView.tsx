import { Badge, Btn } from '@kirocrew/app-sdk/ui'
import { useCallback, useEffect, useRef, useState } from 'react'
import { failure, type Board } from './api'
import { QuestionCard } from './QuestionCard'
import type { Choice, FileSummary, QuestionFile } from './types'

interface Props {
  project: string
  board: Board
  /** Changes each time the work may have moved on: the questions are read again then. */
  again?: number
  /** The file another part of the page asks to see, a new object for each asking. */
  open?: { path: string } | null
  /** How many questions have no answer, each time that changes. */
  onCount?: (unanswered: number) => void
  /** An answer was written into a file: what waits for the person may have changed. */
  onSaved?: () => void
  /** The stage in hand, by the page's name for it, once every question of it has its answer and AI-DLC has yet to be told so. */
  ready?: string | null
  /** The person wants to go to where AI-DLC is told. */
  onTell?: () => void
}

/** The project's question files on the left, the chosen file's questions as cards on the right. */
export function QuestionsView({ project, board, again = 0, open = null, onCount, onSaved, ready = null, onTell }: Props) {
  const [files, setFiles] = useState<FileSummary[] | null>(null)
  const [path, setPath] = useState<string | null>(null)
  const [file, setFile] = useState<QuestionFile | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [saving, setSaving] = useState<string | null>(null)
  const [failed, setFailed] = useState<{ id: string; message: string } | null>(null)
  // An answer that comes back late, for a list or a file no longer asked for, is dropped.
  const latest = useRef(0)
  const latestRead = useRef(0)
  const shown = useRef<string | null>(null)
  // The file asked for from elsewhere on the page, until a list that has it is read.
  const wanted = useRef<string | null>(null)

  const loadFiles = useCallback(async () => {
    const turn = ++latest.current
    setNotice(null)
    try {
      const found = await board.files(project)
      if (turn !== latest.current) return
      setFiles(found)
      const asked = wanted.current !== null && found.some((entry) => entry.path === wanted.current) ? wanted.current : null
      if (asked !== null) wanted.current = null
      setPath((current) =>
        asked ?? (current && found.some((entry) => entry.path === current) ? current : (found.find((entry) => entry.unanswered > 0) ?? found[0])?.path ?? null),
      )
    } catch (error) {
      if (turn !== latest.current) return
      const problem = failure(error)
      setFiles([])
      setPath(null)
      setNotice(problem.code === 'not_found' ? 'このプロジェクトには AI-DLC の記録（aidlc フォルダ）がまだありません。' : problem.message)
    }
  }, [board, project])

  const loadFile = useCallback(
    async (target: string) => {
      const turn = ++latestRead.current
      try {
        const loaded = await board.file(project, target)
        if (turn === latestRead.current && shown.current === target) setFile(loaded)
      } catch (error) {
        if (turn === latestRead.current && shown.current === target) setNotice(failure(error).message)
      }
    },
    [board, project],
  )

  useEffect(() => {
    setFiles(null)
    setFile(null)
    setPath(null)
    void loadFiles()
  }, [loadFiles])

  useEffect(() => {
    shown.current = path
    setFile(null)
    setFailed(null)
    if (path) void loadFile(path)
  }, [path, loadFile])

  useEffect(() => {
    if (!open) return
    // The list on the page may be from before the file was written: it is read again, and the file is opened once it is listed.
    wanted.current = open.path
    void loadFiles()
  }, [open, loadFiles])

  const refresh = () => {
    void loadFiles()
    if (path) void loadFile(path)
  }

  // Read again when the work may have moved on: AI-DLC may have written questions. What is being picked on a card stays.
  const first = useRef(true)
  useEffect(() => {
    if (first.current) first.current = false
    else refresh()
    // Only a change of `again` reads again; a change of project is read by the effect above.
  }, [again])

  const save = async (id: string, choice: Choice) => {
    if (!file) return
    setSaving(id)
    setFailed(null)
    try {
      const saved = await board.answer(project, file, id, choice)
      if (shown.current === saved.path) {
        latestRead.current += 1 // a read still on its way holds the file from before this save
        setFile(saved)
      }
      setFiles((list) => list?.map((entry) => (entry.path === saved.path ? { ...entry, total: saved.total, unanswered: saved.unanswered } : entry)) ?? list)
      onSaved?.()
    } catch (error) {
      const problem = failure(error)
      if (shown.current === file.path) setFailed({ id, message: problem.message })
      if (problem.status === 409) void loadFile(file.path)
    } finally {
      setSaving(null)
    }
  }

  const waiting = (files ?? []).reduce((sum, entry) => sum + entry.unanswered, 0)
  // The page may hand a new function at any drawing: the number is told when it changes, not when the function does.
  const tell = useRef(onCount)
  tell.current = onCount
  useEffect(() => {
    tell.current?.(waiting)
  }, [waiting])

  return (
    <>
      <div className="ab-bar">
        <span className="ab-grow" role="status">
          {files === null ? '読み込んでいます…' : `未回答 ${waiting} 件`}
        </span>
        <Btn onClick={refresh}>更新</Btn>
      </div>
      {notice ? (
        <p className="ab-notice" data-tone="error" role="alert">
          {notice}
        </p>
      ) : null}
      {/* The last answer is written down here, far from the top of the page: what comes next is said here too. */}
      {/* The stage is named: a file of an earlier stage, shown beside this, may still have an entry without an answer. */}
      {ready !== null ? (
        <p className="ab-notice ab-next" data-tone="ok">
          <span>「{ready}」の質問に全部答えました。AI-DLC は、伝えられるまで答えを読みません。</span>
          {onTell ? (
            <Btn primary onClick={onTell}>
              伝えるところへ
            </Btn>
          ) : null}
        </p>
      ) : null}
      {files !== null && files.length === 0 && !notice ? (
        <p className="ab-notice">質問ファイルはまだありません。AI-DLC が質問を書くと、ここに並びます。</p>
      ) : null}
      {files && files.length > 0 ? (
        <div className="ab-layout">
          <nav className="ab-files" aria-label="質問ファイル">
            {files.map((entry, index) => (
              <FileRow key={entry.path} entry={entry} heading={index === 0 || files[index - 1].intent !== entry.intent} current={entry.path === path} onOpen={setPath} />
            ))}
          </nav>
          <div className="ab-cards">
            {file === null ? <p className="ab-muted">読み込んでいます…</p> : null}
            {file && file.items.length === 0 ? <p className="ab-muted">このファイルに質問はありません。</p> : null}
            {file?.items.map((item) => (
              <QuestionCard
                key={item.id}
                item={item}
                busy={saving === item.id}
                error={failed?.id === item.id ? failed.message : null}
                onSave={save}
              />
            ))}
          </div>
        </div>
      ) : null}
    </>
  )
}

function FileRow({ entry, heading, current, onOpen }: { entry: FileSummary; heading: boolean; current: boolean; onOpen: (path: string) => void }) {
  const where = [entry.phase, entry.unit].filter(Boolean).join(' / ')
  return (
    <>
      {heading ? <div className="ab-group">{entry.intent || 'その他'}</div> : null}
      <button type="button" className="ab-file" aria-current={current} onClick={() => onOpen(entry.path)}>
        <span className="ab-file-name">
          {entry.stage}
          {where ? <span className="ab-file-sub">{where}</span> : null}
        </span>
        {entry.unanswered > 0 ? <Badge variant="warn">未回答 {entry.unanswered}</Badge> : entry.total > 0 ? <Badge variant="ok">済</Badge> : null}
      </button>
    </>
  )
}
