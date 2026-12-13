import { Badge } from '@kirocrew/app-sdk/ui'
import { useEffect, useState } from 'react'
import { failure, type Board } from './api'
import type { SetupState } from './types'

interface Props {
  project: string
  board: Board
}

/** Asks the backend how AI-DLC is set up in the project, and shows it. */
export function SetupPanel({ project, board }: Props) {
  const [state, setState] = useState<SetupState | null>(null)
  const [problem, setProblem] = useState<string | null>(null)

  useEffect(() => {
    let current = true
    setState(null)
    setProblem(null)
    board.setup(project).then(
      (loaded) => current && setState(loaded),
      (error) => current && setProblem(failure(error).message),
    )
    return () => {
      current = false
    }
  }, [board, project])

  if (problem) {
    return (
      <section className="ab-setup" aria-label="AI-DLC のセットアップ">
        <p role="alert">セットアップの状態を読めませんでした。{problem}</p>
      </section>
    )
  }
  return <SetupStatus state={state} />
}

const GROUPS: Record<string, string> = { deciding: '決める', reviewing: 'レビューする', 'writing-up': 'まとめる' }
const SOURCES: Record<string, string> = { project: 'チームの設定', local: '自分だけの設定', global: 'この機械の設定' }

/** The setup state in words: set up or not, the default scope, the model preset. */
export function SetupStatus({ state }: { state: SetupState | null }) {
  if (state === null) {
    return (
      <section className="ab-setup" aria-label="AI-DLC のセットアップ">
        <p className="ab-muted">セットアップの状態を読んでいます…</p>
      </section>
    )
  }
  const source = SOURCES[state.scope.source]
  return (
    <section className="ab-setup" aria-label="AI-DLC のセットアップ">
      <dl className="ab-facts">
        <div className="ab-fact">
          <dt>AI-DLC</dt>
          <dd>{state.installed ? <Badge variant="ok">導入済み</Badge> : <Badge variant="warn">未導入</Badge>}</dd>
        </div>
        {state.installed ? (
          <>
            <div className="ab-fact">
              <dt>スコープ</dt>
              <dd>{state.scope.value ? `${state.scope.value}${source ? `（${source}）` : ''}` : '決めていません'}</dd>
            </div>
            <div className="ab-fact">
              <dt>モデルの決まり</dt>
              <dd>{state.models.preset ?? '決めていません'}</dd>
            </div>
          </>
        ) : null}
      </dl>
      {!state.cli.found ? <p>この機械に AI-DLC のツール（aidlc）がありません。</p> : null}
      {state.cli.found && !state.installed ? <p>このプロジェクトには、まだ AI-DLC が入っていません。</p> : null}
      {state.problems.length > 0 ? (
        <p className="ab-warn" role="alert">
          一部の設定を読めませんでした（{state.problems.join('、')}）。
        </p>
      ) : null}
      {state.models.agents.length > 0 ? (
        <details>
          <summary>エージェントごとのモデルと強さ（{state.models.agents.length}）</summary>
          <table className="ab-table">
            <thead>
              <tr>
                <th scope="col">エージェント</th>
                <th scope="col">役割</th>
                <th scope="col">モデル</th>
                <th scope="col">強さ</th>
              </tr>
            </thead>
            <tbody>
              {state.models.agents.map((agent) => (
                <tr key={agent.agent}>
                  <td>{agent.agent}</td>
                  <td>{GROUPS[agent.group] ?? agent.group}</td>
                  <td>{agent.model === 'inherit' ? 'チャットと同じ' : agent.model}</td>
                  <td>{agent.effort}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      ) : null}
    </section>
  )
}
