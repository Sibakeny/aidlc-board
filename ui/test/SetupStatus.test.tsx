import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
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
  })

  it('names what could not be read instead of calling it not chosen', () => {
    render(<SetupStatus state={{ ...SETUP.chosen, scope: { value: null, source: '' }, problems: ['flags'] }} />)
    expect(screen.getByRole('alert').textContent).toBe('一部の設定を読めませんでした（flags）。')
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
})
