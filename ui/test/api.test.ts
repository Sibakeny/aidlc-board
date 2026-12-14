import { describe, expect, it } from 'vitest'
import { failure } from '../src/api'

const thrown = (status: number, body: string) => Object.assign(new Error(`API ${status}`), { status, body })

describe('reading a refusal', () => {
  it('reads this app\'s backend: a short name and words', () => {
    const read = failure(thrown(409, JSON.stringify({ error: 'conflict', message: 'the file changed' })))
    expect(read).toEqual({ status: 409, code: 'conflict', message: 'ファイルが変わっていました。読み直したので、もう一度選んでください。' })
    expect(failure(thrown(400, JSON.stringify({ error: 'bad_request', message: 'give one project' }))).message).toBe('できませんでした（give one project）')
  })

  it('reads the dashboard\'s own routes: words and a short name', () => {
    const read = failure(thrown(403, JSON.stringify({ error: 'Access denied', code: 'sensitive_path' })))
    expect(read).toEqual({ status: 403, code: 'sensitive_path', message: 'できませんでした（Access denied）' })
  })

  it('says the call failed when the answer is not JSON', () => {
    expect(failure(thrown(502, '<html>Bad Gateway</html>'))).toEqual({ status: 502, code: '', message: '通信に失敗しました。もう一度試してください。' })
    expect(failure(new TypeError('Failed to fetch'))).toEqual({ status: 0, code: '', message: '通信に失敗しました。もう一度試してください。' })
  })
})
