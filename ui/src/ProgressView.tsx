import { Badge, Btn } from '@kirocrew/app-sdk/ui'
import { useCallback, useEffect, useRef, useState } from 'react'
import { failure, type Board } from './api'
import type { Progress, Stage } from './types'
import { STAGES, phaseName, stageName } from './words'

interface Props {
  project: string
  board: Board
  /** Changes each time the work may have moved on: the progress is read again then. */
  again?: number
}

type Variant = 'ok' | 'err' | 'warn' | 'aim' | 'muted'

const PHASE_STATUS: Record<string, [Variant, string]> = {
  verified: ['ok', '済み'],
  active: ['aim', '進行中'],
  pending: ['muted', 'これから'],
  skipped: ['muted', 'やらない'],
}

type Kind = 'setup' | 'run' | 'skipped' | 'left' | 'unread'

/**
 * Where a stage stands in the count, the way AI-DLC's own status counts ("4/18 stages"):
 * the setup is not counted; a stage that is done, or that the plan runs and nobody skipped, is.
 * Kept in step with `_counted` in backend/progress.py, whose numbers the page shows.
 */
function kind(stage: Stage): Kind {
  if (stage.phase === 'initialization') return 'setup'
  if (stage.state === 'completed') return 'run'
  if (stage.state === 'skipped') return 'skipped'
  if (stage.plan === 'execute') return 'run'
  return stage.plan === 'skip' ? 'left' : 'unread'
}

/** How far a stage is, in the page's words. The box comes first; the plan only tells a stage not yet started apart. */
function standing(stage: Stage): [Variant, string] {
  switch (stage.state) {
    case 'completed':
      return ['ok', '済み']
    case 'in-progress':
      return ['aim', '進行中']
    case 'awaiting-approval':
      return ['warn', '承認待ち']
    case 'revising':
      return ['warn', '直し中']
    case 'skipped':
      return ['muted', '飛ばした']
    default:
      return ['muted', stage.plan === 'skip' ? 'やらない' : stage.plan === 'execute' ? 'これから' : 'まだ']
  }
}

/** What the work is doing now, in one sentence. Nothing when the file does not say. */
function now(work: Progress): string | null {
  if (work.current.status === 'Completed') return 'この作業は終わりました。'
  if (work.current.status === 'Archived') return 'この作業は、しまってあります。'
  const stage = work.stages.find((candidate) => candidate.name === work.current.stage)
  if (!work.current.stage) return null
  const name = `「${stageName(work.current.stage)}」`
  switch (stage?.state) {
    case 'awaiting-approval':
      return `今は${name}の承認を待っています。`
    case 'revising':
      return `今は${name}を直しています。`
    case 'in-progress':
      return `今は${name}を進めています。`
    default:
      return `今の段階は${name}です。`
  }
}

/** The stage that comes after the one the work is on, as the state file names it. Nothing when it names none of the work's stages, or the work is over. */
function next(work: Progress): string | null {
  if (work.current.status === 'Completed' || work.current.status === 'Archived' || !work.current.stage) return null
  const named = work.current.next
  return named && named !== work.current.stage && work.stages.some((stage) => stage.name === named) ? named : null
}

/**
 * The work as a row of steps, phase by phase: a mark for each stage that is counted, done ones ticked,
 * and the stage the work is on written out, so where the work stands is seen at a glance.
 * The names of the other stages are in the list under it.
 */
function Steps({ work }: { work: Progress }) {
  const current = work.current.stage
  // The stage the work is on is always a step, also one that is not counted (a setup stage, a plan that could not be read).
  const steps = work.stages.filter((stage) => kind(stage) === 'run' || stage.name === current)
  let counted = 0
  const numbers = new Map(steps.map((stage) => [stage, kind(stage) === 'run' ? ++counted : 0]))
  // The phases in the order of the stages, as in the list under this; a phase the state file lists and no stage is of comes after.
  const names = [...new Set([...work.stages.map((stage) => stage.phase), ...work.phases.map((phase) => phase.name)])]
  const phases = names.map((name) => ({ name, status: work.phases.find((phase) => phase.name === name)?.status ?? '' }))
  if (phases.length === 0) return null
  return (
    <ol className="ab-steps" aria-label="フェーズ">
      {phases.map((phase, index) => {
        const own = steps.filter((stage) => stage.phase === phase.name)
        const name = phaseName(phase.name) || 'そのほか'
        return (
          <li key={`${index}:${phase.name}`} className="ab-steps-phase" aria-current={phase.name === work.current.phase ? 'step' : undefined}>
            <span className="ab-steps-head">
              {name}
              {PHASE_STATUS[phase.status] ? <Badge variant={PHASE_STATUS[phase.status][0]}>{PHASE_STATUS[phase.status][1]}</Badge> : null}
            </span>
            {own.length > 0 ? (
              <ol className="ab-steps-track" aria-label={`${name}の段階`}>
                {own.map((stage, place) => {
                  const [variant, words] = standing(stage)
                  const number = numbers.get(stage) || null
                  const mark = stage.state === 'completed' ? '✓' : (number ?? '•')
                  if (stage.name === current) {
                    return (
                      <li key={`${place}:${stage.name}`} className="ab-step" data-step="now" aria-current="step">
                        <span className="ab-step-now">
                          <span className="ab-step-dot" aria-hidden="true">
                            {mark}
                          </span>
                          {stageName(stage.name)}
                          <Badge variant={variant}>{words}</Badge>
                        </span>
                      </li>
                    )
                  }
                  return (
                    <li key={`${place}:${stage.name}`} className="ab-step" data-step={stage.state === 'completed' ? 'done' : 'todo'} title={`${stageName(stage.name)}（${words}）`}>
                      <span className="ab-step-dot" aria-hidden="true">
                        {mark}
                      </span>
                      <span className="ab-hidden">
                        {stageName(stage.name)}（{words}）
                      </span>
                    </li>
                  )
                })}
              </ol>
            ) : null}
          </li>
        )
      })}
    </ol>
  )
}

