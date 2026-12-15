import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SetupPanel } from '../src/SetupPanel'
import type { Board } from '../src/api'
import { board as backend } from '../src/api'
import type { Installed, Plan, SetupState } from '../src/types'
import { INSTALLS, PLANS, SETUP } from './sample'

afterEach(cleanup)

const PROJECT = '/work/demo'
const CLAUDE = 'Claude Code'
const tool = (name: string) => screen.getByRole('radio', { name }) as HTMLInputElement
const look = () => screen.getByRole('button', { name: '書きこむ内容を見る' }) as HTMLButtonElement
const setUp = () => screen.queryByRole('button', { name: '導入する' }) as HTMLButtonElement | null
const fact = (name: string) => (screen.getByText(name, { selector: 'dt' }).parentElement as HTMLElement).textContent
const alerts = () => screen.queryAllByRole('alert').map((line) => line.textContent)

function refusal(status: number, error: string) {
  return Object.assign(new Error(`API ${status}`), { status, body: JSON.stringify({ error, message: error }) })
}

type Answer<T> = T | Error | Promise<T>

/** The page for a project, on a backend that gives these answers. `setup` may list one state per time it is asked. */
async function page(answers: { setup?: SetupState[]; plan?: Answer<Plan>; install?: Answer<Installed> }) {
  const states = [...(answers.setup ?? [SETUP.absent])]
  const give = async <T,>(answer: Answer<T> | undefined): Promise<T> => {
    if (answer === undefined) throw new Error('the page asked for something this test does not give')
    if (answer instanceof Error) throw answer
    return answer
  }
  const board = {
    setup: vi.fn(async (_project: string) => (states.length > 1 ? (states.shift() as SetupState) : states[0])),
    plan: vi.fn((_project: string, _harness: string) => give(answers.plan)),
    install: vi.fn((_project: string, _harness: string) => give(answers.install)),
    choose: vi.fn(),
  }
  render(<SetupPanel project={PROJECT} board={board as unknown as Board} />)
  await screen.findByText('AI-DLC')
  return board
}

/** Pick Claude Code and look at what would be written. */
async function planned(answers: Parameters<typeof page>[0]) {
  const board = await page(answers)
  fireEvent.click(tool(CLAUDE))
  fireEvent.click(look())
  await waitFor(() => expect(look().getAttribute('aria-busy')).toBeNull())
  return board
}

