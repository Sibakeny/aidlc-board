import { Badge, Btn } from '@kirocrew/app-sdk/ui'
import { useCallback, useEffect, useRef, useState } from 'react'
import { failure, type Board } from './api'
import { over, parked } from './next'
import type { Progress, Stage } from './types'
import { STAGES, phaseName, stageName } from './words'

interface Props {
  project: string
  board: Board
  /** Changes each time the work may have moved on: the progress is read again then. */
  again?: number
  /** The project's pieces of work, each time they are read; none when they could not be read. */
  onFound?: (records: Progress[]) => void
}

type Variant = 'ok' | 'err' | 'warn' | 'aim' | 'muted'

const PHASE_STATUS: Record<string, string> = {
  verified: '済み',
  active: '進行中',
  pending: 'これから',
  skipped: 'やらない',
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

/**
 * How far a stage is, in the page's words. The box comes first; the plan only tells a stage not yet started apart.
 * `held`: the work was set aside at this stage, so nothing is going on in it.
 */
function standing(stage: Stage, held = false): [Variant, string] {
  switch (stage.state) {
    case 'completed':
      return ['ok', '済み']
    case 'in-progress':
      return held ? ['warn', '止めています'] : ['aim', '進行中']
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

/** Whether the stage the file is on waits for the person's approval. */
function gated(work: Progress): boolean {
  return work.stages.some((stage) => stage.name === work.current.stage && stage.state === 'awaiting-approval')
}

/** The stages Construction takes one unit at a time through, while the work is in them. */
function walk(work: Progress): Progress['walk'] {
  return over(work) ? null : work.walk
}

/**
 * The stage the work is on; none once the work is over.
 * Taken one unit at a time, the file's current stage stays on the first of those stages: the place is the stage the unit is on, when the file says.
 */
function on(work: Progress): string {
  if (over(work)) return ''
  if (!work.walk) return work.current.stage
  return asked(work) ? work.current.stage : work.walk.stage
}

/**
 * The stage whose box says a person is asked, while the work is taken one unit at a time; null otherwise.
 * Once every unit is through, AI-DLC may ask for one approval of all those stages, on the first, or of that stage alone:
 * the box then waits, or is put right, as any stage's, and does not say which of the two it is.
 */
function asked(work: Progress): Stage | null {
  if (!walk(work)) return null
  const stage = work.stages.find((candidate) => candidate.name === work.current.stage)
  return stage && (stage.state === 'awaiting-approval' || stage.state === 'revising') ? stage : null
}

/** The numbers of those stages, as the row and the list write them: "12-16", or "16" when there is one. */
function span(work: Progress, numbers: Map<Stage, number>): string {
  const own = work.stages.filter((stage) => walk(work)?.stages.includes(stage.name)).map((stage) => numbers.get(stage) ?? 0).filter((number) => number > 0)
  if (own.length === 0) return ''
  return own.length === 1 ? String(own[0]) : `${own[0]}-${own[own.length - 1]}`
}

/** How the unit in work stands at its stage, in the page's words. */
function unitStanding(work: Progress): [Variant, string] {
  return work.unit?.state === 'paused' || parked(work) ? ['warn', '止めています'] : ['aim', '進行中']
}

/** The number of each stage that is counted, in the order of the file: the row of steps and the list under it name a stage by the same number. */
function numbered(work: Progress): Map<Stage, number> {
  let counted = 0
  return new Map(work.stages.filter((stage) => kind(stage) === 'run').map((stage) => [stage, ++counted]))
}

/** What the work is doing now, in one sentence. Nothing when the file does not say. */
function now(work: Progress): string | null {
  if (work.current.status === 'Completed') return 'この作業は終わりました。'
  if (work.current.status === 'Archived') return 'この作業は、しまってあります。'
  if (work.walk) {
    const whole = asked(work)
    if (whole) {
      // One approval of all those stages, or of this one alone: the box does not say which, so only its own stage is named.
      const named = `ユニットごとの段階「${stageName(whole.name)}」`
      return whole.state === 'awaiting-approval' ? `今は、${named}の承認を待っています。` : `今は、${named}を直しています。`
    }
    // The box of the file's current stage is not the unit's: only the unit's own lines say where the work is.
    if (work.unit && work.walk.stage) return `今は、ユニット「${work.unit.name}」の「${stageName(work.walk.stage)}」を${work.unit.state === 'paused' || parked(work) ? '止めています' : '進めています'}。`
    // Between a unit's steps the file names no unit. The work may wait for a person at a unit's checkpoint then, which no box shows: nothing is said to be going on.
    if (work.unit) return `今は、ユニット「${work.unit.name}」の、ユニットごとの段階の途中です。`
    return '今は、ユニットごとの段階の途中です。どのユニットのどこかは、この画面では分かりません。'
  }
  const stage = work.stages.find((candidate) => candidate.name === work.current.stage)
  if (!work.current.stage) return null
  const name = `「${stageName(work.current.stage)}」`
  switch (stage?.state) {
    case 'awaiting-approval':
      return `今は${name}の承認を待っています。`
    case 'revising':
      return `今は${name}を直しています。`
    case 'in-progress':
      return parked(work) ? `今は${name}を止めています。` : `今は${name}を進めています。`
    default:
      return `今の段階は${name}です。`
  }
}

/**
 * The stage that comes after the one the work is on, as the state file names it. Nothing when it names none of the work's stages, or the work is over.
 * Nothing either while the work is taken one unit at a time: the file's line then stays on the second of those stages, whatever comes next for the unit.
 */
function next(work: Progress): string | null {
  if (over(work) || work.walk || !work.current.stage) return null
  const named = work.current.next
  return named && named !== work.current.stage && work.stages.some((stage) => stage.name === named) ? named : null
}

/**
 * The work as a row of steps, phase by phase: a mark for each stage that is counted, done ones ticked,
 * and the stage the work is on written out, so where the work stands is seen at a glance.
 * The names of the other stages are in the list under it.
 */
function Steps({ work, numbers }: { work: Progress; numbers: Map<Stage, number> }) {
  const current = on(work)
  // Taken one unit at a time, those stages are one step: each unit goes through all of them, and their boxes do not say where a unit is.
  const block = walk(work)?.stages ?? []
  // The stage the work is on is always a step, also one that is not counted (a setup stage, a plan that could not be read).
  const steps = work.stages.filter((stage) => (block.includes(stage.name) ? stage.name === block[0] : kind(stage) === 'run' || stage.name === current))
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
          <li key={`${index}:${phase.name}`} className="ab-steps-phase" aria-current={!over(work) && phase.name === work.current.phase ? 'step' : undefined}>
            <span className="ab-steps-head">
              {name}
              {/* The marks under a phase say how it stands; a phase without marks says it in words. */}
              {PHASE_STATUS[phase.status] ? <span className={own.length > 0 ? 'ab-hidden' : 'ab-steps-status'}>{PHASE_STATUS[phase.status]}</span> : null}
            </span>
            {own.length > 0 ? (
              <ol className="ab-steps-track" aria-label={`${name}の段階`}>
                {own.map((stage, place) => {
                  if (block.includes(stage.name)) {
                    const whole = asked(work)
                    // The stage a person is asked about, or the unit's own, when the file says one; between a unit's steps the stages are named together.
                    const known = whole ? whole.name : work.unit && work.walk?.stage ? work.walk.stage : ''
                    // Between a unit's steps the box of the file's current stage is not the unit's: nothing is said to be going on.
                    const [variant, words] = whole ? standing(whole) : known ? unitStanding(work) : (['muted', '途中'] as [Variant, string])
                    return (
                      <li key={`${place}:${stage.name}`} className="ab-step" data-step="now" aria-current="step">
                        <span className="ab-step-now">
                          <span className="ab-step-dot ab-step-span" aria-hidden="true">
                            {span(work, numbers) || '•'}
                          </span>
                          <span className="ab-step-name">{known ? stageName(known) : block.length === 1 ? stageName(block[0]) : 'ユニットごとの段階'}</span>
                          {!whole && work.unit ? <span className="ab-step-unit">{work.unit.name}</span> : null}
                          <Badge variant={variant}>{words}</Badge>
                        </span>
                      </li>
                    )
                  }
                  const [variant, words] = standing(stage, parked(work) && stage.name === current)
                  const number = numbers.get(stage) ?? null
                  const mark = stage.state === 'completed' ? '✓' : (number ?? '•')
                  if (stage.name === current) {
                    return (
                      <li key={`${place}:${stage.name}`} className="ab-step" data-step="now" aria-current="step">
                        <span className="ab-step-now">
                          <span className="ab-step-dot" aria-hidden="true">
                            {mark}
                          </span>
                          <span className="ab-step-name">{stageName(stage.name)}</span>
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
export function ProgressView({ project, board, again = 0, onFound }: Props) {
  const [records, setRecords] = useState<Progress[] | null>(null)
  const [picked, setPicked] = useState<string | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  // An answer that comes back late, for a project no longer shown, is dropped.
  const latest = useRef(0)
  // The page may hand a new function at any drawing: a reading does not start again for that.
  const tell = useRef(onFound)
  tell.current = onFound
  // A reading that ends after the view is gone is of a project no longer shown: nothing is told of it.
  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])

  const load = useCallback(async () => {
    const turn = ++latest.current
    setLoading(true)
    setProblem(null)
    try {
      const found = await board.progress(project)
      if (turn !== latest.current || !alive.current) return
      setRecords(found)
      tell.current?.(found)
    } catch (error) {
      if (turn !== latest.current || !alive.current) return
      const refused = failure(error)
      setRecords([]) // what was read before is no longer known to be so
      tell.current?.([])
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
  const numbers = numbered(work)
  // The stages Construction takes one unit at a time through, while the work is in them.
  const block = walk(work)?.stages ?? []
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
          {after ? ' ' : null}
          {after ? <span data-next>次は「{stageName(after)}」です。</span> : null}
        </p>
      ) : null}
      {/* Work set aside looks like work that stopped by itself: the page says it was put aside, that nothing is lost, and how to go on. */}
      {parked(work) ? (
        <p className="ab-notice" data-parked>
          この作業は、いったん止めてあります（AI-DLC の park）。進んだところは残っています。
          {/* An answer at an open gate moves the work on, and AI-DLC then takes the mark for a stale one: the one next step is the answer. */}
          {gated(work) ? '「あなたを待っているもの」で承認するか直しを頼むと、そこから続きます。' : '続けるときは、「対話」で「AI-DLC の続きをお願いします」と頼んでください。'}
        </p>
      ) : null}
      {/* Taken one unit at a time, the unit is named in the sentence and the row; asked about a stage, the file's unit is only named here. */}
      {work.unit && (!walk(work) || asked(work)) ? (
        <p className="ab-muted">
          今のユニット: {work.unit.name}
          {/* Put right after a change was asked for, a unit is at a stage of its own again: the file says which. */}
          {asked(work) && work.walk?.stage ? `（${stageName(work.walk.stage)}）` : ''}
        </p>
      ) : null}
      <Steps work={work} numbers={numbers} />
      {work.stages.length > 0 ? (
        <details className="ab-stages">
          <summary>段階の一覧（{parts.join('・')}）</summary>
          {phases.map((phase) => (
            <div key={phase} role="group" aria-label={phaseName(phase) || 'そのほか'}>
              <h4>{phaseName(phase) || 'そのほか'}</h4>
              {work.stages.some((stage) => stage.phase === phase && block.includes(stage.name)) ? (
                <p className="ab-muted" data-by-unit>
                  {span(work, numbers) ? `番号 ${span(work, numbers)} の段階` : 'この段階'}は、ユニットごとに{block.length > 1 ? '順に' : ''}通ります。
                  {/* Asked about a stage, every unit may be through: what is not known is not said then. */}
                  {asked(work) ? null : 'どのユニットが済んだかは、この画面では分かりません。'}
                </p>
              ) : null}
              <ul>
                {work.stages
                  .filter((stage) => stage.phase === phase)
                  .map((stage, index) => {
                    // Taken one unit at a time, the boxes of those stages do not say where a unit is.
                    const [variant, words] = block.includes(stage.name) && stage !== asked(work) ? (['aim', 'ユニットごと'] as [Variant, string]) : standing(stage, parked(work) && stage.name === on(work))
                    return (
                      <li key={`${index}:${stage.name}`} className="ab-stage" data-kind={kind(stage)} aria-current={stage.name === on(work) ? 'step' : undefined}>
                        {/* The number the row of steps gives the stage; a stage that is not counted has none. */}
                        <span className="ab-stage-number">{numbers.get(stage) ?? ''}</span>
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
