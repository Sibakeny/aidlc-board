// What the backend sends for question files. See backend/records.py and backend/questions.py.

export interface Option {
  /** The letter (`A`), or the option's own words when it has no letter. */
  key: string
  text: string
  detail: string
}

export interface Item {
  id: string
  kind: 'question' | 'confirmation' | 'record'
  title: string
  tag: string | null
  context: string
  options: Option[]
  /** Options are picked by letter, and free text may follow the letters. */
  lettered: boolean
  multiple: boolean
  answer: string
  selected: string[]
  note: string
  problem: string | null
  answered: boolean
  writable: boolean
}

export interface FileSummary {
  path: string
  space: string
  intent: string
  phase: string
  unit: string
  stage: string
  total: number
  unanswered: number
}

export interface QuestionFile extends FileSummary {
  /** Names the bytes that were read; an answer is refused when the file has changed since. */
  version: string
  items: Item[]
}

/** How AI-DLC is set up in a project, as the `aidlc` tool reports it. See backend/aidlc_cli.py. */
export interface SetupState {
  /** The `aidlc` tool on this machine. */
  cli: { found: boolean; version: string | null }
  /** AI-DLC is set up in the project; null when the tool's answers could not be read. */
  installed: boolean | null
  harness: string | null
  /** The default scope; `value` is null while none is chosen. */
  scope: { value: string | null; source: string }
  models: { preset: string | null; agents: AgentModel[] }
  /** The answers (`version`, `flags`, `models`) that could not be read: their facts are unknown, not "not chosen". */
  problems: string[]
  /** The values the backend takes for each setting; it refuses any other. */
  choices: Record<Setting, string[]>
}

/** A setting a person can choose from the page: the default scope, the model preset. */
export type Setting = 'scope' | 'preset'

/** How recording one choice went. `ok` is null when the tool's answer could not be read. */
export interface ChangeResult {
  setting: Setting
  value: string
  ok: boolean | null
  /** The tool's own words. */
  message: string
}

export interface Changed {
  results: ChangeResult[]
  /** The setup state, read again after the changes. */
  state: SetupState
}

export interface AgentModel {
  agent: string
  group: string
  model: string
  effort: string
}

/** What a person picked for one item: option keys and free text. */
export interface Choice {
  selected: string[]
  note: string
}
