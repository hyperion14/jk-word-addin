import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { LEGACY_FETCH, LEGACY_SEARCH } from '@/test/legacy'

import { defaultSettings } from './schema'
import { SettingsStorage } from './storage'

const KEY = 'oi-mistral-settings-v2'
let data: Map<string, string>

beforeEach(() => {
  data = new Map()
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => data.set(k, String(v)),
    removeItem: (k: string) => data.delete(k),
  })
  vi.stubGlobal('window', { location: { origin: 'https://wordai.example' } })
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('SettingsStorage Migration Web-Werkzeuge', () => {
  it('filtert die frueheren Web-Werkzeuge aus tools.generalTools beim Laden', () => {
    const stored = {
      ...defaultSettings,
      tools: { wordTools: ['insertText'], generalTools: [LEGACY_FETCH, 'calculateMath', LEGACY_SEARCH] },
    }
    data.set(KEY, JSON.stringify(stored))
    const loaded = SettingsStorage.load()
    expect(loaded.tools.generalTools).toEqual(['calculateMath'])
    expect(loaded.tools.wordTools).toEqual(['insertText'])
  })

  it('filtert auch im Teil-Wiederherstellungspfad', () => {
    // provider ungueltig -> Schema-Fehler -> attemptPartialRecovery
    const stored = {
      ...defaultSettings,
      localLanguage: 'en',
      temperature: 'kaputt',
      openai: 'kaputt',
      tools: { wordTools: [], generalTools: [LEGACY_SEARCH, 'getCurrentDate'] },
    }
    data.set(KEY, JSON.stringify(stored))
    const loaded = SettingsStorage.load()
    expect(loaded.tools.generalTools).toEqual(['getCurrentDate'])
  })
})
