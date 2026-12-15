import { Btn } from '@kirocrew/app-sdk/ui'
import { useId, useState } from 'react'
import { failure, type Board } from './api'
import type { Installed, Plan, SetupState } from './types'

interface Props {
  project: string
  board: Board
  /** The setup state of a project without AI-DLC, on a machine that has the tool. */
  state: SetupState
  /** Called with the tool's answer and the setup state read afterwards; with null when a person starts over. */
  onDone: (done: Installed | null) => void
  /** Called when the backend says AI-DLC is set up here already: what the page shows is old. */
  onStale: () => void
}

// The tools by the names people know them by. The backend offers `kiro` and
// `kiro-ide` only for an `aidlc` where these names are true. One it offers
// that is not named here is shown by its own name.
const NAMES: Record<string, string> = {
  claude: 'Claude Code',
  codex: 'Codex CLI',
  copilot: 'GitHub Copilot',
  cursor: 'Cursor',
  kiro: 'Kiro CLI（v2）',
  'kiro-ide': 'Kiro（Kiro IDE、Kiro CLI v3）',
  opencode: 'opencode',
}

export function harnessName(harness: string): string {
  return NAMES[harness] ?? harness
}

type Counted = keyof NonNullable<Plan['counts']>
/** What the tool would do with how many paths, in the page's words. A row with nothing in it is left out. */
const COUNTED: Array<[Counted, string]> = [
  ['create', '新しく作る'],
  ['merge', '今あるファイルに書き足す'],
  ['update', '今あるファイルを書きかえる'],
  ['remove', '消す'],
  ['preserve', '今のまま残す'],
]

/** Pick the tool AI-DLC is for, look at what would be written, then set it up. */
export function InstallPanel({ project, board, state, onDone, onStale }: Props) {
  const group = useId()
  const [harness, setHarness] = useState('')
  const [plan, setPlan] = useState<Plan | null>(null)
  const [working, setWorking] = useState<'plan' | 'install' | null>(null)
  const [problem, setProblem] = useState<string | null>(null)

  const pick = (value: string) => {
    setHarness(value)
    setPlan(null) // a plan is for one tool
    setProblem(null)
  }

  // While one request is on its way its own button is busy and the other is off, so there is one at a time.
  const ask = async (what: 'plan' | 'install') => {
    setWorking(what)
    setProblem(null)
    onDone(null) // what the last try said is no longer the news
    try {
      if (what === 'plan') {
        setPlan(await board.plan(project, harness))
      } else {
        const done = await board.install(project, harness)
        setPlan(null) // the backend applies a plan once
        onDone(done)
      }
    } catch (error) {
      const refused = failure(error)
      setPlan(null)
      setProblem(`${what === 'plan' ? '書きこむ内容を出せませんでした。' : '導入できませんでした。'}${refused.message}`)
      if (refused.code === 'already_set_up') onStale()
    } finally {
      setWorking(null)
    }
  }

  return (
    <div className="ab-choices ab-install">
      <fieldset>
        <legend>AI-DLC を使う AI ツール</legend>
        {state.harnesses.map((value) => (
          <label key={value} className="ab-choice" data-picked={harness === value}>
            <input type="radio" name={`${group}-harness`} value={value} checked={harness === value} disabled={working !== null} onChange={() => pick(value)} />
            <span className="ab-choice-name">{harnessName(value)}</span>
          </label>
        ))}
      </fieldset>
      <p className="ab-muted">この画面から始めるなら、Kiro Crew のチャットで使っているツールを選んでください。</p>
      <div className="ab-foot">
        <Btn busy={working === 'plan'} disabled={!harness || working === 'install'} onClick={() => ask('plan')}>
          書きこむ内容を見る
        </Btn>
        <span className="ab-muted">見るだけでは、何も書きません。</span>
      </div>
      {problem ? (
        <p className="ab-warn" role="alert">
          {problem}
        </p>
      ) : null}
      {plan ? <PlanView plan={plan} /> : null}
      {plan?.ready ? (
        <div className="ab-foot">
          <Btn primary busy={working === 'install'} disabled={working === 'plan'} onClick={() => ask('install')}>
            導入する
          </Btn>
          <span className="ab-muted">
            ファイルを書くのは aidlc です。上の数のほかに、AI-DLC の決まりの写しを <code>aidlc/active-memory/</code> に置きます。そこに自分で置いた .md ファイルは、置きかわるか消えます。
          </span>
        </div>
      ) : null}
    </div>
  )
}

/** One plan in words: what would be written and where, or what stands in the way. */
function PlanView({ plan }: { plan: Plan }) {
  if (plan.ok === null) {
    return (
      <p className="ab-warn" role="alert">
        aidlc の答えを読めませんでした。もう一度試してください。
      </p>
    )
  }
  if (!plan.ready) {
    const more = (plan.counts?.conflict ?? 0) - plan.conflicts.length
    return (
      <div className="ab-plan" role="alert">
        <p className="ab-warn">このままでは導入できません。まだ何も書いていません。</p>
        {plan.conflicts.length > 0 ? (
          <>
            <p>AI-DLC が置くファイルと同じ場所に、もうファイルがあります。</p>
            <ul className="ab-paths">
              {plan.conflicts.map((path) => (
                <li key={path}>{path}</li>
              ))}
              {more > 0 ? <li>ほか {more} 個</li> : null}
            </ul>
            <p>残したいファイルは別の場所へ移してから、もう一度内容を見てください。</p>
          </>
        ) : null}
        {plan.message ? <p className="ab-said">aidlc の答え: {plan.message}</p> : null}
      </div>
    )
  }
  const counts = plan.counts
  return (
    <div className="ab-plan" role="status">
      <p>{harnessName(plan.harness)} 用の AI-DLC を、このプロジェクトのフォルダに入れます。まだ何も書いていません。</p>
      {counts ? (
        <dl className="ab-facts">
          {COUNTED.filter(([name]) => counts[name] > 0).map(([name, words]) => (
            <div key={name} className="ab-fact">
              <dt>{words}</dt>
              <dd>{counts[name]} 個</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {plan.places.length > 0 ? (
        <p>
          書く場所: <span className="ab-said">{plan.places.join('、')}</span>
        </p>
      ) : null}
    </div>
  )
}

/** How a set-up went, in words. The tool's own words say what to do next: that differs by tool. */
export function InstallOutcome({ done }: { done: Installed }) {
  const { result, state } = done
  const said = result.message ? <span className="ab-said"> aidlc の答え: {result.message}</span> : null
  if (result.ok === true && state.installed === true) {
    return (
      <>
        <p className="ab-ok" role="status">
          {harnessName(result.harness)} 用の AI-DLC を入れました。次にすることは、aidlc の答えにあります。
          {said}
        </p>
        {result.notes.map((note) => (
          <p key={note} className="ab-warn" role="alert">
            <span className="ab-said">aidlc の注意: {note}</span>
          </p>
        ))}
      </>
    )
  }
  return (
    <p className="ab-warn" role="alert">
      {result.ok === false
        ? '導入できませんでした。書きこむ内容をもう一度見てから、やり直してください。'
        : result.ok === null
          ? '導入できたかどうか、読めませんでした。上の表示を確かめてください。'
          : 'aidlc は入れたと答えましたが、入ったことを確かめられませんでした。上の表示を確かめてください。'}
      {said}
    </p>
  )
}
