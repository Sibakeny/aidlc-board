import { Badge, Btn, MarkdownRenderer } from '@kirocrew/app-sdk/ui'
import { useCallback, useEffect, useRef, useState } from 'react'
import { failure, type Board } from './api'
import { approvalTitle, replies, staged, together, togetherLine, type Answered } from './approvals'
import type { Chats, Send } from './chats'
import { ReplyBox } from './ReplyBox'
import type { DocumentFile, DocumentList, DocumentText, GateApproval, StageDocuments } from './types'
import { phaseName, stageName } from './words'

/** What it takes to answer a stage's gate from beside its documents. */
export interface Review {
  /** The piece of work AI-DLC is on: only its stages wait for an answer. */
  work: { space: string; intent: string } | null
  /** The stages of that work whose gate is open. */
  gates: GateApproval[]
  chats: Pick<Chats, 'list' | 'begun' | 'answered' | 'resume'> | null
  send: Send | undefined
  onAnswered: Answered
}

interface Props {
  project: string
  board: Board
  /** Missing where nothing is known to wait: the documents are only read. */
  review?: Review
  /** Changes each time the work may have moved on: the list is read again then. */
  again?: number
  /** A stage of the work in hand whose documents another part of the page asks to see: a new object for each asking. */
  show?: StageDocuments | null
}

type Work = { space: string; intent: string }

// What a file is, when it is not a stage's own output.
const KINDS: Record<DocumentFile['kind'], string> = { document: '', review: 'レビュー', questions: '質問', memory: 'メモ' }

const key = (work: Work) => `${work.space}/${work.intent}`

/**
 * The stages whose results AI-DLC writes outside the work's record, and the folder of the space it writes them in:
 * reverse-engineering writes what it finds into the space's code knowledge base, which this page does not list.
 * Its record holds only notes of the scan, when it holds anything.
 */
const OUTSIDE: Record<string, string> = { 'reverse-engineering': 'codekb' }

/** Where such a stage's results are, as a path in the project. */
function Outside({ stage, space }: { stage: string; space: string }) {
  return (
    <code>
      aidlc/spaces/{space || '<スペース>'}/{OUTSIDE[stage]}/
    </code>
  )
}

/** Where a document sits in its work, in the page's words. */
function where(file: Pick<DocumentFile, 'phase' | 'unit' | 'stage' | 'folder'>): string {
  return [phaseName(file.phase), file.unit, file.stage ? stageName(file.stage) : '', file.folder].filter(Boolean).join(' › ')
}

/** How many of a gate's other documents are named under the open one; the rest are in the list. */
const MAX_OTHERS = 8

/** The open gate a document is under: its stage's, or one that answers its stage together with others, for the unit the gate is of, in the work AI-DLC is on. */
function gateOf(file: Pick<DocumentFile, 'stage' | 'unit'>, work: Work | undefined, review: Review | undefined): GateApproval | undefined {
  if (!review?.work || !work || key(review.work) !== key(work) || !file.stage) return undefined
  return review.gates.find((gate) => (gate.stage === file.stage || together(gate).includes(file.stage)) && (gate.unit === '' || gate.unit === file.unit))
}

