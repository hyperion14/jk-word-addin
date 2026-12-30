import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

// Prueft die Sicherheits-Header der ausgelieferten nginx-Konfiguration. Sie liegt als Template im Image
// (/etc/nginx/templates), das nginx-Image setzt beim Start per envsubst nur CSP_CONNECT_SRC_EXTRA ein.
// docker/15-csp-connect-src.envsh prueft und normalisiert den Wert vorher (Variante 2 "Direkt", docs/ARCHITECTURE_anmeldung.md).
const template = readFileSync('nginx.conf.template', 'utf8')
const dockerfile = readFileSync('Dockerfile', 'utf8')
const ENVSH = 'docker/15-csp-connect-src.envsh'
const envshText = readFileSync(ENVSH, 'utf8')
// Positivliste fuer das Frontend (Review M1, word-login-fix); im Test in ein eigenes Verzeichnis statt ins Image.
const LISTE = join(mkdtempSync(join(tmpdir(), 'owui-direkt-')), 'owui-direkt.json')

const STRENGE_CSP =
  "default-src 'self'; " +
  "script-src 'self' https://appsforoffice.microsoft.com; " +
  "connect-src 'self' https://api.mistral.ai; " +
  "img-src 'self' data:; " +
  "style-src 'self' 'unsafe-inline'; " +
  "object-src 'none'; " +
  "base-uri 'self'"

// Laesst das envsh-Skript wie im Container-Start laufen (sourced) und liefert den normalisierten Wert.
function envsh(wert: string | undefined): string {
  const env: Record<string, string> = { PATH: process.env.PATH ?? '/usr/bin:/bin', OWUI_DIREKT_DATEI: LISTE }
  if (wert !== undefined) env.CSP_CONNECT_SRC_EXTRA = wert
  return execFileSync('sh', ['-c', `. ./${ENVSH} && printf '%s' "$CSP_CONNECT_SRC_EXTRA"`], {
    env,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  })
}

function envshFehler(wert: string): string {
  try {
    envsh(wert)
  } catch (e) {
    const err = e as { status: number; stderr: string }
    expect(err.status).not.toBe(0)
    return err.stderr
  }
  throw new Error(`CSP_CONNECT_SRC_EXTRA=${wert} wurde nicht abgelehnt`)
}

// Wie envsubst im Container: nur ${CSP_CONNECT_SRC_EXTRA} ersetzen (NGINX_ENVSUBST_FILTER).
function rendern(wert?: string): string {
  return template.split('${CSP_CONNECT_SRC_EXTRA}').join(envsh(wert))
}

function locationBlock(conf: string, path: string): string {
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

function csp(wert?: string): string | undefined {
  return header(locationBlock(rendern(wert), '/'), 'Content-Security-Policy-Report-Only')
}

describe('nginx.conf.template location /', () => {
  const block = locationBlock(rendern(), '/')

  // Bis zum Rauchtest in Word Desktop und Word im Web nur melden, nicht erzwingen (docs/ARCHITECTURE_sicherheit.md).
  it('liefert die CSP vorerst als Report-Only aus (gleicher Inhalt, nicht erzwingend)', () => {
    expect(header(block, 'Content-Security-Policy'), 'erzwingende CSP erst nach dem Rauchtest').toBeUndefined()
    expect(header(block, 'Content-Security-Policy-Report-Only')).toBe(STRENGE_CSP)
  })

  it('erlaubt die Einbettung im Office-iframe (kein frame-ancestors, kein X-Frame-Options)', () => {
    expect(template).not.toMatch(/frame-ancestors/)
    expect(template).not.toMatch(/X-Frame-Options/i)
  })

  it('setzt nosniff und no-referrer', () => {
    expect(header(block, 'X-Content-Type-Options')).toBe('nosniff')
    expect(header(block, 'Referrer-Policy')).toBe('no-referrer')
  })
})

describe('CSP_CONNECT_SRC_EXTRA (Variante 2 "Direkt")', () => {
  it('Standard: ohne oder mit leerer Variable bleibt die CSP unveraendert streng', () => {
    expect(csp(undefined)).toBe(STRENGE_CSP)
    expect(csp('')).toBe(STRENGE_CSP)
    expect(csp('   ')).toBe(STRENGE_CSP)
  })

  it('haengt freigegebene https-Ursprunge nur an connect-src an', () => {
    expect(csp('https://owui.example.org')).toBe(
      STRENGE_CSP.replace(
        "connect-src 'self' https://api.mistral.ai;",
        "connect-src 'self' https://api.mistral.ai https://owui.example.org;",
      ),
    )
    expect(csp('  https://a.example.org   https://b.example.org:8443 ')).toContain(
      "connect-src 'self' https://api.mistral.ai https://a.example.org https://b.example.org:8443;",
    )
  })

  it.each([
    '*',
    'https:',
    'https://*',
    'https://*.example.org',
    'http://owui.example.org',
    'owui.example.org',
    'https://owui.example.org/pfad',
    "https://owui.example.org; script-src 'unsafe-inline'",
    'https://owui.example.org;',
    "'unsafe-inline'",
    'data:',
    'https://owui.example.org"',
  ])('lehnt %s ab: Container startet nicht', wert => {
    expect(envshFehler(wert)).toContain('CSP_CONNECT_SRC_EXTRA')
  })

  it('Template enthaelt keine weitere envsubst-Variable (nginx-Variablen wie $host bleiben unberuehrt)', () => {
    expect(template.match(/\$\{[^}]*\}/g)).toEqual(['${CSP_CONNECT_SRC_EXTRA}'])
  })
})

