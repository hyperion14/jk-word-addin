import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { getActiveTools } from './activeTools'
import { createGeneralTools, loadEnabledGeneralTools } from './generalTools'
import { createWordTools, getAllWordToolNames, loadEnabledWordTools } from './wordTools'

let data: Map<string, string>

beforeEach(() => {
  data = new Map()
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => data.set(k, String(v)),
    removeItem: (k: string) => data.delete(k),
  })
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('Werkzeugrechte (Upstream 07aaea9)', () => {
  it('leere Auswahl gibt keine Werkzeuge frei', () => {
    expect(createGeneralTools([])).toEqual([])
    expect(createWordTools([])).toEqual([])
  })

  it('liest Freigaben: fehlend = Standard, leer/kaputt/unbekannt = nichts', () => {
    expect(loadEnabledGeneralTools()).toEqual(['getCurrentDate', 'calculateMath'])
    expect(loadEnabledWordTools()).toEqual(getAllWordToolNames())

    data.set('enabledGeneralTools', '[]')
    data.set('enabledWordTools', '[]')
    expect(loadEnabledGeneralTools()).toEqual([])
    expect(loadEnabledWordTools()).toEqual([])

    data.set('enabledGeneralTools', '{kaputt')
    data.set('enabledWordTools', '"insertText"')
    expect(loadEnabledGeneralTools()).toEqual([])
    expect(loadEnabledWordTools()).toEqual([])

    data.set('enabledWordTools', JSON.stringify(['gibtsNicht', 'insertText']))
    expect(loadEnabledWordTools()).toEqual(['insertText'])
  })

  it('prueft die Freigabe bei der Ausfuehrung erneut', async () => {
    let erlaubt = ['calculateMath', 'getSelectedText']
    const [calc] = createGeneralTools(() => erlaubt as never)
    const [lesen] = createWordTools(() => erlaubt as never)
    expect(calc.name).toBe('calculateMath')
    expect(lesen.name).toBe('getSelectedText')

    erlaubt = []
    await expect(calc.invoke({ expression: '1 + 1' })).rejects.toThrow(/not permitted/)
    await expect(lesen.invoke({})).rejects.toThrow(/not permitted/)
  })

  it('getActiveTools liest die Freigaben bei jedem Aufruf neu', () => {
    data.set('enabledGeneralTools', JSON.stringify(['calculateMath']))
    data.set('enabledWordTools', JSON.stringify(['insertText']))
    expect(getActiveTools().map(t => t.name)).toEqual(['calculateMath', 'insertText'])

    data.set('enabledGeneralTools', '[]')
    data.set('enabledWordTools', JSON.stringify(['findText']))
    expect(getActiveTools().map(t => t.name)).toEqual(['findText'])
  })
})
