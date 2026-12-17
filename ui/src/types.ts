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

/** How far one stage is: AI-DLC's own words for the six boxes of `aidlc-state.md`. */
export type StageState = 'pending' | 'in-progress' | 'awaiting-approval' | 'revising' | 'completed' | 'skipped'

export interface Stage {
  /** The phase the stage belongs to, in lower case; empty when the file names none. */
  phase: string
  name: string
  state: StageState
  /** The plan for the stage: run it, leave it out, or (empty) not readable. */
  plan: 'execute' | 'skip' | ''
}

/** One piece of work and how far it has come, read from its `aidlc-state.md`. See backend/progress.py. */
export interface Progress {
  space: string
  /** The folder of the piece of work: `<YYMMDD>-<label>`. */
  intent: string
  /** The piece of work AI-DLC is on now, on this machine. */
  active: boolean
  title: string
  /** What the active piece of work was begun with, in full, as AI-DLC keeps it; '' for the others. */
  wish: string
  scope: string
  started: string
  phases: Array<{ name: string; status: 'pending' | 'active' | 'verified' | 'skipped' | '' }>
  stages: Stage[]
  /** Of the stages this work runs: how many there are, and how many are done. */
  counts: { planned: number; completed: number }
  current: { phase: string; stage: string; next: string; status: string; updated: string }
  /** The unit of work Construction is on, when the work is split into units. */
  unit: { name: string; stage: string; state: string } | null
  /**
   * The stages Construction takes one unit at a time through, while the work is in them; null otherwise.
   * The file's current and next stage then stay on the first of them: `stage` is the one the unit in work is on, '' when the file does not say.
   */
  walk: { stages: string[]; stage: string } | null
  /** The work was set aside (AI-DLC's park) at the stage it is on: AI-DLC does nothing more with it until the person comes back to it. */
  parked: boolean
}

/** One `.md` file under a phase folder of a piece of work. See `documents` in backend/records.py. */
export interface DocumentFile {
  /** The file's path under the project's `aidlc/` folder, in forward slashes. */
  path: string
  phase: string
  /** The unit of work the file belongs to; empty when it belongs to none. */
  unit: string
  /** The stage whose folder the file is in; empty when no folder above it has a stage's name. */
  stage: string
  /** The folders between the stage and the file, such as `reviews`. */
  folder: string
  /** The file's name without `.md`. */
  name: string
  /** A stage's output, a review of it, a question file, or the stage's own diary. */
  kind: 'document' | 'review' | 'questions' | 'memory'
  /** The file's first top heading; empty when it has none near its start. */
  title: string
  bytes: number
}

/** The documents of one piece of work, and the pieces of work there are to choose from. */
export interface DocumentList {
  project: string
  /** The piece of work the documents are of; both empty when the project has none. */
  space: string
  intent: string
  records: Array<{ space: string; intent: string; active: boolean; title: string }>
  documents: DocumentFile[]
  /** There are more documents than are listed. */
  cut: boolean
}

/** A stage of the work in hand whose documents one part of the page asks another to show. */
export interface StageDocuments {
  stage: string
  /** The unit of work the stage is run for, or '' when it is run for the whole work. */
  unit: string
  /** The one document to open, by its name without `.md`; the stage's first document when none is named. */
  name?: string
  /** What the page calls the document named, such as 「計画の文書」. */
  label?: string
}

/** A stage of the work in hand whose documents are ready: AI-DLC waits for the person to approve them or ask for changes. */
export interface GateApproval {
  kind: 'gate'
  phase: string
  stage: string
  /** The unit of work the stage is being run for, or '' when it is run for the whole work. */
  unit: string
  /** The stages this one approval answers together, this one among them, when AI-DLC says there are several; none otherwise. */
  together: string[]
}