describe('Positivliste /owui-direkt.json (Variante 2 "Direkt", Review M1)', () => {
  const liste = () => JSON.parse(readFileSync(LISTE, 'utf8'))

  it('schreibt im Image nach /usr/share/nginx/html (same-origin vom Frontend geladen)', () => {
    expect(envshText).toContain('${OWUI_DIREKT_DATEI:-/usr/share/nginx/html/owui-direkt.json}')
  })

  it('leer (Variante 1): leere Liste, auch ueber eine alte Datei hinweg', () => {
    writeFileSync(LISTE, '{"ursprunge":["https://alt.example.org"]}')
    envsh(undefined)
    expect(liste()).toEqual({ ursprunge: [] })
    writeFileSync(LISTE, 'alt')
    envsh('  ')
    expect(liste()).toEqual({ ursprunge: [] })
  })

  it('zwei Eintraege: genau diese Ursprunge in Reihenfolge', () => {
    envsh('  https://a.example.org   https://b.example.org:8443 ')
    expect(liste()).toEqual({ ursprunge: ['https://a.example.org', 'https://b.example.org:8443'] })
  })

  it.each(['https://a.example.org https://x.example.org","https://evil.example', 'https://a.example.org\\'])(
    'ungueltiger Eintrag %j: Abbruch, keine Datei',
    wert => {
      rmSync(LISTE, { force: true })
      expect(envshFehler(wert)).toContain('CSP_CONNECT_SRC_EXTRA')
      expect(existsSync(LISTE)).toBe(false)
    },
  )

  it('nicht schreibbares Ziel: Container startet nicht', () => {
    let fehler: { status: number; stderr: string } | undefined
    try {
      execFileSync('sh', ['-c', `. ./${ENVSH}`], {
        env: {
          PATH: process.env.PATH ?? '/usr/bin:/bin',
          CSP_CONNECT_SRC_EXTRA: 'https://a.example.org',
          OWUI_DIREKT_DATEI: join(LISTE, 'gibt-es-nicht', 'x.json'),
        },
        stdio: ['ignore', 'pipe', 'pipe'],
        encoding: 'utf8',
      })
    } catch (e) {
      fehler = e as { status: number; stderr: string }
    }
    expect(fehler?.status).not.toBe(0)
    expect(fehler?.stderr).toContain('owui-direkt')
  })
})

describe('Dockerfile', () => {
  it('legt die Konfiguration als Template ab und setzt nur CSP_-Variablen ein', () => {
    expect(dockerfile).toMatch(/^COPY nginx\.conf\.template \/etc\/nginx\/templates\/default\.conf\.template$/m)
    expect(dockerfile).toMatch(/^ENV NGINX_ENVSUBST_FILTER=\^CSP_$/m)
    expect(dockerfile).toMatch(/^ENV CSP_CONNECT_SRC_EXTRA=""$/m)
  })

  it('entfernt die Stock-Konfiguration vor dem Template (nicht gerendert: kein Start ohne CSP/Proxy)', () => {
    expect(dockerfile).toMatch(/^RUN rm -f \/etc\/nginx\/conf\.d\/default\.conf$/m)
    expect(dockerfile.indexOf('rm -f /etc/nginx/conf.d/default.conf')).toBeLessThan(
      dockerfile.indexOf('COPY nginx.conf.template'),
    )
  })

  it('fuehrt die Pruefung vor envsubst aus (15 < 20-envsubst-on-templates.sh, ausfuehrbar)', () => {
    expect(dockerfile).toMatch(
      /^COPY --chmod=755 docker\/15-csp-connect-src\.envsh \/docker-entrypoint\.d\/15-csp-connect-src\.envsh$/m,
    )
  })
})

