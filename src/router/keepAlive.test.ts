import { readFileSync } from 'node:fs'

import { describe, expect, it, vi } from 'vitest'

describe('HomePage bleibt beim Wechsel in die Einstellungen erhalten (Upstream #146)', () => {
  it('keep-alive in App.vue trifft den kompilierten Namen der HomePage', async () => {
    const app = readFileSync('src/App.vue', 'utf8')
    const include = /<keep-alive\s+include="([^"]+)"/.exec(app)?.[1]
    expect(include, 'App.vue hat kein <keep-alive include="...">').toBeDefined()

    const leer = { getItem: () => null, setItem: () => {}, removeItem: () => {} }
    vi.stubGlobal('localStorage', leer)
    // Vue vergleicht include mit name bzw. dem aus dem Dateinamen abgeleiteten __name.
    const { default: home } = (await import('@/pages/HomePage.vue')) as { default: { name?: string; __name?: string } }
    const name = home.name ?? home.__name
    expect(include!.split(',').map(s => s.trim())).toContain(name)
  })

  it('HomePage laedt Einstellungen bei jeder Aktivierung neu', () => {
    const quelle = readFileSync('src/pages/HomePage.vue', 'utf8')
    expect(quelle).toMatch(/onActivated\(\(\) => \{[^}]*reloadSettings\(\)/)
  })
})
