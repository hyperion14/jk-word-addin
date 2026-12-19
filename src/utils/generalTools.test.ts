import { afterEach, describe, expect, it, vi } from 'vitest'

import { LEGACY_FETCH, LEGACY_SEARCH, LEGACY_WEB_TOOLS } from '@/test/legacy'

import { createGeneralTools, getGeneralToolDefinitions, loadEnabledGeneralTools } from './generalTools'

function fakeLocalStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial))
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => data.set(k, String(v)),
    removeItem: (k: string) => data.delete(k),
  })
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('generalTools', () => {
  it('calculateMath rechnet', async () => {
    const [calc] = createGeneralTools(['calculateMath'])
    expect(calc.name).toBe('calculateMath')
    expect(await calc.invoke({ expression: '2 + 3 * 4' })).toBe('2 + 3 * 4 = 14')
  })

  it('kennt keine Web-Werkzeuge mehr', () => {
    expect(getGeneralToolDefinitions().map(d => d.name)).toEqual(['getCurrentDate', 'calculateMath'])
    const names = createGeneralTools([LEGACY_FETCH, LEGACY_SEARCH, 'calculateMath'] as never).map(t => t.name)
    expect(names).toEqual(['calculateMath'])
  })

  it('filtert gespeicherte Web-Werkzeuge aus enabledGeneralTools', () => {
    fakeLocalStorage({ enabledGeneralTools: JSON.stringify([LEGACY_SEARCH, 'calculateMath', LEGACY_FETCH]) })
    const enabled: string[] = loadEnabledGeneralTools()
    expect(enabled).toEqual(['calculateMath'])
    for (const web of LEGACY_WEB_TOOLS) expect(enabled).not.toContain(web)
  })
})