/** The documents of a piece of work on the left, the chosen one drawn on the right. */
export function DocumentsView({ project, board, review, again = 0, show = null }: Props) {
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
  // The stage asked for from elsewhere on the page, until a list of the work in hand has a document of it, or the person turns to something else.
  const wanted = useRef<StageDocuments | null>(null)
  // The piece of work the asking was about, when the asker knew: a list of another piece of work does not answer it.
  const wantedOf = useRef<string | null>(null)
  // The stage asked for whose documents are not written yet: said where a document would be.
  const [missing, setMissing] = useState<StageDocuments | null>(null)
  // Where a document is drawn, and a count of the askings that were answered: what the person asked for is brought into view.
  const pane = useRef<HTMLElement>(null)
  const [answered, setAnswered] = useState(0)
  // The person asked just now, from a card or by reading the list again: a list read again by itself does not move the page under them.
  const fresh = useRef(false)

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
        // The stage asked for is one of the work in hand: the list read without a work named, or the list of that work read again.
        // AI-DLC may have turned to another piece of work since the asking: the stage asked for is not looked for in that one.
        const inHand = (!work || found.records.some((record) => record.active && record.space === found.space && record.intent === found.intent)) && (wantedOf.current === null || wantedOf.current === key(found))
        if (!inHand) {
          wanted.current = null
          wantedOf.current = null
          setMissing(null)
        }
        const stage = wanted.current
        const own = stage ? found.documents.filter((file) => file.kind === 'document' && file.stage === stage.stage && (stage.unit === '' || file.unit === stage.unit)) : []
        // The document named and no other, when one is named: another document is not shown as if it were that one. The stage's first document otherwise.
        const asked = stage?.name ? own.find((file) => file.name === stage.name && file.folder === '') : own[0]
        if (asked) wanted.current = null
        if (stage && fresh.current) setAnswered((count) => count + 1)
        fresh.current = false
        // A stage without documents is said to have none, and is looked for again each time the list is read; the document that was open is not shown as if it were the stage's.
        // The word stays until the person turns to something else: a list read again without a stage to look for leaves it.
        if (stage) setMissing(asked ? null : stage)
        setOpen((current) => (asked ? { project, path: asked.path } : !stage && current?.project === project && found.documents.some((file) => file.path === current.path) ? current : null))
      } catch (error) {
        if (turn !== latest.current) return
        const problem = failure(error)
        // Nothing was answered: a later list read by itself does not move the page as if it were.
        fresh.current = false
        setList(null)
        setOpen(null)
        setMissing(null)
        setNotice(problem.code === 'not_found' ? 'このプロジェクトには AI-DLC の記録（aidlc フォルダ）がまだありません。' : problem.message)
      } finally {
        if (turn === latest.current) setLoading(false)
      }
    },
    [board, project],
  )

  useEffect(() => {
    setList(null)
    wanted.current = null
    wantedOf.current = null
    setMissing(null)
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

  // The work AI-DLC is on, as the page knew it when a stage was asked for.
  const onWork = useRef<string | null>(null)
  onWork.current = review?.work ? key(review.work) : null
  useEffect(() => {
    if (!show) return
    // The list on the page may be of another piece of work, or from before the documents were written: the work in hand is read again.
    wanted.current = show
    wantedOf.current = onWork.current
    fresh.current = true
    void load()
  }, [show, load])

  // In a narrow page the document is under the list: what was asked for, or the word that it is not there, is brought into view.
  useEffect(() => {
    if (answered > 0) pane.current?.scrollIntoView?.({ block: 'nearest' })
  }, [answered])

  const shown = list && list.intent ? { space: list.space, intent: list.intent } : undefined
  const again_ = () => {
    void load(shown)
    setRound((before) => before + 1)
  }
  const pick = (value: string) => {
    const work = list?.records.find((record) => key(record) === value)
    if (work) void load({ space: work.space, intent: work.intent })
  }
  // A document the person opens: the stage asked for from elsewhere is no longer what they look for.
  const openFile = (next: string) => {
    wanted.current = null
    wantedOf.current = null
    setMissing(null)
    setOpen({ project, path: next })
  }

  // Read again when the work may have moved on: AI-DLC may have written or changed documents. The open document stays open.
  const first = useRef(true)
  const reread = useRef(again_)
  reread.current = again_
  useEffect(() => {
    if (first.current) first.current = false
    else reread.current()
    // Only a change of `again` reads again; a change of project is read by the effect above.
  }, [again])

  const visible = (list?.documents ?? []).filter((file) => everything || file.kind === 'document' || file.kind === 'review')
  const held = (list?.documents.length ?? 0) - visible.length
  // The gate the open document is under, when it is a stage's own output of the work AI-DLC is on.
  const gate = text && text.kind === 'document' ? gateOf(text, { space: text.space, intent: text.intent }, review) : undefined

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
        <Btn
          busy={loading}
          onClick={() => {
            // The person looks for the stage's document again: it is brought into view when it is there now.
            fresh.current = wanted.current !== null
            again_()
          }}
        >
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
              <Row
                key={file.path}
                file={file}
                before={visible[index - 1]}
                current={file.path === path}
                waits={file.kind === 'document' && gateOf(file, shown, review) !== undefined}
                onOpen={openFile}
              />
            ))}
          </nav>
          <article ref={pane} className="ab-card ab-doc" aria-label={text ? text.title || text.name : '文書の中身'}>
            {path === null && missing ? (
              <div className="ab-doc-missing" role="status">
                <p className="ab-muted">
                  {missing.unit ? `ユニット「${missing.unit}」の` : ''}「{stageName(missing.stage)}」の
                  {OUTSIDE[missing.stage] ? (
                    <>
                      結果の文書は、この作業の記録の外（
                      <Outside stage={missing.stage} space={list?.space ?? ''} />
                      ）に書かれます。この画面には出ません。
                    </>
                  ) : missing.name ? (
                    <>
                      {missing.label || '文書'}（{missing.name}）は、まだありません。書かれたら、「一覧を読み直す」で出ます。
                    </>
                  ) : (
                    '文書は、まだありません。書かれたら、「一覧を読み直す」で出ます。'
                  )}
                </p>
                {/* What the person does next is not said in the grey of a side note. */}
                {OUTSIDE[missing.stage] ? (
                  <>
                    <p>読むときは、プロジェクトのそのフォルダをエディタで開いてください。</p>
                    <p>読み終えたら、「あなたを待っているもの」のカードで、承認するか、直しを頼んでください。</p>
                  </>
                ) : null}
              </div>
            ) : null}
            {path === null && !missing ? <p className="ab-muted">一覧から文書を選ぶと、ここに出ます。</p> : null}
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
                {/* What is open is a note of the stage's own: the person is not left to take it for all there is to read. */}
                {text.kind === 'document' && OUTSIDE[text.stage] ? (
                  <p className="ab-notice" data-outside>
                    この段階の結果の文書は、この作業の記録の外（
                    <Outside stage={text.stage} space={text.space} />
                    ）に書かれます。この画面には出ません。
                  </p>
                ) : null}
                {text.text.trim() ? <MarkdownRenderer content={text.text} readOnlyCode /> : <p className="ab-muted">この文書は空です。</p>}
                {gate && review ? (
                  <ReviewBox
                    project={project}
                    gate={gate}
                    review={review}
                    text={text}
                    others={visible.filter((file) => file.kind === 'document' && file.path !== text.path && gateOf(file, shown, review) === gate)}
                    onOpen={openFile}
                  />
                ) : null}
              </>
            ) : null}
          </article>
        </div>
      ) : null}
    </>
  )
}

