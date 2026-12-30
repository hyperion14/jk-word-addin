import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const speicher = new Map<string, string>()

async function leseSettingForm() {
  return (await import('./settingForm')).leseSettingForm()
}

describe('Voreinstellung nach der Installation', () => {
  beforeEach(() => {
    speicher.clear()
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => speicher.get(k) ?? null,
      setItem: (k: string, v: string) => void speicher.set(k, v),
      removeItem: (k: string) => void speicher.delete(k),
    })
  })
  afterEach(() => vi.unstubAllGlobals())

  it('Open WebUI auf ai.hekanet.de, ohne dass der Nutzer Anbieter oder URL waehlt', async () => {
    const form = await leseSettingForm()
    expect(form.api).toBe('openwebui')
    expect(form.openwebuiURL).toBe('https://ai.hekanet.de')
    expect(form.openwebuiBaseURL).toMatch(/\/heka-api$/)
  })

  it('gespeicherte Einstellungen bleiben', async () => {
    localStorage.setItem('api', 'mistral')
    localStorage.setItem('openwebuiURL', 'https://chat.hekanet.de')
    const form = await leseSettingForm()
    expect(form.api).toBe('mistral')
    expect(form.openwebuiURL).toBe('https://chat.hekanet.de')
    expect(form.openwebuiBaseURL).toMatch(/\/bhk-api$/)
  })

  // Die alten Voreinstellungen standen nie im Speicher: ohne Festschreiben ginge ein vorhandener Key an ai.hekanet.de.
  it.each(['openwebuiAPIKey', 'openwebuiJWTToken'])('Bestand mit %s ohne URL behaelt das alte Ziel', async key => {
    localStorage.setItem(key, 'synthetisch')
    const form = await leseSettingForm()
    expect(form.openwebuiURL).toBe('http://localhost:3010')
    expect(form.openwebuiBaseURL).toMatch(/\/jachat-api$/)
  })

  it('Bestand mit OpenAI-Key ohne Anbieter bleibt bei OpenAI', async () => {
    localStorage.setItem('apiKey', 'synthetisch')
    expect((await leseSettingForm()).api).toBe('official')
  })

  it('wer sich nach der Neuinstallation anmeldet, bleibt auf ai.hekanet.de', async () => {
    await leseSettingForm()
    localStorage.setItem('openwebuiAPIKey', 'synthetisch')
    expect((await leseSettingForm()).openwebuiURL).toBe('https://ai.hekanet.de')
  })
})
