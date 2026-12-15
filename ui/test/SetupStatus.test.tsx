import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SetupPanel, SetupStatus } from '../src/SetupPanel'
import type { Board } from '../src/api'
import { SETUP } from './sample'

afterEach(cleanup)

const fact = (name: string) => (screen.getByText(name).parentElement as HTMLElement).textContent

describe('the setup state', () => {
  it('shows the scope and the model preset of a project with choices made', () => {
    render(<SetupStatus state={SETUP.chosen} />)
    expect(fact('AI-DLC')).toBe('AI-DLC導入済み')
    expect(fact('スコープ')).toBe('スコープpoc（チームの設定）')
    expect(fact('モデルの決まり')).toBe('モデルの決まりminimal')
    expect(fact('ツール')).toBe('ツールaidlc 2.11.3')
    expect(screen.queryByRole('alert')).toBeNull()
    const rows = within(screen.getByRole('table')).getAllByRole('row')
    expect(rows).toHaveLength(15) // a heading and the 14 agents
    expect(rows[1].textContent).toBe('architect決めるチャットと同じmedium')
  })

  it('says nothing is chosen right after setup', () => {
    render(<SetupStatus state={SETUP.fresh} />)
    expect(fact('AI-DLC')).toBe('AI-DLC導入済み')
    expect(fact('スコープ')).toBe('スコープ決めていません')
    expect(fact('モデルの決まり')).toBe('モデルの決まり決めていません')
  })

  it('says not installed for a project without AI-DLC', () => {
    render(<SetupStatus state={SETUP.absent} />)
    expect(fact('AI-DLC')).toBe('AI-DLC未導入')
    expect(screen.getByText('このプロジェクトには、まだ AI-DLC が入っていません。')).toBeTruthy()
    expect(screen.queryByText('スコープ')).toBeNull()
  })

  it('says not installed on a machine without the aidlc tool', () => {
    render(<SetupStatus state={SETUP.missing} />)
    expect(fact('AI-DLC')).toBe('AI-DLC未導入')
    expect(screen.getByText('この機械に AI-DLC のツール（aidlc）がありません。')).toBeTruthy()
    expect(screen.queryByText('ツール')).toBeNull()
  })

  it('says unknown, not "not installed", when no answer of the tool could be read', () => {
    render(<SetupStatus state={SETUP.unread} />)
    expect(fact('AI-DLC')).toBe('AI-DLC不明')
    expect(screen.queryByText('未導入')).toBeNull()
    expect(screen.queryByText(/まだ AI-DLC が入っていません/)).toBeNull()
    expect(screen.queryByText('スコープ')).toBeNull()
    expect(screen.getByRole('alert').textContent).toBe(
      'このプロジェクトに AI-DLC が入っているかどうかを読めませんでした。aidlc から読めなかったもの: ツールの版、スコープ、モデルの決まり。',
    )
  })

  it('says a fact could not be read instead of calling it not chosen', () => {
    render(<SetupStatus state={{ ...SETUP.chosen, scope: { value: null, source: '' }, problems: ['flags'] }} />)
    expect(fact('AI-DLC')).toBe('AI-DLC導入済み')
    expect(fact('スコープ')).toBe('スコープ読めませんでした')
    expect(fact('モデルの決まり')).toBe('モデルの決まりminimal')
    expect(screen.getByRole('alert').textContent).toBe('aidlc から読めなかったもの: スコープ。')
    cleanup()

    render(<SetupStatus state={{ ...SETUP.chosen, models: { preset: null, agents: [] }, cli: { found: true, version: null }, problems: ['version', 'models'] }} />)
    expect(fact('スコープ')).toBe('スコープpoc（チームの設定）')
    expect(fact('モデルの決まり')).toBe('モデルの決まり読めませんでした')
    expect(fact('ツール')).toBe('ツールaidlc')
    expect(screen.getByRole('alert').textContent).toBe('aidlc から読めなかったもの: ツールの版、モデルの決まり。')
  })

  it('asks the backend about the chosen project', async () => {
    const asked: string[] = []
    const board = { setup: async (project: string) => (asked.push(project), SETUP.chosen) } as unknown as Board
    render(<SetupPanel project="/work/demo" board={board} />)
    expect(screen.getByText('セットアップの状態を読んでいます…')).toBeTruthy()
    expect(await screen.findByText('導入済み')).toBeTruthy()
    expect(asked).toEqual(['/work/demo'])
  })

  it('says so when the state cannot be read', async () => {
    const refused = Object.assign(new Error('API 403'), { status: 403, body: JSON.stringify({ error: 'person_only', message: 'x' }) })
    const board = { setup: async () => Promise.reject(refused) } as unknown as Board
    render(<SetupPanel project="/work/demo" board={board} />)
    expect((await screen.findByRole('alert')).textContent).toMatch('本人だけ')
  })

  it('tells the page the state each time it is read, and that it is not known while it is not', async () => {
    const onState = vi.fn()
    const board = { setup: async () => SETUP.chosen } as unknown as Board
    render(<SetupPanel project="/work/demo" board={board} onState={onState} />)
    await screen.findByText('導入済み')
    expect(onState.mock.calls).toEqual([[null], [SETUP.chosen]])
  })
})