/**
 * The answer to the stage's gate, under the document: approve, or ask for changes to what was just read.
 * The answer is for the stage, so the stage's other documents are named beside it.
 */
function ReviewBox({ project, gate, review, text, others, onOpen }: { project: string; gate: GateApproval; review: Review; text: DocumentText; others: DocumentFile[]; onOpen: (path: string) => void }) {
  const called = text.title || text.name
  // One approval of several stages: AI-DLC takes the answer for all of them.
  const all = together(gate)
  // A request for changes made here begins with the document it is about. At an approval of several stages it names the document's stage and unit too:
  // AI-DLC takes that unit through that stage again, and the person has already said which (so the hint that asks for it is left out).
  const about = `文書「${called}」（${text.name}.md）について:\n`
  const options = replies(gate).map(({ hint: _hint, ...one }) => (one.wordsNeeded ? { ...one, words: `${one.words}${all.length > 0 && text.stage ? `${staged(text.stage, text.unit)}の` : ''}${about}` } : one))
  return (
    <section className="ab-review" aria-label="この文書のレビュー">
      <h3 className="ab-title">
        {all.length > 0 ? `「${stageName(gate.stage)}」など ${all.length} つの段階は、まとめてあなたの承認を待っています。` : `「${stageName(gate.stage)}」は、あなたの承認を待っています。`}
        読み終えたら、ここで答えられます。
      </h3>
      {all.length > 0 ? (
        <p className="ab-muted" data-together>
          {togetherLine(all)}
        </p>
      ) : null}
      {others.length > 0 ? (
        <p className="ab-muted">
          承認は、{all.length > 0 ? 'これらの段階' : 'この段階'}の文書ぜんぶへの答えです。ほかの文書:{' '}
          {others.slice(0, MAX_OTHERS).map((file, index) => (
            <span key={file.path}>
              {/* A title may hold spaces: a mark between two names tells them apart. */}
              {index > 0 ? '・' : null}
              <button type="button" className="ab-link" onClick={() => onOpen(file.path)}>
                {file.title || file.name}
              </button>
            </span>
          ))}
          {others.length > MAX_OTHERS ? <span data-more>ほか {others.length - MAX_OTHERS} 件は、一覧にあります。</span> : null}
        </p>
      ) : null}
      <ReplyBox
        project={project}
        chats={review.chats}
        send={review.send}
        name={approvalTitle(gate)}
        options={options}
        sent="答えを送りました。AI-DLC が読むと、この承認待ちは消えます。続きは「対話」に出ます。"
        onAnswered={review.onAnswered}
      />
    </section>
  )
}

/** One document in the list, under the heading of its phase and of its unit and stage when those change. */
function Row({ file, before, current, waits, onOpen }: { file: DocumentFile; before: DocumentFile | undefined; current: boolean; waits: boolean; onOpen: (path: string) => void }) {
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
        {waits ? <Badge variant="warn">承認待ち</Badge> : KINDS[file.kind] ? <Badge variant="muted">{KINDS[file.kind]}</Badge> : null}
      </button>
    </>
  )
}
