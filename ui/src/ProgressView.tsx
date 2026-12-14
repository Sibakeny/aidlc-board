import { Badge, Btn } from '@kirocrew/app-sdk/ui'
import { useCallback, useEffect, useRef, useState } from 'react'
import { failure, type Board } from './api'
import type { Progress, Stage } from './types'

interface Props {
  project: string
  board: Board
}

// AI-DLC's phases and stages in the page's words. A name that is not here is shown as it is.
const PHASES: Record<string, string> = {
  initialization: '準備',
  ideation: '構想',
  inception: '要件と設計',
  construction: '作る',
  operation: '運用',
}

const STAGES: Record<string, string> = {
  'workspace-scaffold': '作業場所の用意',
  'workspace-detection': '今あるものの確認',
  'state-init': '記録の用意',
  'intent-capture': 'やりたいことの聞き取り',
  'market-research': '市場の調査',
  feasibility: 'できるかどうかと制約',
  'scope-definition': '範囲を決める',
  'team-formation': 'チームを組む',
  'rough-mockups': 'ざっくりした画面案',
  'approval-handoff': '承認と引きつぎ',
  'reverse-engineering': '今あるコードを読み解く',
  'practices-discovery': 'チームのやり方の確認',
  'requirements-analysis': '要件の整理',
  'user-stories': 'ユーザーストーリー',
  'refined-mockups': 'くわしい画面案',
  'domain-design': '全体の設計',
  'units-generation': '作業の単位に分ける',
  'contract-design': 'つなぎ目の設計',
  'delivery-planning': '進め方の計画',
  'functional-design': '機能の設計',
  'nfr-requirements': '品質の要件',
  'nfr-design': '品質の設計',
  'infrastructure-design': 'インフラの設計',
  'code-generation': 'コードを書く',
  'build-and-test': 'ビルドとテスト',
  'ci-pipeline': 'CI の用意',
  'deployment-pipeline': 'デプロイの仕組み',
  'environment-provisioning': '環境の用意',
  'deployment-execution': 'デプロイの実行',
  'observability-setup': '見張りの用意',
  'incident-response': '障害対応の用意',
  'performance-validation': '性能の確認',
  'feedback-optimization': 'ふり返りと改善',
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

const stageName = (name: string) => STAGES[name] ?? name
const phaseName = (name: string) => PHASES[name] ?? name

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

/** How far the project's AI-DLC work has come: the stages it runs, the ones it leaves out, and the one it is on. */
export function ProgressView({ project, board }: Props) {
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
      {sentence ? <p data-now>{sentence}</p> : null}
      {work.unit ? <p className="ab-muted">今のユニット: {work.unit.name}</p> : null}
      {work.phases.length > 0 ? (
        <ol className="ab-phases" aria-label="フェーズ">
          {work.phases.map((phase, index) => (
            <li key={`${index}:${phase.name}`} aria-current={phase.name === work.current.phase ? 'step' : undefined}>
              {phaseName(phase.name)}
              {PHASE_STATUS[phase.status] ? <Badge variant={PHASE_STATUS[phase.status][0]}>{PHASE_STATUS[phase.status][1]}</Badge> : null}
            </li>
          ))}
        </ol>
      ) : null}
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
