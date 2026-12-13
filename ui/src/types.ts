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

/** What a person picked for one item: option keys and free text. */
export interface Choice {
  selected: string[]
  note: string
}