describe('Proxy-Locations: keine OWUI-Cookies (Review M2)', () => {
  const bloecke = template.split(/\n(?=\s*location )/).filter(b => /^\s*location \/[a-z-]+-api\/ \{/.test(b))

  it('es gibt genau vier Proxy-Locations', () => {
    expect(bloecke).toHaveLength(4)
  })

  it.each(['/heka-api/', '/jachat-api/', '/bhk-api/', '/openwebui-api/'])('%s verwirft Set-Cookie und Cookie', pfad => {
    const block = bloecke.find(b => b.includes(`location ${pfad} {`))
    expect(block, pfad).toBeDefined()
    expect(block).toMatch(/^\s*proxy_hide_header Set-Cookie;$/m)
    expect(block).toMatch(/^\s*proxy_set_header Cookie "";$/m)
  })
})

describe('Proxy-Locations: Browser-Header leeren, Antwort-Header (OWUI >= 0.14.2, nosniff)', () => {
  const bloecke = template.split(/\n(?=\s*location )/).filter(b => /^\s*location \/[a-z-]+-api\/ \{/.test(b))
  const browserHeader = ['Origin', 'Referer', 'Sec-Fetch-Site', 'Sec-Fetch-Mode', 'Sec-Fetch-Dest', 'Sec-Fetch-User']

  it.each(['/heka-api/', '/jachat-api/', '/bhk-api/', '/openwebui-api/'])(
    '%s leert alle Browser-Header Richtung OWUI',
    pfad => {
      const block = bloecke.find(b => b.includes(`location ${pfad} {`))
      expect(block, pfad).toBeDefined()
      for (const name of browserHeader) {
        expect(block, `${pfad} ${name}`).toMatch(new RegExp(`^\\s*proxy_set_header ${name} "";$`, 'm'))
      }
    },
  )

  it.each(['/heka-api/', '/jachat-api/', '/bhk-api/', '/openwebui-api/'])(
    '%s setzt nosniff und no-referrer ohne Doppel-Header',
    pfad => {
      const block = bloecke.find(b => b.includes(`location ${pfad} {`))!
      expect(header(block, 'X-Content-Type-Options'), pfad).toBe('nosniff')
      expect(header(block, 'Referrer-Policy'), pfad).toBe('no-referrer')
      expect(block).toMatch(/^\s*proxy_hide_header X-Content-Type-Options;$/m)
      expect(block).toMatch(/^\s*proxy_hide_header Referrer-Policy;$/m)
    },
  )
})

describe('/heka-api/ (ai.hekanet.de)', () => {
  const block = locationBlock(template, '/heka-api/')

  // Der vHost sieht alle Add-in-Nutzer unter einer Adresse: ohne eigene Bremse sperrt ein einzelner Fremder alle aus.
  it('bremst Anmeldungen je Nutzeradresse, andere Aufrufe nicht', () => {
    expect(template).toMatch(
      /^map \$uri \$heka_anmeldung \{\n\s*default "";\n\s*\/api\/v1\/auths\/signin \$http_x_real_ip;\n\}$/m,
    )
    expect(template).toMatch(/^limit_req_zone \$heka_anmeldung zone=heka_anmeldung:1m rate=2r\/m;$/m)
    expect(block).toMatch(/^\s*limit_req zone=heka_anmeldung burst=3 nodelay;$/m)
    expect(block).toMatch(/^\s*limit_req_status 429;$/m)
  })

  it('laesst grosse Dokumente und lange Antworten durch wie der vorgelagerte nginx', () => {
    expect(block).toMatch(/^\s*client_max_body_size 100M;$/m)
    expect(block).toMatch(/^\s*proxy_read_timeout 600s;$/m)
  })

  // Nicht am vHost vorbei: dort liegen die Bremse fuer Anmeldungen und die gesperrten Verwaltungswege.
  it('geht ueber den oeffentlichen vHost, Zertifikat wird geprueft', () => {
    expect(block).toMatch(/^\s*set \$heka_upstream https:\/\/ai\.hekanet\.de;$/m)
    expect(block).toMatch(/^\s*proxy_set_header Host ai\.hekanet\.de;$/m)
    expect(block).toMatch(/^\s*proxy_ssl_server_name on;$/m)
    expect(block).toMatch(/^\s*proxy_ssl_name ai\.hekanet\.de;$/m)
    expect(block).toMatch(/^\s*proxy_ssl_verify on;$/m)
    expect(block).toMatch(/^\s*proxy_ssl_trusted_certificate \/etc\/ssl\/certs\/ca-certificates\.crt;$/m)
  })
})
