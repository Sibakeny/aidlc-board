import { Btn } from '@kirocrew/app-sdk/ui'
import { useId, useState } from 'react'
import { failure, type Board } from './api'
import type { ChangeResult, Setting, SetupState } from './types'

interface Props {
  project: string
  board: Board
  state: SetupState
  /** Called with the setup state the backend read after the changes. */
  onChanged: (state: SetupState) => void
}

const NAMES: Record<Setting, string> = { scope: 'スコープ', preset: 'モデルの決まり' }
/** The answer of the tool each setting is read from; see `problems` in the setup state. */
const ANSWERS: Record<Setting, string> = { scope: 'flags', preset: 'models' }

// What each value means, in the page's words. The values themselves come from
// the backend; one it offers that is not described here is shown by name alone.
const ABOUT: Record<Setting, Record<string, string>> = {
  scope: {
    express: 'いちばん軽い。設計とレビューを省いて、要件から公開まで',
    poc: '軽い。できるかどうかを早く確かめる（試作）',
    bugfix: '軽い。決まったバグを直す',
    refactor: '軽い。今あるコードを整える',
    'security-patch': '軽い。脆弱性（CVE）に対応する',
    mvp: 'ふつう。中心の機能だけ作って出す。運用は省く',
    feature: 'ふつう。新しい機能を、ひととおりの流れで作る',
    infra: 'ふつう。インフラを変える',
    classic: 'ふつう。以前の版と同じ進め方',
    workshop: 'ふつう。集まって進める。承認は必ず通る',
    enterprise: '重い。規制のある大きな機能。記録をすべて残す',
  },
  preset: {
    thorough: 'しっかり。レビューを特に念入りに考える',
    balanced: 'ふつう。どの役割も中くらいに考える',
    minimal: '軽め。まとめは軽く考える',
  },
}

/** Pick the default scope and the model preset for the project, and record them. */
export function SetupChoices({ project, board, state, onChanged }: Props) {
  const group = useId()
  const current: Record<Setting, string> = { scope: state.scope.value ?? '', preset: state.models.preset ?? '' }
  const [picked, setPicked] = useState(current)
  const [saving, setSaving] = useState(false)
  const [results, setResults] = useState<ChangeResult[] | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  // Open at first while nothing is chosen: these are the first things to decide.
  const [open] = useState(() => !current.scope && !current.preset)

  const settings = Object.keys(NAMES) as Setting[]
  const changes = Object.fromEntries(settings.filter((setting) => picked[setting] && picked[setting] !== current[setting]).map((setting) => [setting, picked[setting]]))
  const changed = Object.keys(changes).length > 0

  const save = async () => {
    setSaving(true)
    setResults(null)
    setProblem(null)
    try {
      const done = await board.choose(project, changes)
      setResults(done.results)
      onChanged(done.state)
    } catch (error) {
      setProblem(failure(error).message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <details className="ab-choices" open={open}>
      <summary>設定を変える</summary>
      {settings.map((setting) => (
        <fieldset key={setting}>
          <legend>{NAMES[setting]}</legend>
          {state.choices[setting].map((value) => (
            <label key={value} className="ab-choice" data-picked={picked[setting] === value}>
              <input
                type="radio"
                name={`${group}-${setting}`}
                value={value}
                checked={picked[setting] === value}
                onChange={() => setPicked((before) => ({ ...before, [setting]: value }))}
              />
              <span className="ab-choice-name">{value}</span>
              {ABOUT[setting][value] ? <span className="ab-choice-about">{ABOUT[setting][value]}</span> : null}
            </label>
          ))}
        </fieldset>
      ))}
      <p className="ab-muted">プロジェクトの設定ファイルに書きます。git に入れると、チームで同じ設定になります。</p>
      <div className="ab-foot">
        <Btn primary busy={saving} disabled={!changed} onClick={save}>
          保存
        </Btn>
      </div>
      {problem ? (
        <p className="ab-warn" role="alert">
          保存できませんでした。{problem}
        </p>
      ) : null}
      {results?.map((result) => (
        <Outcome key={result.setting} result={result} now={current[result.setting]} unread={state.problems.includes(ANSWERS[result.setting])} />
      ))}
    </details>
  )
}

/**
 * How one choice went, in words. `now` is what the project uses after the
 * change; `unread` says that could not be read, so `now` says nothing.
 */
function Outcome({ result, now, unread }: { result: ChangeResult; now: string; unread: boolean }) {
  const name = NAMES[result.setting]
  if (result.ok === true) {
    const after = unread
      ? '変えたあとの状態は読めませんでした。上の表示を確かめてください。'
      : now !== result.value
        ? `ただし、別の設定が先に効いています（今は ${now || '未設定'}）。`
        : null
    return (
      <p className="ab-ok" role="status">
        {name}を {result.value} にしました。
        {after}
      </p>
    )
  }
  return (
    <p className="ab-warn" role="alert">
      {result.ok === false ? `${name}は変えられませんでした。` : `${name}を変えられたかどうか、読めませんでした。上の表示を確かめてください。`}
      {result.message ? <span className="ab-said"> aidlc の答え: {result.message}</span> : null}
    </p>
  )
}
