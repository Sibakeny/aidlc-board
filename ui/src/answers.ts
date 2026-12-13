// What a person has picked on one question card, before it is saved.

import type { Choice, Item } from './types'

/** The letter of the "Other (please specify)" option. */
export const OTHER = 'X'

export const NOTHING: Choice = { selected: [], note: '' }

/** The choice the file holds now. */
export function choiceOf(item: Item): Choice {
  return { selected: [...item.selected], note: item.note }
}

/** Free text goes with lettered options, or stands alone when there are no options. */
export function takesNote(item: Item): boolean {
  return item.lettered || item.options.length === 0
}

/** Pick an option: one of them, or any number when the question takes several. */
export function pick(item: Item, choice: Choice, key: string): Choice {
  if (!item.multiple) return { ...choice, selected: [key] }
  const wanted = choice.selected.includes(key)
    ? choice.selected.filter((picked) => picked !== key)
    : [...choice.selected, key]
  return { ...choice, selected: item.options.map((option) => option.key).filter((k) => wanted.includes(k)) }
}

/** Type free text. With nothing picked, free text is the Other option's text. */
export function write(item: Item, choice: Choice, note: string): Choice {
  const hasOther = item.lettered && item.options.some((option) => option.key === OTHER)
  const selected = note.trim() && choice.selected.length === 0 && hasOther ? [OTHER] : choice.selected
  return { selected, note }
}

/** True when the choice is what the file already says. */
export function same(item: Item, choice: Choice): boolean {
  return (
    choice.note.trim() === item.note &&
    choice.selected.length === item.selected.length &&
    choice.selected.every((key, index) => key === item.selected[index])
  )
}

/** What still has to be filled in before the choice can be saved, if anything. */
export function missing(item: Item, choice: Choice): string | null {
  if (item.lettered && choice.selected.includes(OTHER) && !choice.note.trim()) {
    return '「その他」を選んだときは、内容を書いてください。'
  }
  return null
}
