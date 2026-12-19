import { afterEach, describe, expect, it, vi } from 'vitest'

import { logDiagnostic } from './diagnostics'

const KEY = 'sk-GEHEIM-1234567890'
const PROMPT = 'Mandant Mustermann schuldet 5000 EUR'

afterEach(() => {
  vi.restoreAllMocks()
})

function logged(spy: { mock: { calls: unknown[][] } }): string {
  return JSON.stringify(spy.mock.calls)
}

describe('logDiagnostic', () => {
  it('schreibt keine Keys, Prompts oder Dokumenttexte aus Fehlern', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const error = Object.assign(new Error(`Incorrect API key provided: ${KEY}`), {
      status: 401,
      code: 'invalid_api_key',
      headers: { authorization: `Bearer ${KEY}`, 'x-request-id': 'req_abc123' },
      config: { apiKey: KEY, body: JSON.stringify({ messages: [{ role: 'user', content: PROMPT }] }) },
      request: { body: PROMPT },
      cause: Object.assign(new Error(PROMPT), { statusCode: 500 }),
    })
    logDiagnostic('error', '[Chat] Error', { error, threadId: 'thread-1', prompt: PROMPT, apiKey: KEY })

    expect(spy).toHaveBeenCalledTimes(1)
    const text = logged(spy)
    expect(text).not.toContain('GEHEIM')
    expect(text).not.toContain('Mustermann')
    expect(text).toContain('401')
    expect(text).toContain('invalid_api_key')
    expect(text).toContain('req_abc123')
    expect(text).toContain('thread-1')
  })

  it('wirft nicht bei feindlichen Objekten (Getter, Zyklen)', () => {
    const spy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const boese: Record<string, unknown> = {}
    Object.defineProperty(boese, 'status', {
      get() {
        throw new Error(KEY)
      },
    })
    boese.cause = boese
    expect(() => logDiagnostic('warn', '[X]', { error: boese })).not.toThrow()
    expect(logged(spy)).not.toContain('GEHEIM')
  })
})
