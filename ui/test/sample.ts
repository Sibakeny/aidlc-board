// The backend's own answers for the sample question file, kept equal to the
// backend by tests/test_ui_contract.py.

import answers from './backend-answers.json'
import type { Approvals, ChangeResult, DocumentList, DocumentText, FileSummary, Installed, Item, Plan, Progress, QuestionFile, SetupState } from '../src/types'

export const FILES = answers.files as FileSummary[]
export const FILE = answers.file as QuestionFile
/** The sample project's two pieces of work, newest first; AI-DLC is on the first. */
export const PROGRESS = answers.progress as Progress[]
/** What the newer piece of work waits for: one stage's gate, and then the same with AI-DLC's code plan question. */
export const APPROVALS = answers.approvals as Approvals
export const APPROVALS_WITH_PLAN = answers.approvals_with_plan as Approvals
/**
 * What the work waits for while its stage is worked on: AI-DLC asks how to answer (`way`), asks one question with its
 * choices in words (`one`), asks several by letter (`batch`), asks whether the answers look correct (`summary`), has every
 * answer written and has not heard (`answers`; `unsaid` is the same in a work whose log names no way to answer), and
 * asks something only the chat shows (`chat`).
 */
export const WAITING = answers.waiting as Record<'way' | 'one' | 'batch' | 'summary' | 'open' | 'answers' | 'unsaid' | 'chat', Approvals>
/** The documents of the newer piece of work, of the older one, and one document's text. `project` is added by the route. */
export const DOCUMENTS = { project: '/work/demo', ...answers.documents } as DocumentList
export const OLDER_DOCUMENTS = { project: '/work/demo', ...answers.older_documents } as DocumentList
export const DOCUMENT = answers.document as DocumentText
/** The setup state for: no tool on the machine, a tool with no readable answer, a folder without AI-DLC, right after setup, and with choices made. */
export const SETUP = answers.setup as Record<'missing' | 'unread' | 'absent' | 'fresh' | 'chosen', SetupState>

/** How one change went, as the backend reads the tool's answer: recorded, refused, and not readable. */
export const RESULTS = answers.results as Record<'saved' | 'refused' | 'unread', Pick<ChangeResult, 'ok' | 'message'>>

/** What a set-up for `claude` would write: in an empty folder, over a file of the person's own, and when the tool's answer could not be read. */
export const PLANS = answers.plans as Record<'ready' | 'conflict' | 'unread', Plan>

/** How applying that plan went: set up, refused because the folder changed, and not readable (with the folder set up all the same). */
export const INSTALLS = answers.installs as Record<'done' | 'changed' | 'unread', Installed>

export function item(id: string, file: QuestionFile = FILE): Item {
  const found = file.items.find((candidate) => candidate.id === id)
  if (!found) throw new Error(`no item ${id} in the sample file`)
  return found
}

/** The sample file after one item was answered, the way the backend would send it back. */
export function answered(id: string, selected: string[], note: string, answer: string): QuestionFile {
  return {
    ...FILE,
    version: 'version-after-saving',
    unanswered: FILE.unanswered - (item(id).answered ? 0 : 1),
    items: FILE.items.map((candidate) => (candidate.id === id ? { ...candidate, selected, note, answer, answered: true } : candidate)),
  }
}