describe('the set-up put away while work is in hand', () => {
  const fold = () => screen.getByRole('button', { name: /^設定・新しい作業を始める/ })

  it('is one line with the scope and the model preset, opened and closed by a press, and has no such line otherwise', async () => {
    const board = { setup: async () => SETUP.chosen } as unknown as Board
    const { rerender } = render(<SetupPanel project="/work/demo" board={board} folded />)
    await waitFor(() => expect(fold().textContent).toBe('設定・新しい作業を始めるスコープ poc・モデルの決まり minimal'))
    const body = document.getElementById(fold().getAttribute('aria-controls') as string) as HTMLElement
    expect([fold().getAttribute('aria-expanded'), body.hidden]).toEqual(['false', true])
    expect(screen.queryByRole('region', { name: 'AI-DLC のセットアップ' })).toBeNull() // put away, though read

    fireEvent.click(fold())
    expect([fold().getAttribute('aria-expanded'), body.hidden]).toEqual(['true', false])
    expect(within(screen.getByRole('region', { name: 'AI-DLC のセットアップ' })).getByText('導入済み')).toBeTruthy()
    fireEvent.click(fold())
    expect(body.hidden).toBe(true)

    rerender(<SetupPanel project="/work/demo" board={board} />) // no work in hand any more: nothing is put away
    expect(screen.queryByRole('button', { name: /^設定・新しい作業を始める/ })).toBeNull()
    expect(body.hidden).toBe(false)
  })

  it('says on its line what is not chosen, what could not be read, and that the state is still being read', async () => {
    const slow = { setup: () => new Promise<never>(() => {}) } as unknown as Board
    render(<SetupPanel project="/work/demo" board={slow} folded />)
    expect(fold().textContent).toBe('設定・新しい作業を始める読んでいます…')
    cleanup()

    render(<SetupPanel project="/work/demo" board={{ setup: async () => SETUP.fresh } as unknown as Board} folded />)
    await waitFor(() => expect(fold().textContent).toBe('設定・新しい作業を始めるスコープ 決めていません・モデルの決まり 決めていません'))
    cleanup()

    const unread = { ...SETUP.chosen, problems: ['flags', 'models'] }
    render(<SetupPanel project="/work/demo" board={{ setup: async () => unread } as unknown as Board} folded />)
    await waitFor(() => expect(fold().textContent).toBe('設定・新しい作業を始めるスコープ 読めませんでした・モデルの決まり 読めませんでした'))
    cleanup()

    const refused = Object.assign(new Error('API 500'), { status: 500, body: JSON.stringify({ error: 'server_error', message: 'x' }) })
    render(<SetupPanel project="/work/demo" board={{ setup: async () => Promise.reject(refused) } as unknown as Board} folded />)
    await waitFor(() => expect(fold().textContent).toBe('設定・新しい作業を始める状態を読めませんでした')) // a failure is not hidden behind the line
  })
})
