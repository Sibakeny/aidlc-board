import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { QuestionCard } from '../src/QuestionCard'
import type { Item } from '../src/types'
import { item } from './sample'

afterEach(cleanup)

const save = () => screen.getByRole('button', { name: '保存' }) as HTMLButtonElement
const option = (name: RegExp) => screen.getByRole('radio', { name }) as HTMLInputElement
const note = () => screen.getByRole('textbox') as HTMLInputElement

describe('a question card', () => {
  it('shows the question, its context and its options', () => {
    render(<QuestionCard item={item('Q1')} onSave={vi.fn()} />)
    expect(screen.getByRole('heading', { name: '通知はいつ送りますか？' })).toBeTruthy()
    expect(screen.getByText('プロダクト')).toBeTruthy()
    expect(screen.getByText(/朝にまとめて送ると静かですが/)).toBeTruthy()
    expect(screen.getAllByRole('radio')).toHaveLength(4)
    expect(option(/急ぎだけすぐ送り/).checked).toBe(true)
    expect(screen.getByText('回答済み')).toBeTruthy()
  })

  it('hands the question number and the picked option to save', () => {
    const onSave = vi.fn()
    render(<QuestionCard item={item('Q3')} onSave={onSave} />)
    expect(screen.getByText('未回答')).toBeTruthy()
    expect(save().disabled).toBe(true) // nothing picked yet

    fireEvent.click(option(/変えたい/))
    fireEvent.click(save())

    expect(onSave).toHaveBeenCalledTimes(1)
    expect(onSave).toHaveBeenCalledWith('Q3', { selected: ['B'], note: '' })
  })

  it('hands a changed answer to save, and nothing when unchanged', () => {
    const onSave = vi.fn()
    render(<QuestionCard item={item('Q1')} onSave={onSave} />)
    expect(save().disabled).toBe(true)
    fireEvent.click(option(/朝にまとめて送る$/))
    fireEvent.click(save())
    expect(onSave).toHaveBeenCalledWith('Q1', { selected: ['A'], note: '' })
  })

  it('takes several options when the question says so', () => {
    const several: Item = { ...item('Q3'), multiple: true }
    const onSave = vi.fn()
    render(<QuestionCard item={several} onSave={onSave} />)
    const boxes = screen.getAllByRole('checkbox')
    fireEvent.click(boxes[1])
    fireEvent.click(boxes[0])
    fireEvent.click(save())
    expect(onSave).toHaveBeenCalledWith('Q3', { selected: ['A', 'B'], note: '' })
  })

  it('saves free text as the Other option', () => {
    const onSave = vi.fn()
    render(<QuestionCard item={item('Q3')} onSave={onSave} />)
    fireEvent.change(note(), { target: { value: '別の形にしたい' } })
    expect(option(/Other/).checked).toBe(true)
    fireEvent.click(save())
    expect(onSave).toHaveBeenCalledWith('Q3', { selected: ['X'], note: '別の形にしたい' })
  })

  it('does not save Other without its text', () => {
    render(<QuestionCard item={item('Q3')} onSave={vi.fn()} />)
    fireEvent.click(option(/Other/))
    expect(save().disabled).toBe(true)
    expect(screen.getByText(/内容を書いてください/)).toBeTruthy()
  })

  it('answers a confirmation with the option words, and offers no free text', () => {
    const onSave = vi.fn()
    render(<QuestionCard item={item('section-5')} onSave={onSave} />)
    expect(screen.queryByRole('textbox')).toBeNull()
    fireEvent.click(option(/Request changes/))
    fireEvent.click(save())
    expect(onSave).toHaveBeenCalledWith('section-5', { selected: ['Request changes'], note: '' })
  })

  it('clears a choice', () => {
    const onSave = vi.fn()
    render(<QuestionCard item={item('Q1')} onSave={onSave} />)
    fireEvent.click(screen.getByRole('button', { name: '選択を外す' }))
    fireEvent.click(save())
    expect(onSave).toHaveBeenCalledWith('Q1', { selected: [], note: '' })
  })

  it('shows a record AI-DLC wrote without anything to change', () => {
    render(<QuestionCard item={item('section-6')} onSave={vi.fn()} />)
    expect(screen.getByText('読むだけ')).toBeTruthy()
    expect(screen.queryByRole('radio')).toBeNull()
    expect(screen.queryByRole('textbox')).toBeNull()
    expect(screen.queryByRole('button', { name: '保存' })).toBeNull()
  })

  it('cannot be pressed twice while saving, and shows why a save failed', () => {
    const onSave = vi.fn()
    const { rerender } = render(<QuestionCard item={item('Q3')} onSave={onSave} />)
    fireEvent.click(option(/変えたい/))
    rerender(<QuestionCard item={item('Q3')} busy onSave={onSave} />)
    fireEvent.click(save())
    expect(onSave).not.toHaveBeenCalled()
    rerender(<QuestionCard item={item('Q3')} error="保存できませんでした" onSave={onSave} />)
    expect(screen.getByRole('alert').textContent).toBe('保存できませんでした')
  })

  it('shows text from the file as text, never as page markup', () => {
    const hostile: Item = { ...item('Q3'), title: '<img src=x onerror=alert(1)>', context: '<script>alert(1)</script>' }
    const { container } = render(<QuestionCard item={hostile} onSave={vi.fn()} />)
    expect(container.querySelector('img, script')).toBeNull()
    expect(screen.getByRole('heading').textContent).toBe('<img src=x onerror=alert(1)>')
  })
})
