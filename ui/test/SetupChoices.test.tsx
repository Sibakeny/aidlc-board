import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SetupChoices } from '../src/SetupChoices'
import { SetupPanel } from '../src/SetupPanel'
import type { Board } from '../src/api'
import type { Changed, SetupState } from '../src/types'
import { RESULTS, SETUP } from './sample'

afterEach(cleanup)

const PROJECT = '/work/demo'
const radio = (name: RegExp) => screen.getByRole('radio', { name }) as HTMLInputElement
const save = () => screen.getByRole('button', { name: '保存' }) as HTMLButtonElement
const fact = (name: string) => (screen.getByText(name, { selector: 'dt' }).parentElement as HTMLElement).textContent

function refusal(status: number, error: string) {
  return Object.assign(new Error(`API ${status}`), { status, body: JSON.stringify({ error, message: error }) })
}

/** A page with the choices form, on a backend that answers a change with `answer`. */
function form(state: SetupState, answer: Changed | Error) {
  const choose = vi.fn(async (_project: string, _choices: object) => {
    if (answer instanceof Error) throw answer
    return answer
  })
  const onChanged = vi.fn()
  render(<SetupChoices project={PROJECT} board={{ choose } as unknown as Board} state={state} onChanged={onChanged} />)
  return { choose, onChanged }
}

