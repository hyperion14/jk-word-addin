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

describe('SettingsStorage trackAiChanges', () => {
  it('ist ohne gespeicherten Bestand standardmaessig an', () => {
    expect(SettingsStorage.load().trackAiChanges).toBe(true)
  })

  it('setzt bei Altbestand ohne das Feld true', () => {
    const altbestand: Record<string, unknown> = { ...defaultSettings }
    delete altbestand.trackAiChanges
    data.set(KEY, JSON.stringify(altbestand))
    expect(SettingsStorage.load().trackAiChanges).toBe(true)
  })

  it('setzt bei Altbestand mit Nicht-Boolean true', () => {
    data.set(KEY, JSON.stringify({ ...defaultSettings, trackAiChanges: 'nein' }))
    expect(SettingsStorage.load().trackAiChanges).toBe(true)
  })

  it('behaelt ein gespeichertes false', () => {
    data.set(KEY, JSON.stringify({ ...defaultSettings, trackAiChanges: false }))
    expect(SettingsStorage.load().trackAiChanges).toBe(false)
  })

  it('behaelt false auch im Teil-Wiederherstellungspfad, fehlend ist dort true', () => {
    const kaputt = { ...defaultSettings, openai: 'kaputt', provider: 'unbekannt' }
    data.set(KEY, JSON.stringify({ ...kaputt, trackAiChanges: false }))
    expect(SettingsStorage.load().trackAiChanges).toBe(false)
    const ohneFeld: Record<string, unknown> = { ...kaputt }
    delete ohneFeld.trackAiChanges
    data.set(KEY, JSON.stringify(ohneFeld))
    expect(SettingsStorage.load().trackAiChanges).toBe(true)
  })
})

describe('SettingsStorage jwtToken wird nie gespeichert', () => {
  it('save schreibt jwtToken immer als leeren String', () => {
    SettingsStorage.save({ ...defaultSettings, openwebui: { ...defaultSettings.openwebui, jwtToken: 'geheim-jwt' } })
    const raw = data.get(KEY)!
    expect(raw).not.toContain('geheim-jwt')
    expect(JSON.parse(raw).openwebui.jwtToken).toBe('')
  })

  it('migrateFromLegacy legt aus Altschluesseln kein Token ab', () => {
    data.set('openwebuiAPIKey', 'alt-key')
    data.set('openwebuiJWTToken', 'alt-jwt')
    const migriert = SettingsStorage.migrateFromLegacy()
    SettingsStorage.save(migriert)
    expect(data.get(KEY)).not.toContain('alt-key')
    expect(data.get(KEY)).not.toContain('alt-jwt')
  })
})