/** How far the project's AI-DLC work has come: the stages it runs, the ones it leaves out, and the one it is on. */
export function ProgressView({ project, board, again = 0 }: Props) {
  const [records, setRecords] = useState<Progress[] | null>(null)
  const [picked, setPicked] = useState<string | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  // An answer that comes back late, for a project no longer shown, is dropped.
  const latest = useRef(0)

  const load = useCallback(async () => {
    const turn = ++latest.current
    setLoading(true)
    setProblem(null)
    try {
      const found = await board.progress(project)
      if (turn === latest.current) setRecords(found)
    } catch (error) {
      if (turn !== latest.current) return
      const refused = failure(error)
      setRecords([]) // what was read before is no longer known to be so
      // A project without AI-DLC's records has no progress to show; the questions list says so already.
      setProblem(refused.code === 'not_found' ? null : refused.message)
    } finally {
      setLoading(false)
    }
  }, [board, project])

  useEffect(() => {
    setRecords(null)
    setPicked(null)
    void load()
  }, [load])

  // Read again when the work may have moved on, and keep the piece of work the person is looking at.
  const first = useRef(true)
  useEffect(() => {
    if (first.current) first.current = false
    else void load()
    // Only a change of `again` reads again; a change of project is read by the effect above.
  }, [again])

  if (problem) {
    return (
      <section className="ab-progress" aria-label="進みぐあい">
        <p className="ab-warn" role="alert">
          進みぐあいを読めませんでした。{problem}
        </p>
        <p>
          <Btn busy={loading} onClick={() => void load()}>
            読み直す
          </Btn>
        </p>
      </section>
    )
  }
  if (!records || records.length === 0) return null

  const key = (record: Progress) => `${record.space}/${record.intent}`
  const work = records.find((record) => key(record) === picked) ?? records.find((record) => record.active) ?? records[0]
  const sentence = now(work)
  const after = next(work)
  const phases = [...new Set(work.stages.map((stage) => stage.phase))]
  const of = (wanted: Kind) => work.stages.filter((stage) => kind(stage) === wanted).length
  const parts = [`やる ${work.counts.planned}`, `やらない ${of('left')}`]
  if (of('skipped') > 0) parts.push(`飛ばした ${of('skipped')}`)
  if (of('setup') > 0) parts.push(`準備 ${of('setup')}`)

  return (
    <section className="ab-progress" aria-label="進みぐあい">
      <div className="ab-progress-head">
        <h3 className="ab-progress-title">{work.title || work.intent}</h3>
        {work.scope ? <Badge variant="muted">{work.scope}</Badge> : null}
        {records.length > 1 ? (
          <select aria-label="作業を選ぶ" value={key(work)} onChange={(event) => setPicked(event.target.value)}>
            {records.map((record) => (
              <option key={key(record)} value={key(record)}>
                {record.intent}
                {record.active ? '（今の作業）' : ''}
              </option>
            ))}
          </select>
        ) : null}
        <Btn busy={loading} onClick={() => void load()}>
          読み直す
        </Btn>
      </div>
      {work.stages.length > 0 ? (
        <p>
          やる段階 {work.counts.planned} のうち {work.counts.completed} が済み。{' '}
          <progress max={work.counts.planned} value={work.counts.completed} aria-label="済んだ段階" />
        </p>
      ) : (
        <p className="ab-warn" role="alert">
          段階の一覧を読めませんでした。
        </p>
      )}
      {sentence ? (
        <p data-now>
          {sentence}
          {after ? <span data-next>次は「{stageName(after)}」です。</span> : null}
        </p>
      ) : null}
      {work.unit ? <p className="ab-muted">今のユニット: {work.unit.name}</p> : null}
      <Steps work={work} />
      {work.stages.length > 0 ? (
        <details className="ab-stages">
          <summary>段階の一覧（{parts.join('・')}）</summary>
          {phases.map((phase) => (
            <div key={phase} role="group" aria-label={phaseName(phase) || 'そのほか'}>
              <h4>{phaseName(phase) || 'そのほか'}</h4>
              <ul>
                {work.stages
                  .filter((stage) => stage.phase === phase)
                  .map((stage, index) => {
                    const [variant, words] = standing(stage)
                    return (
                      <li key={`${index}:${stage.name}`} className="ab-stage" data-kind={kind(stage)} aria-current={stage.name === work.current.stage ? 'step' : undefined}>
                        <span className="ab-stage-name">{stageName(stage.name)}</span>
                        {STAGES[stage.name] ? <span className="ab-stage-slug">{stage.name}</span> : null}
                        <Badge variant={variant}>{words}</Badge>
                      </li>
                    )
                  })}
              </ul>
            </div>
          ))}
        </details>
      ) : null}
      {work.current.updated ? (
        <p className="ab-muted">
          最後の更新: <time dateTime={work.current.updated}>{when(work.current.updated)}</time>
        </p>
      ) : null}
    </section>
  )
}

/** A time AI-DLC wrote, in the reader's own clock. Shown as written when it is not a time. */
function when(written: string): string {
  const time = new Date(written)
  return Number.isNaN(time.getTime()) ? written : time.toLocaleString('ja-JP', { dateStyle: 'medium', timeStyle: 'short' })
}
