import { Badge } from '@kirocrew/app-sdk/ui'
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { failure, type Board } from './api'
import type { Chats } from './chats'
import { InstallOutcome, InstallPanel } from './InstallPanel'
import { SetupChoices } from './SetupChoices'
import { StartPanel } from './StartPanel'
import type { Installed, SetupState } from './types'

interface Props {
  project: string
  board: Board
  /** Absent on a dashboard that cannot open a chat for an app. */
  chats?: Pick<Chats, 'begin'> | null
  /** How many pieces of work the project has; null while that is not known. */
  works?: number | null
  /** What the work in hand was begun with; null when no work is in hand. */
  wish?: string | null
  /** A chat was begun from the page, and the page is still here to show it. */
  onBegun?: (key: string) => void
  /** How AI-DLC is set up, each time that is read or changes; null while it is not known. */
  onState?: (state: SetupState | null) => void
  /** Work is in hand: the set-up, what the work was begun with and the start of new work are put away under one line, to be opened when wanted. */
  folded?: boolean
}

/**
 * Asks the backend how AI-DLC is set up in the project, and shows it. Where it
 * is not set up, it can be; where it is, work can start.
 */
export function SetupPanel({ project, board, chats, works = null, wish = null, onBegun, onState, folded = false }: Props) {
  const [state, setState] = useState<SetupState | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  /** How the set-up asked for from this page went. */
  const [done, setDone] = useState<Installed | null>(null)
  /** Counts the times the state was asked for again. */
  const [turn, setTurn] = useState(0)
  /** Whether what is put away is shown. */
  const [open, setOpen] = useState(false)
  const body = useId()
  // The page may hand a new function at any drawing: the state is told when it changes, not when the function does.
  const tell = useRef(onState)
  tell.current = onState
  useEffect(() => {
    tell.current?.(state)
  }, [state])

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
  }, [board, project, turn])

  const installed = (answer: Installed | null) => {
    setDone(answer)
    if (answer) setState(answer.state)
  }

  // The line that stands for what is put away says the few facts that matter while work goes on.
  const facts = problem
    ? '状態を読めませんでした'
    : state === null
      ? '読んでいます…'
      : state.installed
        ? [`スコープ ${state.problems.includes('flags') ? NOT_READ : (state.scope.value ?? NOT_CHOSEN)}`, `モデルの決まり ${state.problems.includes('models') ? NOT_READ : (state.models.preset ?? NOT_CHOSEN)}`].join('・')
        : ''
  return (
    <div className="ab-more" data-folded={folded ? '' : undefined}>
      {folded ? (
        <button type="button" className="ab-fold" aria-expanded={open} aria-controls={body} onClick={() => setOpen(!open)}>
          <span className="ab-fold-name">{chats ? '設定・作りたいもの' : '設定'}</span>
          {facts ? <span className="ab-fold-facts">{facts}</span> : null}
        </button>
      ) : null}
      {/* What is put away stays on the page: a wish half written is there when it is opened again. */}
      <div id={body} hidden={folded && !open}>
        {problem ? (
          <section className="ab-setup" aria-label="AI-DLC のセットアップ">
            <p role="alert">セットアップの状態を読めませんでした。{problem}</p>
          </section>
        ) : (
          <>
            <SetupStatus state={state}>
              {state && done ? <InstallOutcome done={done} /> : null}
              {state?.installed ? <SetupChoices project={project} board={board} state={state} onChanged={setState} /> : null}
              {state?.installed === false && state.cli.found ? (
                <InstallPanel project={project} board={board} state={state} onDone={installed} onStale={() => setTurn((before) => before + 1)} />
              ) : null}
            </SetupStatus>
            {state?.installed && chats ? <StartPanel project={project} chats={chats} scope={state.problems.includes('flags') ? null : state.scope.value} works={works} inHand={wish} onBegun={onBegun} /> : null}
          </>
        )}
      </div>
    </div>
  )
}

const GROUPS: Record<string, string> = { deciding: '決める', reviewing: 'レビューする', 'writing-up': 'まとめる' }
const SOURCES: Record<string, string> = { project: 'チームの設定', local: '自分だけの設定', global: 'この機械の設定' }
/** What each answer of the tool is for, in the page's words. */
const FACTS: Record<string, string> = { version: 'ツールの版', flags: 'スコープ', models: 'モデルの決まり' }
const NOT_READ = '読めませんでした'
const NOT_CHOSEN = '決めていません'

/** The setup state in words: set up or not, the default scope, the model preset. What could not be read is said so. */
export function SetupStatus({ state, children }: { state: SetupState | null; children?: ReactNode }) {
  if (state === null) {
    return (
      <section className="ab-setup" aria-label="AI-DLC のセットアップ">
        <p className="ab-muted">セットアップの状態を読んでいます…</p>
      </section>
    )
  }
  const unread = (answer: string) => state.problems.includes(answer)
  const source = SOURCES[state.scope.source]
  const scope = state.scope.value ? `${state.scope.value}${source ? `（${source}）` : ''}` : NOT_CHOSEN
  return (
    <section className="ab-setup" aria-label="AI-DLC のセットアップ">
      <dl className="ab-facts">
        <div className="ab-fact">
          <dt>AI-DLC</dt>
          <dd>
            {state.installed === null ? (
              <Badge variant="muted">不明</Badge>
            ) : state.installed ? (
              <Badge variant="ok">導入済み</Badge>
            ) : (
              <Badge variant="warn">未導入</Badge>
            )}
          </dd>
        </div>
        {state.installed ? (
          <>
            <div className="ab-fact">
              <dt>スコープ</dt>
              <dd>{unread('flags') ? NOT_READ : scope}</dd>
            </div>
            <div className="ab-fact">
              <dt>モデルの決まり</dt>
              <dd>{unread('models') ? NOT_READ : (state.models.preset ?? NOT_CHOSEN)}</dd>
            </div>
          </>
        ) : null}
        {state.cli.found ? (
          <div className="ab-fact">
            <dt>ツール</dt>
            <dd>{state.cli.version ? `aidlc ${state.cli.version}` : 'aidlc'}</dd>
          </div>
        ) : null}
      </dl>
      {!state.cli.found ? <p>この機械に AI-DLC のツール（aidlc）がありません。</p> : null}
      {state.cli.found && state.installed === false ? <p>このプロジェクトには、まだ AI-DLC が入っていません。</p> : null}
      {state.installed === null || state.problems.length > 0 ? (
        <p className="ab-warn" role="alert">
          {state.installed === null ? 'このプロジェクトに AI-DLC が入っているかどうかを読めませんでした。' : null}
          {state.problems.length > 0 ? `aidlc から読めなかったもの: ${state.problems.map((answer) => FACTS[answer] ?? answer).join('、')}。` : null}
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
      {children}
    </section>
  )
}
