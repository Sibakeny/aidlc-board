// The backend's own answers for the sample question file, kept equal to the
// backend by tests/test_ui_contract.py.

import answers from './backend-answers.json'
import type { ChangeResult, FileSummary, Item, QuestionFile, SetupState } from '../src/types'

export const FILES = answers.files as FileSummary[]
export const FILE = answers.file as QuestionFile
/** The setup state for: no tool on the machine, a tool with no readable answer, a folder without AI-DLC, right after setup, and with choices made. */
export const SETUP = answers.setup as Record<'missing' | 'unread' | 'absent' | 'fresh' | 'chosen', SetupState>

/** How one change went, as the backend reads the tool's answer: recorded, refused, and not readable. */
export const RESULTS = answers.results as Record<'saved' | 'refused' | 'unread', Pick<ChangeResult, 'ok' | 'message'>>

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
