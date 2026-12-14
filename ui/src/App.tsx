import * as sdk from '@kirocrew/app-sdk'
import { Btn, PageHeader } from '@kirocrew/app-sdk/ui'
import { useMemo, useRef, useState, type FormEvent } from 'react'
import { board } from './api'
import { chats } from './chats'
import { ProgressView } from './ProgressView'
import { QuestionsView } from './QuestionsView'
import { SetupPanel } from './SetupPanel'
import { STYLES } from './styles'

const REMEMBERED = 'aidlc-board:project'

// Parts a newer dashboard has and an older one lacks are read by name at run
// time. A plain named import of a missing part would stop the whole page loading.
function hostPart<T>(name: string): T | undefined {
  return (sdk as unknown as Record<string, T | undefined>)[name]
}

function remembered(): string {
  try {
    return window.localStorage.getItem(REMEMBERED) ?? ''
  } catch {
    return ''
  }
}

export default function AidlcBoard() {
  const api = sdk.useAppApi()
  const client = useMemo(() => board(api), [api])
  const [project, setProject] = useState(remembered)
  const [picking, setPicking] = useState(false)
  const [typed, setTyped] = useState('')
  const browse = useRef<HTMLButtonElement>(null)

  // A hook the dashboard has or lacks for the whole life of the page, so the calls stay in one order.
  const openChat = hostPart<typeof sdk.useChatLauncher>('useChatLauncher')?.().openChat
  const starter = useMemo(() => (openChat ? chats(api, openChat) : null), [api, openChat])

  const level = hostPart<number>('APP_SDK_LEVEL') ?? 0
  const Picker = level >= 7 ? hostPart<NonNullable<typeof sdk.ProjectPicker>>('ProjectPicker') : undefined

  const open = (path: string) => {
    setProject(path)
    setPicking(false)
    try {
      window.localStorage.setItem(REMEMBERED, path)
    } catch {
      // Remembering the project is a convenience; the page works without it.
    }
  }

  const openTyped = (event: FormEvent) => {
    event.preventDefault()
    if (typed.trim()) open(typed.trim())
  }

  return (
    <>
      <style>{STYLES}</style>
      <PageHeader title="AI-DLC ボード" subtitle="作りたいものから始めて、AI-DLC の質問に画面で答えます" />
      <div className="ab-page">
        <div className="ab-bar">
          <span className="ab-path ab-grow">{project || 'プロジェクトを選んでください'}</span>
          {Picker ? (
            <>
              <Btn ref={browse} onClick={() => setPicking(true)}>
                プロジェクトを選ぶ
              </Btn>
              <Picker open={picking} onOpenChange={setPicking} anchorRef={browse} startPath={project} onSelect={open} />
            </>
          ) : (
            <form className="ab-bar" onSubmit={openTyped}>
              <label className="ab-note">
                プロジェクトのフォルダ（絶対パス）
                <input type="text" value={typed} onChange={(event) => setTyped(event.target.value)} />
              </label>
              <Btn type="submit">開く</Btn>
            </form>
          )}
        </div>
        {project ? (
          <>
            <SetupPanel key={`setup:${project}`} project={project} board={client} chats={starter} />
            <ProgressView key={`progress:${project}`} project={project} board={client} />
            <QuestionsView key={project} project={project} board={client} />
          </>
        ) : null}
      </div>
    </>
  )
}
