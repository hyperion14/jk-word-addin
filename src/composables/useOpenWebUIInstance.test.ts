import { describe, expect, it } from 'vitest'

import { istProxyURL } from '@/api/openwebuiAuth'

import { DOMAIN_PROXY_MAP, proxyPfad, resolveBaseURL } from './useOpenWebUIInstance'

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

  it('leitet ai.hekanet.de ueber den Proxy /heka-api', () => {
    expect(resolveBaseURL('https://ai.hekanet.de/', 'https://wordai.hekanet.de')).toBe(
      'https://wordai.hekanet.de/heka-api',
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

// Map-Zugriff nur ueber eigene Schluessel: Namen aus Object.prototype sind keine Proxy-Domains.
describe('proxyPfad', () => {
  it.each(['constructor', 'toString', '__proto__', 'hasOwnProperty'])(
    'https://%s wird nicht als Proxy aufgeloest (Basis = die URL selbst)',
    name => {
      const url = `https://${name}`
      expect(proxyPfad(url)).toBeUndefined()
      expect(resolveBaseURL(url, 'https://wordai.hekanet.de')).toBe(url)
      expect(istProxyURL(url)).toBe(false)
    },
  )

  it('bekannte Domains liefern den Pfad, resolveBaseURL und istProxyURL stimmen ueberein', () => {
    expect(proxyPfad('https://chat.hekanet.de/')).toBe('/bhk-api')
    expect(proxyPfad('http://localhost:3010')).toBe('/jachat-api')
    expect(istProxyURL('https://chat.hekanet.de')).toBe(true)
    expect(proxyPfad('https://owui.example.org')).toBeUndefined()
  })

  it('wordai.hekanet.de (stillgelegter vhost) steht nicht mehr in der Map', () => {
    expect(Object.keys(DOMAIN_PROXY_MAP)).not.toContain('wordai.hekanet.de')
    expect(istProxyURL('https://wordai.hekanet.de')).toBe(false)
    expect(resolveBaseURL('https://wordai.hekanet.de', 'https://x.example.org')).toBe('https://wordai.hekanet.de')
  })
})
