import { readFileSync } from 'node:fs'

import { describe, expect, it } from 'vitest'

// Prueft die Sicherheits-Header im ausgelieferten nginx.conf (Container-Konfiguration aus dem Dockerfile).
const conf = readFileSync('nginx.conf', 'utf8')

function locationBlock(path: string): string {
  const start = conf.indexOf(`location ${path} {`)
  expect(start, `location ${path} fehlt`).toBeGreaterThanOrEqual(0)
  let tiefe = 0
  for (let i = conf.indexOf('{', start); i < conf.length; i++) {
    if (conf[i] === '{') tiefe++
    if (conf[i] === '}' && --tiefe === 0) return conf.slice(start, i + 1)
  }
  throw new Error('Block nicht geschlossen')
}

function header(block: string, name: string): string | undefined {
  const m = new RegExp(`add_header\\s+${name}\\s+"([^"]*)"\\s+always;`).exec(block)
  return m?.[1]
}

describe('nginx.conf location /', () => {
  const block = locationBlock('/')

  // Bis zum Rauchtest in Word Desktop und Word im Web nur melden, nicht erzwingen (docs/ARCHITECTURE_sicherheit.md).
  it('liefert die CSP vorerst als Report-Only aus (gleicher Inhalt, nicht erzwingend)', () => {
    expect(header(block, 'Content-Security-Policy'), 'erzwingende CSP erst nach dem Rauchtest').toBeUndefined()
    const csp = header(block, 'Content-Security-Policy-Report-Only')
    expect(csp).toBe(
      "default-src 'self'; " +
        "script-src 'self' https://appsforoffice.microsoft.com; " +
        "connect-src 'self' https://api.mistral.ai https://api.openai.com https://api.groq.com https://generativelanguage.googleapis.com; " +
        "img-src 'self' data:; " +
        "style-src 'self' 'unsafe-inline'; " +
        "object-src 'none'; " +
        "base-uri 'self'",
    )
  })

  it('erlaubt die Einbettung im Office-iframe (kein frame-ancestors, kein X-Frame-Options)', () => {
    expect(conf).not.toMatch(/frame-ancestors/)
    expect(conf).not.toMatch(/X-Frame-Options/i)
  })

  it('setzt nosniff und no-referrer', () => {
    expect(header(block, 'X-Content-Type-Options')).toBe('nosniff')
    expect(header(block, 'Referrer-Policy')).toBe('no-referrer')
  })
})
