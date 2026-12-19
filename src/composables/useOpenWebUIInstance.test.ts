import { describe, expect, it } from 'vitest'

import { resolveBaseURL } from './useOpenWebUIInstance'

// Die CSP (nginx.conf.template) erlaubt fuer OWUI nur same-origin: bekannte OWUI-Domains muessen ueber den Proxy laufen.
describe('resolveBaseURL', () => {
  it('leitet chat.hekanet.de ueber den Proxy /bhk-api (same-origin, kein cross-origin-Aufruf)', () => {
    expect(resolveBaseURL('https://chat.hekanet.de', 'https://wordai.hekanet.de')).toBe(
      'https://wordai.hekanet.de/bhk-api',
    )
    expect(resolveBaseURL(' https://chat.hekanet.de/ ', 'https://wordai.hekanet.de/')).toBe(
      'https://wordai.hekanet.de/bhk-api',
    )
  })

  it('behaelt den alten Eintrag chat.bhk-x.de (gespeicherte Einstellungen)', () => {
    expect(resolveBaseURL('https://chat.bhk-x.de', 'https://wordai.hekanet.de')).toBe(
      'https://wordai.hekanet.de/bhk-api',
    )
  })

  it('laesst unbekannte Domains direkt (eigene Instanz)', () => {
    expect(resolveBaseURL('https://owui.example.org', 'https://wordai.hekanet.de')).toBe('https://owui.example.org')
  })
})