/** AI-DLC's question before it builds from a code plan. The words are AI-DLC's own: they are shown, never run. */
export interface PlanApproval {
  kind: 'plan'
  phase: string
  stage: string
  /** The units whose plans the question asks about; none when the plan is the whole work's. */
  units: string[]
  question: string
  /** The answers AI-DLC offers, in its own words. */
  choices: string[]
  /** When AI-DLC last showed the question, as it wrote the time; '' when it did not. */
  asked: string
}

/**
 * A question AI-DLC asked in the chat and has no answer to yet, as its log of the work tells it.
 * The words are AI-DLC's own: they are shown, never run.
 */
export interface AskedApproval {
  kind: 'ask'
  /** AI-DLC's word for the kind of question: `answer-mode`, `summary-confirmation`, `stage-question`, and others. */
  type: string
  phase: string
  stage: string
  /** The unit of work the question is about, or '' when it is about none. */
  unit: string
  question: string
  /** The answers AI-DLC offered, in its own words; sometimes only the letters of the choices in the question file. */
  choices: string[]
  /** The question file the question is about, by its path under `aidlc/`; '' when it names none. */
  file: string
  /** When AI-DLC asked, as it wrote the time. */
  asked: string
  /** How many other questions wait on the same reply. */
  more: number
  /** AI-DLC's summary of the stage's answers, as Markdown, when it asks whether they look correct and the question file holds it; else ''. */
  summary: string
}

/** The stage's question file, whose answers AI-DLC has yet to take up: some are still to be written, or all are written and AI-DLC has yet to be told so. */
export interface AnswersApproval {
  kind: 'answers'
  phase: string
  stage: string
  unit: string
  /** The question file, by its path under `aidlc/`. */
  path: string
  /** How many questions the file has. */
  total: number
  /** How many of the file's entries still lack an answer. At none, the person tells AI-DLC that the answers are written. */
  open: number
}

/** A question of AI-DLC's own whose words are in no file: only the chat shows it. */
export interface ChatApproval {
  kind: 'chat'
  /** AI-DLC's name for the question, such as `scope-confirm`. */
  type: string
  stage: string
}

export type Approval = GateApproval | PlanApproval | AskedApproval | AnswersApproval | ChatApproval

/** How the person answers a stage's questions: asked one by one in the chat, written in the question file, or talked through in the chat. */
export type Way = 'guide' | 'file' | 'chat'

/** What the piece of work AI-DLC is on waits for a person to do. `work` is null when AI-DLC is on none. */
export interface Approvals {
  work: { space: string; intent: string; title: string } | null
  /** The way the person said they answer; null when the work's log names none. */
  way: Way | null
  approvals: Approval[]
}

/** One document with its text. The text is Markdown someone else wrote: it is drawn, never run. */
export interface DocumentText extends Omit<DocumentFile, 'bytes'> {
  space: string
  intent: string
  text: string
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
  /** The tools AI-DLC can be set up for from here, by the tool's own short names; the backend refuses any other. */
  harnesses: string[]
}

/** What setting AI-DLC up would write, as the tool's dry run says. Nothing is written by asking. */
export interface Plan {
  harness: string
  /** The tool's own word; null when its answer could not be read. */
  ok: boolean | null
  /** The tool's own words. */
  message: string
  /** How many paths the tool would create, change, add to, leave alone, remove, or refuses to replace. */
  counts: Record<'create' | 'update' | 'merge' | 'preserve' | 'remove' | 'conflict', number> | null
  /** The top names in the project the tool would write under. */
  places: string[]
  /** Paths the tool refuses to replace: files of the person's own. The first few. */
  conflicts: string[]
  /** This plan can be applied as it is. */
  ready: boolean
}

/** How setting AI-DLC up went. `ok` is null when the tool's answer could not be read. */
export interface Installed {
  result: {
    harness: string
    ok: boolean | null
    /** The tool's own words: what it did and what to do next, or why it refused. */
    message: string
    /** What the tool adds for the person to know. */
    notes: string[]
  }
  /** The setup state, read again afterwards. */
  state: SetupState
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
