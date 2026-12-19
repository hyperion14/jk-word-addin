import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { defaultSettings, SettingsSchema } from '@/settings/schema'
import { SettingsStorage } from '@/settings/storage'

const read = (name: string): Record<string, string> =>
  JSON.parse(readFileSync(fileURLToPath(new URL(`./locales/${name}.json`, import.meta.url)), 'utf8'))

const en = read('en')
const de = read('de')
const zhCn = read('zh-cn')
const placeholders = (s: string) => (s.match(/\{[^}]+\}/g) || []).sort()

describe('Locales', () => {
  it('de, en und zh-cn haben dieselbe Schluesselmenge', () => {
    expect(Object.keys(de).sort()).toEqual(Object.keys(en).sort())
    expect(Object.keys(zhCn).sort()).toEqual(Object.keys(en).sort())
  })

  it('de hat dieselbe Reihenfolge wie en', () => {
    expect(Object.keys(de)).toEqual(Object.keys(en))
  })

  it('jeder Platzhalter aus en steht auch im de-Text', () => {
    for (const [key, text] of Object.entries(en)) {
      for (const ph of placeholders(text)) {
        expect(de[key], `${key} ${ph}`).toContain(ph)
      }
    }
  })

  it('kein de-Wert ist leer', () => {
    for (const [key, text] of Object.entries(de)) {
      expect(text.trim(), key).not.toBe('')
    }
  })
})

describe('localLanguage de', () => {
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

  it('Schema akzeptiert de', () => {
    expect(SettingsSchema.shape.localLanguage.parse('de')).toBe('de')
  })

  it('gespeichertes localLanguage de uebersteht load()', () => {
    data.set(KEY, JSON.stringify({ ...defaultSettings, localLanguage: 'de' }))
    expect(SettingsStorage.load().localLanguage).toBe('de')
  })

  it('de uebersteht auch den Teil-Wiederherstellungspfad', () => {
    data.set(KEY, JSON.stringify({ ...defaultSettings, localLanguage: 'de', temperature: 'kaputt', openai: 'kaputt' }))
    expect(SettingsStorage.load().localLanguage).toBe('de')
  })
})
