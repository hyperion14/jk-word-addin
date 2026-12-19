import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'

const wordSchreiben = vi.hoisted(() => vi.fn())
const formatiert = vi.hoisted(() => vi.fn())
const meldung = vi.hoisted(() => vi.fn())
const diagnose = vi.hoisted(() => vi.fn())

vi.mock('@/utils/trackChanges', () => ({
  wordSchreiben,
  WordSchreibZeitueberschreitung: class WordSchreibZeitueberschreitung extends Error {},
  WordSchreibenBlockiert: class WordSchreibenBlockiert extends Error {},
}))
vi.mock('@/utils/wordFormatter', () => ({ WordFormatter: { insertFormattedResult: formatiert } }))
vi.mock('@/utils/spaeteMeldung', () => ({ spaeteMeldung: meldung }))
vi.mock('@/utils/diagnostics', () => ({ logDiagnostic: diagnose }))

import { WordSchreibenBlockiert, WordSchreibZeitueberschreitung } from '@/utils/trackChanges'

import { insertFormattedResult, insertResult } from './common'

beforeEach(() => {
  wordSchreiben.mockReset()
  formatiert.mockReset()
  meldung.mockReset()
  diagnose.mockReset()
})

describe('insertResult', () => {
  it('zeigt dem Nutzer genau einmal eine Meldung, wenn das Einfuegen scheitert', async () => {
    wordSchreiben.mockRejectedValue(new Error('Word kaputt'))
    insertResult('Text', ref('append'))
    await vi.waitFor(() => expect(meldung).toHaveBeenCalledTimes(1))
    expect(meldung).toHaveBeenCalledWith('error', 'insertFailed')
    expect(diagnose).toHaveBeenCalledWith('warn', expect.any(String), { error: expect.any(Error) })
  })

  it('meldet bei Zeitueberschreitung insertUnclear statt insertFailed', async () => {
    wordSchreiben.mockRejectedValue(new WordSchreibZeitueberschreitung('x'))
    insertResult('Text', ref('append'))
    await vi.waitFor(() => expect(meldung).toHaveBeenCalledTimes(1))
    expect(meldung).toHaveBeenCalledWith('error', 'insertUnclear')
  })

  it('meldet bei blockierter Warteschlange wordWriteBusy statt insertFailed', async () => {
    wordSchreiben.mockRejectedValue(new WordSchreibenBlockiert('x'))
    insertResult('Text', ref('append'))
    await vi.waitFor(() => expect(meldung).toHaveBeenCalledTimes(1))
    expect(meldung).toHaveBeenCalledWith('error', 'wordWriteBusy')
  })

  it('meldet nichts bei Erfolg und bei unbekannter Einfuegeart', async () => {
    wordSchreiben.mockResolvedValue(undefined)
    insertResult('Text', ref('append'))
    insertResult('Text', ref('noAction'))
    await new Promise(resolve => setTimeout(resolve, 10))
    expect(wordSchreiben).toHaveBeenCalledTimes(1)
    expect(meldung).not.toHaveBeenCalled()
  })
})

describe('insertFormattedResult', () => {
  it('faellt bei Fehler auf Klartext zurueck und meldet nichts, wenn der Fallback klappt', async () => {
    formatiert.mockRejectedValue(new Error('Format kaputt'))
    wordSchreiben.mockResolvedValue(undefined)
    await insertFormattedResult('Text', ref('append'))
    await new Promise(resolve => setTimeout(resolve, 10))
    expect(wordSchreiben).toHaveBeenCalledTimes(1)
    expect(meldung).not.toHaveBeenCalled()
  })

  it('meldet einmal, wenn das Formatieren und der Fallback scheitern', async () => {
    formatiert.mockRejectedValue(new Error('Format kaputt'))
    wordSchreiben.mockRejectedValue(new Error('Word kaputt'))
    await insertFormattedResult('Text', ref('replace'))
    await vi.waitFor(() => expect(meldung).toHaveBeenCalledTimes(1))
    expect(meldung).toHaveBeenCalledWith('error', 'insertFailed')
  })

  it('schreibt nach einer Zeitueberschreitung keinen Klartext-Fallback (der haengende Auftrag koennte noch schreiben)', async () => {
    formatiert.mockRejectedValue(new WordSchreibZeitueberschreitung('Word write timed out after 60 s'))
    await insertFormattedResult('Text', ref('append'))
    await vi.waitFor(() => expect(meldung).toHaveBeenCalledTimes(1))
    expect(meldung).toHaveBeenCalledWith('error', 'insertUnclear')
    expect(wordSchreiben).not.toHaveBeenCalled()
  })

  it('schreibt bei blockierter Warteschlange keinen Klartext-Fallback und meldet wordWriteBusy', async () => {
    formatiert.mockRejectedValue(new WordSchreibenBlockiert('x'))
    await insertFormattedResult('Text', ref('append'))
    await vi.waitFor(() => expect(meldung).toHaveBeenCalledTimes(1))
    expect(meldung).toHaveBeenCalledWith('error', 'wordWriteBusy')
    expect(wordSchreiben).not.toHaveBeenCalled()
  })
})
