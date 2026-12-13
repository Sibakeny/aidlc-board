import { describe, expect, it } from 'vitest'
import { NOTHING, choiceOf, missing, pick, same, takesNote, write } from '../src/answers'
import type { Item } from '../src/types'
import { item } from './sample'

const several: Item = { ...item('Q1'), multiple: true, selected: [], note: '', answer: '', answered: false }

describe('picking options', () => {
  it('starts from what the file says', () => {
    expect(choiceOf(item('Q1'))).toEqual({ selected: ['C'], note: '' })
    expect(choiceOf(item('Q2'))).toEqual({ selected: ['C'], note: '（おすすめ: A。その日は止める）' })
    expect(choiceOf(item('Q3'))).toEqual(NOTHING)
  })

  it('keeps one option on a question that takes one', () => {
    const first = pick(item('Q3'), NOTHING, 'A')
    expect(first.selected).toEqual(['A'])
    expect(pick(item('Q3'), first, 'B').selected).toEqual(['B'])
  })

  it('adds and removes options, in the options own order, on a question that takes several', () => {
    const picked = pick(several, pick(several, NOTHING, 'C'), 'A')
    expect(picked.selected).toEqual(['A', 'C'])
    expect(pick(several, picked, 'C').selected).toEqual(['A'])
  })

  it('treats free text with nothing picked as the Other option', () => {
    expect(write(item('Q3'), NOTHING, '別の形')).toEqual({ selected: ['X'], note: '別の形' })
    expect(write(item('Q3'), { selected: ['A'], note: '' }, 'ただし来月から')).toEqual({ selected: ['A'], note: 'ただし来月から' })
    expect(write(item('Q3'), NOTHING, '   ').selected).toEqual([])
  })

  it('asks for the text when Other is picked without any', () => {
    expect(missing(item('Q3'), { selected: ['X'], note: ' ' })).toMatch('その他')
    expect(missing(item('Q3'), { selected: ['X'], note: '別の形' })).toBeNull()
    expect(missing(item('Q3'), { selected: ['A'], note: '' })).toBeNull()
  })

  it('knows when nothing was changed', () => {
    expect(same(item('Q1'), { selected: ['C'], note: '' })).toBe(true)
    expect(same(item('Q1'), { selected: ['C'], note: ' ' })).toBe(true)
    expect(same(item('Q1'), { selected: ['B'], note: '' })).toBe(false)
    expect(same(item('Q1'), { selected: ['C'], note: '補足' })).toBe(false)
  })

  it('offers free text only where the file takes it', () => {
    expect(takesNote(item('Q1'))).toBe(true)
    expect(takesNote(item('section-5'))).toBe(false) // answered with the option's exact words
  })
})