describe('setting AI-DLC up from the page', () => {
  it('offers the tools the backend lists, by the names people know, with none picked', async () => {
    const board = await page({})
    const tools = within(screen.getByRole('group', { name: 'AI-DLC を使う AI ツール' })).getAllByRole('radio') as HTMLInputElement[]
    expect(tools.map((radio) => radio.parentElement?.textContent)).toEqual([
      'Claude Code',
      'Codex CLI',
      'GitHub Copilot',
      'Cursor',
      'Kiro CLI（v2）',
      'Kiro（Kiro IDE、Kiro CLI v3）',
      'opencode',
    ])
    expect(tools.map((radio) => radio.value)).toEqual(SETUP.absent.harnesses)
    expect(tools.some((radio) => radio.checked)).toBe(false)
    expect(look().disabled).toBe(true) // nothing to look at before a tool is picked
    expect(setUp()).toBeNull()
    expect(board.plan).not.toHaveBeenCalled()
  })

  it('does not offer a tool the backend leaves out, and shows one it has no name for by its own', async () => {
    await page({ setup: [{ ...SETUP.absent, harnesses: ['claude', 'kiro-ide', 'our-tool'] }] })
    expect(screen.queryByRole('radio', { name: 'Kiro CLI（v2）' })).toBeNull() // this `aidlc` may mean another tool by `kiro`
    expect(tool('Kiro（Kiro IDE、Kiro CLI v3）').value).toBe('kiro-ide')
    expect(tool('our-tool').value).toBe('our-tool')
    expect(screen.getAllByRole('radio')).toHaveLength(3)
  })

  it('shows what would be written before anything is', async () => {
    const board = await planned({ plan: PLANS.ready })
    expect(board.plan.mock.calls).toEqual([[PROJECT, 'claude']])
    const plan = screen.getByRole('status')
    expect(plan.textContent).toMatch('Claude Code 用の AI-DLC を、このプロジェクトのフォルダに入れます。まだ何も書いていません。')
    expect(within(plan).getAllByRole('term').map((term) => term.parentElement?.textContent)).toEqual(['新しく作る360 個', '今のまま残す1 個'])
    expect(plan.textContent).toMatch('書く場所: .claude、.gitignore、aidlc')
    expect(setUp()).not.toBeNull()
    expect(board.install).not.toHaveBeenCalled()
    expect(fact('AI-DLC')).toBe('AI-DLC未導入')
  })

  it('names every kind of change a plan holds', async () => {
    const counts = { create: 12, update: 2, merge: 3, preserve: 0, remove: 1, conflict: 0 }
    await planned({ plan: { ...PLANS.ready, counts } })
    const rows = within(screen.getByRole('status')).getAllByRole('term').map((term) => term.parentElement?.textContent)
    expect(rows).toEqual(['新しく作る12 個', '今あるファイルに書き足す3 個', '今あるファイルを書きかえる2 個', '消す1 個'])
  })

  it('sets AI-DLC up as planned, then shows the project as set up', async () => {
    const board = await planned({ plan: PLANS.ready, install: INSTALLS.done })
    fireEvent.click(setUp() as HTMLButtonElement)

    await waitFor(() => expect(fact('AI-DLC')).toBe('AI-DLC導入済み'))
    expect(board.install.mock.calls).toEqual([[PROJECT, 'claude']])
    const said = screen.getByRole('status').textContent
    expect(said).toMatch('Claude Code 用の AI-DLC を入れました。次にすることは、aidlc の答えにあります。')
    expect(said).toMatch('aidlc の答え: configured /work/demo for Claude Code 2.11.3; next: open Claude Code in this project')
    expect(alerts()).toEqual([])
    expect(screen.queryByRole('radio', { name: CLAUDE })).toBeNull() // the panel is gone
    expect(screen.queryByRole('button', { name: '書きこむ内容を見る' })).toBeNull()
    expect(screen.getByText('設定を変える')).toBeTruthy() // the next thing to decide
    expect(board.setup).toHaveBeenCalledTimes(1) // the state came with the answer
  })

  it('passes on what the tool adds for the person to know', async () => {
    const note = 'This project is not in a git repository.'
    await planned({ plan: PLANS.ready, install: { ...INSTALLS.done, result: { ...INSTALLS.done.result, notes: [note] } } })
    fireEvent.click(setUp() as HTMLButtonElement)
    await waitFor(() => expect(alerts()).toEqual([`aidlc の注意: ${note}`]))
    expect(screen.getByRole('status').textContent).toMatch('入れました')
  })

  it('does not offer to set up over a file of the person\'s own', async () => {
    await planned({ plan: PLANS.conflict })
    const [said] = alerts()
    expect(said).toMatch('このままでは導入できません。まだ何も書いていません。')
    expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual(['.claude/agents/aidlc-developer-agent.md'])
    expect(said).toMatch('残したいファイルは別の場所へ移してから、もう一度内容を見てください。')
    expect(said).toMatch('aidlc の答え: 1 config conflict(s)')
    expect(setUp()).toBeNull()
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('says how many more files stand in the way than it lists', async () => {
    const counts = { ...(PLANS.conflict.counts as NonNullable<Plan['counts']>), conflict: 25 }
    await planned({ plan: { ...PLANS.conflict, counts, conflicts: ['a.md', 'b.md'] } })
    expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual(['a.md', 'b.md', 'ほか 23 個'])
  })

  it('does not offer to set up when the plan is not ready for another reason', async () => {
    await planned({ plan: { ...PLANS.ready, ok: false, ready: false, message: 'harness claude is not installed' } })
    expect(alerts()).toEqual(['このままでは導入できません。まだ何も書いていません。aidlc の答え: harness claude is not installed'])
    expect(screen.queryByRole('listitem')).toBeNull()
    expect(setUp()).toBeNull()
  })

  it('claims no plan when the tool\'s answer could not be read', async () => {
    await planned({ plan: PLANS.unread })
    expect(alerts()).toEqual(['aidlc の答えを読めませんでした。もう一度試してください。'])
    expect(setUp()).toBeNull()
  })

  it('drops the plan when another tool is picked', async () => {
    const board = await planned({ plan: PLANS.ready })
    expect(setUp()).not.toBeNull()
    fireEvent.click(tool('Codex CLI'))
    expect(setUp()).toBeNull()
    expect(screen.queryByRole('status')).toBeNull()
    fireEvent.click(look())
    await waitFor(() => expect(board.plan.mock.calls).toEqual([[PROJECT, 'claude'], [PROJECT, 'codex']]))
  })

  it('says so, in the tool\'s own words, when the tool refuses to set up', async () => {
    const board = await planned({ plan: PLANS.ready, install: INSTALLS.changed })
    fireEvent.click(setUp() as HTMLButtonElement)
    await waitFor(() =>
      expect(alerts()).toEqual([
        '導入できませんでした。書きこむ内容をもう一度見てから、やり直してください。 aidlc の答え: config plan changed after approval; run aidlc config --dry-run again',
      ]),
    )
    expect(fact('AI-DLC')).toBe('AI-DLC未導入')
    expect(screen.queryByRole('status')).toBeNull()
    expect(setUp()).toBeNull() // that plan is used up
    expect(tool(CLAUDE).checked).toBe(true)

    fireEvent.click(look()) // starting over takes the old news away
    await waitFor(() => expect(setUp()).not.toBeNull())
    expect(alerts()).toEqual([])
    expect(board.plan).toHaveBeenCalledTimes(2)
  })

  it('claims nothing when the tool\'s answer to setting up could not be read', async () => {
    await planned({ plan: PLANS.ready, install: INSTALLS.unread }) // here the folder was set up all the same
    fireEvent.click(setUp() as HTMLButtonElement)
    await waitFor(() => expect(alerts()).toEqual(['導入できたかどうか、読めませんでした。上の表示を確かめてください。']))
    expect(fact('AI-DLC')).toBe('AI-DLC導入済み') // what the state read afterwards says
    expect(screen.queryByText(/入れました/)).toBeNull()
    cleanup()

    await planned({ plan: PLANS.ready, install: { ...INSTALLS.unread, state: SETUP.absent } })
    fireEvent.click(setUp() as HTMLButtonElement)
    await waitFor(() => expect(alerts()).toEqual(['導入できたかどうか、読めませんでした。上の表示を確かめてください。']))
    expect(fact('AI-DLC')).toBe('AI-DLC未導入')
  })

  it('does not say it is set up on the tool\'s word alone', async () => {
    for (const [state, shown] of [[SETUP.absent, '未導入'], [SETUP.unread, '不明']] as const) {
      await planned({ plan: PLANS.ready, install: { ...INSTALLS.done, state } })
      fireEvent.click(setUp() as HTMLButtonElement)
      // The state that could not be read has an alert of its own, above this one.
      await waitFor(() => expect(alerts().at(-1)).toMatch('aidlc は入れたと答えましたが、入ったことを確かめられませんでした。上の表示を確かめてください。'))
      expect(fact('AI-DLC')).toBe(`AI-DLC${shown}`)
      expect(screen.queryByRole('status')).toBeNull()
      expect(screen.queryByText(/入れました。/)).toBeNull()
      cleanup()
    }
  })

  it('says before the install what the tool writes beyond the plan', async () => {
    await planned({ plan: PLANS.ready })
    const beside = (setUp() as HTMLButtonElement).parentElement?.textContent
    expect(beside).toContain('上の数のほかに、AI-DLC の決まりの写しを aidlc/active-memory/ に置きます。そこに自分で置いた .md ファイルは、置きかわるか消えます。')
  })

  it('says so when a request is refused', async () => {
    await planned({ plan: refusal(409, 'home_folder') })
    expect(alerts()).toEqual(['書きこむ内容を出せませんでした。ホームフォルダと、その上のフォルダには入れられません。プロジェクトのフォルダを選んでください。'])
    expect(setUp()).toBeNull()
    cleanup()

    await planned({ plan: refusal(409, 'inside_records') })
    expect(alerts()).toEqual(['書きこむ内容を出せませんでした。このフォルダは、AI-DLC が記録を置く aidlc フォルダの中です。その上にある、プロジェクトのフォルダを選んでください。'])
    cleanup()

    await planned({ plan: PLANS.ready, install: refusal(409, 'no_plan') })
    fireEvent.click(setUp() as HTMLButtonElement)
    await waitFor(() => expect(alerts()).toEqual(['導入できませんでした。書きこむ内容を、もう一度見てください。']))
    expect(setUp()).toBeNull() // there is no plan to apply any more
    cleanup()

    await planned({ plan: PLANS.ready, install: refusal(403, 'person_only') })
    fireEvent.click(setUp() as HTMLButtonElement)
    await waitFor(() => expect(alerts()).toEqual(['導入できませんでした。これは、この画面を開いている本人だけができます。']))
  })

  it('reads the state again when the backend says the project is set up already', async () => {
    const board = await planned({ setup: [SETUP.absent, SETUP.fresh], plan: refusal(409, 'already_set_up') })
    await waitFor(() => expect(fact('AI-DLC')).toBe('AI-DLC導入済み'))
    expect(board.setup).toHaveBeenCalledTimes(2)
    expect(screen.queryByRole('button', { name: '書きこむ内容を見る' })).toBeNull()
  })

  it('lets nothing else be asked while one request is on its way', async () => {
    let answer: (plan: Plan) => void = () => undefined
    const board = await page({ plan: new Promise<Plan>((resolve) => (answer = resolve)), install: new Promise<Installed>(() => undefined) })
    fireEvent.click(tool(CLAUDE))
    fireEvent.click(look())
    expect(look().getAttribute('aria-busy')).toBe('true')
    expect(tool('Codex CLI').disabled).toBe(true) // the plan on its way is for the tool that was picked
    fireEvent.click(look())
    expect(board.plan).toHaveBeenCalledTimes(1)
    answer(PLANS.ready)
    await waitFor(() => expect(setUp()).not.toBeNull())

    fireEvent.click(setUp() as HTMLButtonElement)
    expect((setUp() as HTMLButtonElement).getAttribute('aria-busy')).toBe('true')
    expect(look().disabled).toBe(true)
    fireEvent.click(setUp() as HTMLButtonElement)
    fireEvent.click(look())
    expect(board.install).toHaveBeenCalledTimes(1)
    expect(board.plan).toHaveBeenCalledTimes(1)
  })

  it('is offered only where AI-DLC is known to be missing and the tool is there', async () => {
    for (const state of [SETUP.fresh, SETUP.chosen, SETUP.missing, SETUP.unread]) {
      await page({ setup: [state] })
      expect(screen.queryByRole('button', { name: '書きこむ内容を見る' })).toBeNull()
      expect(screen.queryByRole('radio', { name: CLAUDE })).toBeNull()
      cleanup()
    }
  })

  it('asks the backend with the project and the tool, and nothing else', async () => {
    const asked: Array<[string, string, unknown?]> = []
    const client = backend({
      get: async <T,>(path: string) => (asked.push(['GET', path]), PLANS.ready as T),
      post: async <T,>(path: string, body?: unknown) => (asked.push(['POST', path, body]), INSTALLS.done as T),
    })
    await client.plan('/work/my demo', 'kiro-ide')
    await client.install('/work/my demo', 'kiro-ide')
    expect(asked).toEqual([
      ['GET', '/apps/aidlc-board/api/setup/plan?project=%2Fwork%2Fmy+demo&harness=kiro-ide'],
      ['POST', '/apps/aidlc-board/api/setup/install', { project: '/work/my demo', harness: 'kiro-ide' }],
    ])
  })
})
