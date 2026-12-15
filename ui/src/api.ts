// Calls to this app's own backend, through the dashboard's proxy.

import type { AppApi } from '@kirocrew/app-sdk'
import type { Approvals, Changed, Choice, DocumentList, DocumentText, FileSummary, Installed, Plan, Progress, QuestionFile, Setting, SetupState } from './types'

const BASE = '/apps/aidlc-board/api'

export interface Board {
  files(project: string): Promise<FileSummary[]>
  file(project: string, path: string): Promise<QuestionFile>
  answer(project: string, file: QuestionFile, id: string, choice: Choice): Promise<QuestionFile>
  /** How far each piece of work in the project has come, newest first. */
  progress(project: string): Promise<Progress[]>
  /** What the work AI-DLC is on waits for a person to do. Only read: the answer goes to a chat. */
  approvals(project: string): Promise<Approvals>
  /** The documents of one piece of work: the named one, or else the one AI-DLC is on. */
  documents(project: string, work?: { space: string; intent: string }): Promise<DocumentList>
  document(project: string, path: string): Promise<DocumentText>
  setup(project: string): Promise<SetupState>
  /** Record the default scope, the model preset, or both, in the project. */
  choose(project: string, choices: Partial<Record<Setting, string>>): Promise<Changed>
  /** What setting AI-DLC up for that harness would write in the project. Nothing is written. */
  plan(project: string, harness: string): Promise<Plan>
  /** Set AI-DLC up in the project for that harness, as the plan just read says. */
  install(project: string, harness: string): Promise<Installed>
}

export function board(api: Pick<AppApi, 'get' | 'post'>): Board {
  const query = (fields: Record<string, string>) => new URLSearchParams(fields).toString()
  return {
    async files(project) {
      const answer = await api.get<{ files: FileSummary[] }>(`${BASE}/questions?${query({ project })}`)
      return answer.files
    },
    file(project, path) {
      return api.get<QuestionFile>(`${BASE}/questions/file?${query({ project, path })}`)
    },
    answer(project, file, id, choice) {
      return api.post<QuestionFile>(`${BASE}/questions/answer`, {
        project,
        path: file.path,
        version: file.version,
        id,
        selected: choice.selected,
        note: choice.note.trim(),
      })
    },
    async progress(project) {
      const answer = await api.get<{ records?: Progress[] }>(`${BASE}/progress?${query({ project })}`)
      // An answer without the list is an answer with no work: the page counts on a list.
      return Array.isArray(answer?.records) ? answer.records : []
    },
    async approvals(project) {
      const answer = await api.get<Approvals>(`${BASE}/approvals?${query({ project })}`)
      return { work: answer.work ?? null, way: answer.way ?? null, approvals: Array.isArray(answer.approvals) ? answer.approvals : [] }
    },
    documents(project, work) {
      return api.get<DocumentList>(`${BASE}/documents?${query(work ? { project, space: work.space, intent: work.intent } : { project })}`)
    },
    document(project, path) {
      return api.get<DocumentText>(`${BASE}/documents/file?${query({ project, path })}`)
    },
    setup(project) {
      return api.get<SetupState>(`${BASE}/setup?${query({ project })}`)
    },
    choose(project, choices) {
      return api.post<Changed>(`${BASE}/setup/choices`, { project, ...choices })
    },
    plan(project, harness) {
      return api.get<Plan>(`${BASE}/setup/plan?${query({ project, harness })}`)
    },
    install(project, harness) {
      return api.post<Installed>(`${BASE}/setup/install`, { project, harness })
    },
  }
}

export interface Failure {
  status: number
  /** The backend's short name for what went wrong, such as `conflict`. */
  code: string
  message: string
}

const MESSAGES: Record<string, string> = {
  conflict: 'ファイルが変わっていました。読み直したので、もう一度選んでください。',
  person_only: 'これは、この画面を開いている本人だけができます。',
  not_found: '見つかりませんでした。',
  server_error: 'バックエンドで問題が起きました。もう一度試してください。',
  not_from_gateway: 'Kiro Crew を通していない呼び出しは受け付けません。',
  file_error: 'ファイルを読み書きできませんでした。',
  too_large: '送る内容が大きすぎます。',
  not_set_up: 'このプロジェクトに AI-DLC が入っていることを確かめられませんでした。',
  busy: 'ほかの変更を書いているところです。少し待って、もう一度試してください。',
  home_folder: 'ホームフォルダと、その上のフォルダには入れられません。プロジェクトのフォルダを選んでください。',
  inside_records: 'このフォルダは、AI-DLC が記録を置く aidlc フォルダの中です。その上にある、プロジェクトのフォルダを選んでください。',
  no_tool: 'この機械に AI-DLC のツール（aidlc）がありません。',
  already_set_up: 'このプロジェクトには、もう AI-DLC が入っています。',
  state_unread: 'このプロジェクトに AI-DLC が入っているかどうかを読めませんでした。',
  no_plan: '書きこむ内容を、もう一度見てください。',
}

/**
 * Turn a thrown error into something to show. This app's backend answers
 * `{error: <short name>, message}`; the dashboard's own routes answer
 * `{error: <words>, code: <short name>}`.
 */
export function failure(error: unknown): Failure {
  const status = typeof (error as { status?: unknown })?.status === 'number' ? (error as { status: number }).status : 0
  let code = ''
  let detail = ''
  try {
    const body = JSON.parse(String((error as { body?: unknown })?.body ?? '')) as { error?: unknown; message?: unknown; code?: unknown }
    const text = (value: unknown) => (typeof value === 'string' ? value : '')
    code = text(body.code) || text(body.error)
    detail = text(body.code) ? text(body.error) : text(body.message)
  } catch {
    // Not a JSON answer: a network failure, or an error page from somewhere else.
  }
  const message = MESSAGES[code] ?? (detail ? `できませんでした（${detail}）` : '通信に失敗しました。もう一度試してください。')
  return { status, code, message }
}
