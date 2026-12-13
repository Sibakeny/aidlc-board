import { Badge, Btn, MarkdownRenderer } from '@kirocrew/app-sdk/ui'
import { useEffect, useId, useState } from 'react'
import { NOTHING, choiceOf, missing, pick, same, takesNote, write } from './answers'
import type { Choice, Item } from './types'

interface Props {
  item: Item
  /** The answer is being saved. */
  busy?: boolean
  /** Why the last save did not go through. */
  error?: string | null
  onSave: (id: string, choice: Choice) => void
}

/** One question as a form: pick options, add free text, save. */
export function QuestionCard({ item, busy = false, error = null, onSave }: Props) {
  const uid = useId()
  const [choice, setChoice] = useState<Choice>(() => choiceOf(item))
  // A saved or reloaded answer replaces whatever was picked before.
  useEffect(() => setChoice(choiceOf(item)), [item.id, item.answer])

  const label = item.kind === 'question' ? item.id : item.kind === 'record' ? '記録' : '確認'
  const unchanged = same(item, choice)
  const gap = missing(item, choice)
  const empty = choice.selected.length === 0 && !choice.note.trim()

  return (
    <section className="ab-card" aria-labelledby={`${uid}-title`} data-open={item.writable && !item.answered}>
      <div className="ab-head">
        <span className="ab-id">{label}</span>
        {item.tag ? <Badge variant="muted">{item.tag}</Badge> : null}
        {item.writable ? (
          <Badge variant={item.answered ? 'ok' : 'warn'}>{item.answered ? '回答済み' : '未回答'}</Badge>
        ) : (
          <Badge variant="muted">読むだけ</Badge>
        )}
        {item.multiple ? <Badge variant="aim">いくつでも選べます</Badge> : null}
      </div>
      <h3 className="ab-title" id={`${uid}-title`}>
        {item.title}
      </h3>
      {item.context ? (
        <div className="ab-context">
          <MarkdownRenderer content={item.context} readOnlyCode />
        </div>
      ) : null}

      {item.writable ? (
        <>
          <fieldset className="ab-options" disabled={busy}>
            <legend className="ab-hidden">{item.title}</legend>
            {item.options.map((option) => {
              const picked = choice.selected.includes(option.key)
              return (
                <label className="ab-option" key={option.key} data-picked={picked}>
                  <input
                    type={item.multiple ? 'checkbox' : 'radio'}
                    name={`${uid}-option`}
                    checked={picked}
                    onChange={() => setChoice(pick(item, choice, option.key))}
                  />
                  <span className="ab-key">{item.lettered ? option.key : ''}</span>
                  <span className="ab-text">{option.text}</span>
                  {option.detail ? (
                    <div className="ab-detail">
                      <MarkdownRenderer content={option.detail} readOnlyCode />
                    </div>
                  ) : null}
                </label>
              )
            })}
            {takesNote(item) ? (
              <label className="ab-note">
                {item.options.length ? 'その他・補足（1 行）' : '答え（1 行）'}
                <input
                  type="text"
                  value={choice.note}
                  maxLength={2000}
                  onChange={(event) => setChoice(write(item, choice, event.target.value))}
                />
              </label>
            ) : null}
          </fieldset>
          <div className="ab-foot">
            <Btn primary busy={busy} disabled={unchanged || gap !== null} onClick={() => onSave(item.id, choice)}>
              保存
            </Btn>
            <Btn disabled={busy || empty} onClick={() => setChoice(NOTHING)}>
              選択を外す
            </Btn>
            {gap ? <span className="ab-warn">{gap}</span> : null}
            {error ? (
              <span className="ab-warn" role="alert">
                {error}
              </span>
            ) : null}
          </div>
        </>
      ) : (
        <>
          {item.answer ? <div className="ab-answer">{item.answer}</div> : null}
          <p className="ab-muted">
            {item.problem
              ? 'この質問には答えの行がいくつもあります。ファイルを直してから答えてください。'
              : 'AI-DLC が自分で書いた記録です。ここでは変えられません。'}
          </p>
        </>
      )}
    </section>
  )
}