describe('choosing the scope and the model preset', () => {
  it('offers the values the backend takes, with the current ones picked', () => {
    form(SETUP.chosen, new Error('not called'))
    expect(screen.getAllByRole('radio')).toHaveLength(SETUP.chosen.choices.scope.length + SETUP.chosen.choices.preset.length)
    expect(within(screen.getByRole('group', { name: 'スコープ' })).getAllByRole('radio')).toHaveLength(11)
    expect(within(screen.getByRole('group', { name: 'モデルの決まり' })).getAllByRole('radio')).toHaveLength(3)
    expect(radio(/^poc/).checked).toBe(true)
    expect(radio(/^minimal/).checked).toBe(true)
    expect(radio(/^express/).checked).toBe(false)
    expect(radio(/^express/).parentElement?.textContent).toMatch('いちばん軽い')
    expect(save().disabled).toBe(true) // nothing to record yet
  })

  it('sends only what was changed, and shows the state the backend read afterwards', async () => {
    const after = { ...SETUP.chosen, scope: { value: 'express', source: 'project' } }
    const { choose, onChanged } = form(SETUP.chosen, { results: [{ setting: 'scope', value: 'express', ...RESULTS.saved }], state: after })

    fireEvent.click(radio(/^express/))
    expect(save().disabled).toBe(false)
    fireEvent.click(save())

    await waitFor(() => expect(onChanged).toHaveBeenCalledWith(after))
    expect(choose.mock.calls).toEqual([[PROJECT, { scope: 'express' }]])
  })

  it('records the first choices of a project and shows them', async () => {
    const choose = vi.fn(async (): Promise<Changed> => ({
      results: [
        { setting: 'scope', value: 'poc', ...RESULTS.saved },
        { setting: 'preset', value: 'minimal', ...RESULTS.saved },
      ],
      state: SETUP.chosen,
    }))
    render(<SetupPanel project={PROJECT} board={{ setup: async () => SETUP.fresh, choose } as unknown as Board} />)
    expect(await screen.findByText('設定を変える')).toBeTruthy()
    expect((screen.getByText('設定を変える').parentElement as HTMLDetailsElement).open).toBe(true) // nothing is chosen yet
    expect(fact('スコープ')).toBe('スコープ決めていません')

    fireEvent.click(radio(/^poc/))
    fireEvent.click(radio(/^minimal/))
    fireEvent.click(save())

    await waitFor(() => expect(fact('スコープ')).toBe('スコープpoc（チームの設定）'))
    expect(fact('モデルの決まり')).toBe('モデルの決まりminimal')
    expect(choose).toHaveBeenCalledWith(PROJECT, { scope: 'poc', preset: 'minimal' })
    expect(screen.getAllByRole('status').map((line) => line.textContent)).toEqual(['スコープを poc にしました。', 'モデルの決まりを minimal にしました。'])
    expect(save().disabled).toBe(true)
  })

  it('says so, in the tool\'s own words, when the tool refuses a choice', async () => {
    form(SETUP.fresh, { results: [{ setting: 'scope', value: 'workshop', ...RESULTS.refused }], state: SETUP.fresh })
    fireEvent.click(radio(/^workshop/))
    fireEvent.click(save())
    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toMatch('スコープは変えられませんでした。')
    expect(alert.textContent).toMatch('must be one of the installed scopes')
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('claims nothing when the tool\'s answer could not be read', async () => {
    form(SETUP.fresh, { results: [{ setting: 'preset', value: 'balanced', ...RESULTS.unread }], state: SETUP.fresh })
    fireEvent.click(radio(/^balanced/))
    fireEvent.click(save())
    expect((await screen.findByRole('alert')).textContent).toBe('モデルの決まりを変えられたかどうか、読めませんでした。上の表示を確かめてください。')
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('says when another setting still wins over the recorded one', async () => {
    const choose = vi.fn(async (): Promise<Changed> => ({ results: [{ setting: 'scope', value: 'express', ...RESULTS.saved }], state: SETUP.chosen }))
    render(<SetupPanel project={PROJECT} board={{ setup: async () => SETUP.chosen, choose } as unknown as Board} />)
    fireEvent.click(await screen.findByRole('radio', { name: /^express/ }))
    fireEvent.click(save())
    expect((await screen.findByRole('status')).textContent).toBe('スコープを express にしました。ただし、別の設定が先に効いています（今は poc）。')
  })

  it('does not guess what is in use when the state after a change could not be read', async () => {
    const after = { ...SETUP.chosen, scope: { value: null, source: '' }, problems: ['flags'] }
    const choose = vi.fn(async (): Promise<Changed> => ({ results: [{ setting: 'scope', value: 'express', ...RESULTS.saved }], state: after }))
    render(<SetupPanel project={PROJECT} board={{ setup: async () => SETUP.chosen, choose } as unknown as Board} />)
    fireEvent.click(await screen.findByRole('radio', { name: /^express/ }))
    fireEvent.click(save())
    const line = await screen.findByRole('status')
    expect(line.textContent).toBe('スコープを express にしました。変えたあとの状態は読めませんでした。上の表示を確かめてください。')
    expect(line.textContent).not.toMatch('未設定')
    expect(fact('スコープ')).toBe('スコープ読めませんでした')
  })

  it('says so when the request itself is refused', async () => {
    form(SETUP.chosen, refusal(403, 'person_only'))
    fireEvent.click(radio(/^express/))
    fireEvent.click(save())
    expect((await screen.findByRole('alert')).textContent).toBe('保存できませんでした。これは、この画面を開いている本人だけができます。')
  })

  it('offers a value it has no description for by its name alone', () => {
    form({ ...SETUP.chosen, choices: { scope: ['poc', 'our-team'], preset: ['balanced'] } }, new Error('not called'))
    expect(radio(/^our-team$/)).toBeTruthy()
    expect(screen.getAllByRole('radio')).toHaveLength(3)
  })

  it('is not offered while AI-DLC is not known to be set up', async () => {
    for (const state of [SETUP.absent, SETUP.missing, SETUP.unread]) {
      render(<SetupPanel project={PROJECT} board={{ setup: async () => state } as unknown as Board} />)
      await screen.findByText('AI-DLC')
      expect(screen.queryByText('設定を変える')).toBeNull()
      expect(screen.queryByRole('group', { name: 'スコープ' })).toBeNull()
      expect(screen.queryByRole('radio', { name: /^poc/ })).toBeNull()
      expect(screen.queryByRole('button', { name: '保存' })).toBeNull()
      cleanup()
    }
  })
})
