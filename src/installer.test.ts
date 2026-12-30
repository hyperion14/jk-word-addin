import { execFileSync, spawn, spawnSync } from 'node:child_process'
import {
  accessSync,
  chmodSync,
  constants,
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { createServer } from 'node:https'
import { type AddressInfo, connect } from 'node:net'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

// Installationsprogramm (installer/, docs/ARCHITECTURE_installer.md). Die macOS-Skripte laufen hier wirklich, mit HOME auf
// einem Wegwerf-Verzeichnis; curl und pgrep sind Attrappen (kein Netz). Windows: installer/tests/windows.test.ps1.
const MANIFEST = readFileSync('manifest-docker-3100.xml', 'utf8')
const ID = /<Id>([^<]+)<\/Id>/.exec(MANIFEST)![1]
const WINDOWS_DATEIEN = [
  'Entfernen.cmd',
  'Installieren.cmd',
  'LIESMICH-Windows.txt',
  'jk-word-addin.ps1',
  'manifest.xml',
]
const MACOS_DATEIEN = [
  'Entfernen.command',
  'Installieren.command',
  'LIESMICH-macOS.txt',
  'jk-word-addin.sh',
  'manifest.xml',
]
const AUSFUEHRBAR = ['Entfernen.command', 'Installieren.command']

const basis = mkdtempSync(join(tmpdir(), 'installer-'))
afterAll(() => rmSync(basis, { recursive: true, force: true }))

function vorhanden(befehl: string): boolean {
  return (process.env.PATH ?? '').split(delimiter).some(ordner => {
    try {
      accessSync(join(ordner, befehl), constants.X_OK)
      return true
    } catch {
      return false
    }
  })
}

describe('Installer macOS', () => {
  let nr = 0
  let paket: string
  let home: string
  let stubs: string
  let container: string
  let wef: string
  let ziel: string

  beforeEach(() => {
    // Sonderzeichen in beiden Pfaden: Leerzeichen, Umlaut, &, ', !, $ und Klammern.
    const wurzel = join(basis, `lauf ${++nr}`)
    paket = join(wurzel, "Müller & Söhne's (neu)! $HOME")
    home = join(wurzel, "Benutzer Jörg & Co's!")
    stubs = join(wurzel, 'stubs')
    container = join(home, 'Library/Containers/com.microsoft.Word')
    wef = join(container, 'Data/Documents/wef')
    ziel = join(wef, `${ID}.manifest.xml`)
    for (const ordner of [paket, stubs, join(container, 'Data/Documents')]) mkdirSync(ordner, { recursive: true })
    for (const datei of ['Installieren.command', 'Entfernen.command', 'jk-word-addin.sh']) {
      copyFileSync(join('installer/macos', datei), join(paket, datei))
    }
    writeFileSync(join(paket, 'manifest.xml'), MANIFEST)
    stub('curl', 0)
    stub('pgrep', 1)
  })

  // Attrappe: schreibt ihre Argumente zeilenweise nach <name>.log und endet mit dem Exitcode.
  function stub(name: string, exitcode: number) {
    const datei = join(stubs, name)
    writeFileSync(datei, `#!/bin/sh\nprintf '%s\\n' "$@" >> "$0.log"\nexit ${exitcode}\n`)
    chmodSync(datei, 0o755)
  }

  function argumente(name: string): string[] {
    const datei = join(stubs, `${name}.log`)
    return existsSync(datei) ? readFileSync(datei, 'utf8').trimEnd().split('\n') : []
  }

  function starten(aktion: 'Installieren' | 'Entfernen', env: Record<string, string> = {}) {
    const lauf = spawnSync(join(paket, `${aktion}.command`), [], {
      cwd: '/',
      env: { HOME: home, PATH: `${stubs}${delimiter}${process.env.PATH}`, LANG: 'C.UTF-8', ...env },
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    return { status: lauf.status, ausgabe: `${lauf.stdout}${lauf.stderr}` }
  }

  it('legt das Manifest als <Id>.manifest.xml in wef ab und sagt, wie es weitergeht', () => {
    const { status, ausgabe } = starten('Installieren')
    expect(ausgabe).toContain('Installiert.')
    expect(status).toBe(0)
    expect(readdirSync(wef)).toEqual([`${ID}.manifest.xml`])
    expect(readFileSync(ziel, 'utf8')).toBe(MANIFEST)
    expect(ausgabe).toContain('Start > Add-Ins')
    expect(ausgabe).toContain('https://chat.hekanet.de')
    expect(ausgabe).toMatch(/Tab "API".*Open WebUI/s) // ohne Provider-Wahl gibt es kein Anmeldefeld
    expect(ausgabe).toContain('Prüfe die Verbindung')
    expect(ausgabe).not.toMatch(/WARNUNG|Word ist gerade/)
  })

  it('erneutes Installieren aktualisiert ohne zweiten Eintrag', () => {
    starten('Installieren')
    writeFileSync(join(paket, 'manifest.xml'), MANIFEST.replace('<Version>2.0.1.0<', '<Version>2.0.2.0<'))
    const { status, ausgabe } = starten('Installieren')
    expect(status).toBe(0)
    expect(ausgabe).toContain('Aktualisiert.')
    expect(readdirSync(wef)).toEqual([`${ID}.manifest.xml`])
    expect(readFileSync(ziel, 'utf8')).toContain('<Version>2.0.2.0<')
  })

  // Downloads-Ordner fuer das Terminal gesperrt: nicht als kaputtes Paket melden.
  it.skipIf(process.getuid?.() === 0).each(['manifest.xml', 'jk-word-addin.sh'])(
    'Paketordner nicht lesbar (%s): Hinweis auf den Zugriff, nichts wird geschrieben',
    datei => {
      chmodSync(join(paket, datei), 0o000)
      const { status, ausgabe } = starten('Installieren')
      expect(status).toBe(2)
      expect(ausgabe).toContain('kann den Ordner mit dem entpackten Paket nicht lesen')
      expect(ausgabe).not.toContain('Add-in-Id')
      expect(existsSync(wef)).toBe(false)
    },
  )

  it('ersetzt einen Verweis am Ziel, statt durch ihn hindurch zu schreiben; Entfernen loescht auch tote Verweise', () => {
    mkdirSync(wef)
    const arbeitskopie = join(home, 'arbeitskopie.xml')
    writeFileSync(arbeitskopie, 'original')
    symlinkSync(arbeitskopie, ziel)
    expect(starten('Installieren').status).toBe(0)
    expect(readFileSync(arbeitskopie, 'utf8')).toBe('original')
    expect(readFileSync(ziel, 'utf8')).toBe(MANIFEST)
    rmSync(ziel)
    symlinkSync(join(home, 'gibt-es-nicht'), ziel)
    expect(starten('Entfernen').ausgabe).toContain('Entfernt.')
    expect(readdirSync(wef)).toEqual([])
  })

  it('Entfernen loescht nur die eigene Datei und laesst fremde Manifeste mit Hinweis stehen', () => {
    starten('Installieren')
    writeFileSync(join(wef, 'fremd.xml'), '<fremd/>')
    const { status, ausgabe } = starten('Entfernen')
    expect(status).toBe(0)
    expect(readdirSync(wef)).toEqual(['fremd.xml'])
    expect(ausgabe).toContain('Entfernt.')
    expect(ausgabe).toMatch(/weitere Add-ins/)
    expect(ausgabe).toContain('fremd.xml')
  })

  it('Entfernen ohne weitere Manifeste gibt keinen Cache-Hinweis', () => {
    starten('Installieren')
    const { status, ausgabe } = starten('Entfernen')
    expect(status).toBe(0)
    expect(readdirSync(wef)).toEqual([])
    expect(ausgabe).not.toMatch(/weitere Add-ins/)
  })

  it('Entfernen ohne Installation ist kein Fehler (mit und ohne Container)', () => {
    expect(starten('Entfernen')).toMatchObject({ status: 0, ausgabe: expect.stringContaining('nicht installiert') })
    rmSync(join(home, 'Library'), { recursive: true })
    expect(starten('Entfernen')).toMatchObject({ status: 0, ausgabe: expect.stringContaining('nicht installiert') })
    expect(readdirSync(home)).toEqual([])
  })

  it('ohne Word-Container: Abbruch mit Hinweis, der Container wird nicht angelegt', () => {
    rmSync(join(home, 'Library'), { recursive: true })
    const { status, ausgabe } = starten('Installieren')
    expect(status).toBe(2)
    expect(ausgabe).toMatch(/Word einmal/)
    expect(readdirSync(home)).toEqual([])
  })

  it('unfertiger Container (ohne Documents): Abbruch, nichts wird angelegt', () => {
    rmSync(join(container, 'Data'), { recursive: true })
    const { status, ausgabe } = starten('Installieren')
    expect(status).toBe(2)
    expect(ausgabe).toMatch(/Word einmal/)
    expect(readdirSync(container)).toEqual([])
  })

  // macOS meldet die Sperre "Daten anderer Apps" als EPERM ("Operation not permitted"); hier per Attrappe.
  it.each([
    ['ls', 'Installieren'],
    ['ls', 'Entfernen'],
    ['cp', 'Installieren'],
    ['rm', 'Entfernen'],
  ] as const)('macOS sperrt den Word-Ordner (%s beim %s): Meldung mit dem Weg dorthin', (befehl, aktion) => {
    if (befehl === 'rm') starten('Installieren')
    writeFileSync(join(stubs, befehl), `#!/bin/sh\necho "${befehl}: wef: Operation not permitted" >&2\nexit 1\n`)
    chmodSync(join(stubs, befehl), 0o755)
    const { status, ausgabe } = starten(aktion)
    expect(status).toBe(2)
    expect(ausgabe).toContain('Datenschutz & Sicherheit')
    expect(ausgabe).toContain('LIESMICH-macOS.txt')
    expect(ausgabe).not.toContain('Festplattenvollzugriff') // zu weitreichend, hilft hier niemandem dauerhaft
  })

  // Als root greifen die Dateirechte nicht, dann laesst sich das so nicht nachstellen.
  it.skipIf(process.getuid?.() === 0)(
    'gewoehnlicher Rechtefehler: Meldung im Wortlaut, kein Rat zu Systemeinstellungen',
    () => {
      starten('Installieren')
      chmodSync(ziel, 0o400)
      chmodSync(wef, 0o500)
      try {
        for (const aktion of ['Installieren', 'Entfernen'] as const) {
          const { status, ausgabe } = starten(aktion)
          expect(status).toBe(2)
          expect(ausgabe).toContain('Permission denied')
          expect(ausgabe).not.toContain('Datenschutz & Sicherheit')
        }
      } finally {
        chmodSync(wef, 0o755)
      }
      expect(existsSync(ziel)).toBe(true)
    },
  )

  it('Steuerzeichen in fremden Dateinamen kommen nicht ins Terminal', () => {
    starten('Installieren')
    writeFileSync(join(wef, 'x\u001B]0;falsch\u0007y.xml'), '')
    const { ausgabe } = starten('Entfernen')
    expect(ausgabe).toContain('x?]0;falsch?y.xml')
    expect(ausgabe).not.toMatch(/[\u001B\u0007]/)
  })

  it('anderer Fehler beim Ablegen: die Meldung nennt ihn, statt auf die Zugriffsrechte zu zeigen', () => {
    writeFileSync(wef, 'Datei statt Ordner')
    const { status, ausgabe } = starten('Installieren')
    expect(status).toBe(2)
    expect(ausgabe).toMatch(/FEHLER: [^]*wef/)
    expect(ausgabe).not.toContain('Datenschutz & Sicherheit')
  })

  it('Word laeuft: Hinweis auf Neustart, Installation laeuft durch', () => {
    stub('pgrep', 0)
    const { status, ausgabe } = starten('Installieren')
    expect(status).toBe(0)
    expect(ausgabe).toMatch(/Word ist gerade geöffnet/)
    expect(argumente('pgrep')).toContain('Microsoft Word')
  })

  it('prueft den Server aus dem Manifest, mit Zeitgrenze und ohne Nutzerdaten', () => {
    starten('Installieren')
    const args = argumente('curl')
    expect(args.at(-1)).toBe('https://wordai.hekanet.de/index.html')
    expect(args[0]).toBe('-q') // ~/.curlrc nicht lesen: dort koennte "insecure" stehen
    expect(args).toEqual(expect.arrayContaining(['--max-time', '--proto', '=https']))
    expect(args.join(' ')).not.toMatch(/Jörg|Benutzer|--insecure|(^| )-k( |$)/)
  })

  it('Server nicht erreichbar: nur Warnung, Installation laeuft weiter', () => {
    stub('curl', 7)
    const { status, ausgabe } = starten('Installieren')
    expect(status).toBe(0)
    expect(ausgabe).toContain('WARNUNG')
    expect(ausgabe).toContain('https://wordai.hekanet.de')
    expect(existsSync(ziel)).toBe(true)
  })

  it.skipIf(!vorhanden('openssl') || !vorhanden('curl'))(
    'echtes curl lehnt ein selbst signiertes Zertifikat ab',
    async ctx => {
      const [key, cert] = [join(paket, 'key.pem'), join(paket, 'cert.pem')]
      execFileSync(
        'openssl',
        ['req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes', '-days', '1'].concat([
          ...['-subj', '/CN=localhost', '-addext', 'subjectAltName=DNS:localhost', '-keyout', key, '-out', cert],
        ]),
        { stdio: 'ignore' },
      )
      let anfragen = 0
      const server = createServer({ key: readFileSync(key), cert: readFileSync(cert) }, (_, antwort) => {
        anfragen++
        antwort.end()
      })
      await new Promise<void>(fertig => server.listen(0, '127.0.0.1', fertig))
      const { port } = server.address() as AddressInfo
      // Manche Rechner sperren Verbindungen zu 127.0.0.1 (jkdev): dann ist hier nichts zu pruefen.
      const offen = await new Promise<boolean>(fertig => {
        const probe = connect(port, '127.0.0.1', () => fertig(true)).on('error', () => fertig(false))
        probe.on('connect', () => probe.destroy())
      })
      if (!offen) {
        server.close()
        ctx.skip('127.0.0.1 ist gesperrt')
      }
      writeFileSync(
        join(paket, 'manifest.xml'),
        MANIFEST.replaceAll('https://wordai.hekanet.de', `https://localhost:${port}`),
      )
      writeFileSync(join(home, '.curlrc'), 'insecure\n')
      rmSync(join(stubs, 'curl'))
      const lauf = (env: Record<string, string>) =>
        new Promise<string>((fertig, fehler) => {
          const kind = spawn(join(paket, 'Installieren.command'), [], {
            env: { HOME: home, PATH: `${stubs}${delimiter}${process.env.PATH}`, no_proxy: '*', ...env },
            stdio: ['ignore', 'pipe', 'pipe'],
          })
          let ausgabe = ''
          kind.stdout.on('data', teil => (ausgabe += teil))
          kind.stderr.on('data', teil => (ausgabe += teil))
          kind.on('error', fehler)
          kind.on('close', () => fertig(ausgabe))
        })
      try {
        expect(await lauf({})).toContain('WARNUNG')
        expect(anfragen).toBe(0)
        // Gegenprobe: mit dem Zertifikat als vertrauter Stelle kommt die Anfrage an, ohne Warnung.
        expect(await lauf({ CURL_CA_BUNDLE: cert })).not.toContain('WARNUNG')
        expect(anfragen).toBe(1)
      } finally {
        server.close()
      }
    },
  )

  it.each([
    ['keine GUID', MANIFEST.replace(ID, '../../../boese')],
    ['GUID mit Anhang', MANIFEST.replace(ID, `${ID}/x`)],
    ['ohne Id', MANIFEST.replace(/<Id>.*<\/Id>/, '')],
    ['zwei Ids', MANIFEST.replace(/(<Id>.*<\/Id>)/, '$1\n$1')],
  ])('ungueltige Id im Manifest (%s): Abbruch, nichts wird abgelegt', (_, manifest) => {
    writeFileSync(join(paket, 'manifest.xml'), manifest)
    for (const aktion of ['Installieren', 'Entfernen'] as const) {
      const { status, ausgabe } = starten(aktion)
      expect(status).toBe(2)
      expect(ausgabe).toMatch(/Id/)
    }
    expect(existsSync(wef)).toBe(false)
  })

  it.each(['manifest.xml', 'jk-word-addin.sh'])('fehlt %s neben dem Starter: "ZIP-Datei erst entpacken"', datei => {
    rmSync(join(paket, datei))
    for (const aktion of ['Installieren', 'Entfernen'] as const) {
      const { status, ausgabe } = starten(aktion)
      expect(status).toBe(2)
      expect(ausgabe).toMatch(/ZIP-Datei erst entpacken/)
    }
    expect(existsSync(wef)).toBe(false)
  })
})

describe('Installer Windows', () => {
  it.skipIf(!vorhanden('pwsh'))('PowerShell-Tests (installer/tests/windows.test.ps1)', { timeout: 60_000 }, () => {
    const lauf = spawnSync('pwsh', ['-NoProfile', '-File', 'installer/tests/windows.test.ps1'], { encoding: 'utf8' })
    expect(lauf.stdout + lauf.stderr).toMatch(/fehlgeschlagen=0/)
    expect(lauf.status).toBe(0)
  })

  const starter = (aktion: string) => readFileSync(`installer/windows/${aktion}.cmd`)

  it.each(['Installieren', 'Entfernen'])('%s.cmd: ASCII, nur CRLF', aktion => {
    const text = starter(aktion)
    expect(text.every(byte => byte < 128)).toBe(true)
    expect(text.toString().replaceAll('\r\n', '')).not.toMatch(/[\r\n]/)
    expect(text.toString().endsWith('\r\n')).toBe(true)
  })

  it('beide Starter unterscheiden sich nur in der Aktion', () => {
    expect(starter('Entfernen').toString()).toBe(
      starter('Installieren').toString().replace('-Aktion Installieren', '-Aktion Entfernen'),
    )
    expect(starter('Entfernen').toString()).toContain('-Aktion Entfernen')
  })

  it('Starter: Bypass nur fuer den Prozess, volle Pfade in Anfuehrungszeichen, "!" bleibt erhalten', () => {
    const text = starter('Installieren').toString()
    expect(text).toMatch(/^setlocal EnableExtensions DisableDelayedExpansion\r$/m)
    expect(text).toContain(
      '"%SystemRoot%\\System32\\WindowsPowerShell\\v1.0\\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File "%~dp0jk-word-addin.ps1"',
    )
    expect(text.match(/%~dp0/g)!.length).toBe(text.match(/"%~dp0[^"%]+"/g)!.length)
    expect(text).toMatch(/if not exist "%~dp0jk-word-addin\.ps1" goto/)
    expect(text).toMatch(/if not exist "%~dp0manifest\.xml" goto/)
    expect(text).toMatch(/ZIP-Datei erst entpacken/)
    expect(text).toMatch(/Gruppenrichtlinie/)
    expect(text).toMatch(/pause >nul\r\nexit \/b %RC%\r\n$/)
  })

  it('PowerShell-Skript: UTF-8 mit BOM (Windows PowerShell 5.1 liest sonst ANSI)', () => {
    expect([...readFileSync('installer/windows/jk-word-addin.ps1').subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf])
  })
})

describe('Installer: Regeln fuer alle Skripte', () => {
  const skripte = ['windows', 'macos'].flatMap(ordner =>
    readdirSync(join('installer', ordner)).map(datei => join('installer', ordner, datei)),
  )

  it('kein Umgehen von Schutzfunktionen, kein Nachladen, Word wird nie beendet, keine Administratorrechte', () => {
    expect(skripte).toHaveLength(6)
    const verboten =
      /xattr|spctl|sudo|osascript|Set-ExecutionPolicy|Unblock-File|SkipCertificateCheck|ServerCertificateValidationCallback|--insecure|curl .*-k\b|Invoke-Expression|\biex\b|\beval\b|DownloadFile|DownloadString|OutFile|Start-BitsTransfer|Stop-Process|taskkill|\bkill(all)?\b|pkill|RunAs|HKLM|HKEY_LOCAL_MACHINE/i
    for (const skript of skripte) expect(readFileSync(skript, 'utf8'), skript).not.toMatch(verboten)
  })

  // Sonst verwechselt Word dieses Add-in mit dem des Ursprungsprojekts (anderer Server) und Anmeldedaten landen dort.
  it('die Add-in-Id ist nicht die des Ursprungsprojekts', () => {
    for (const vorlage of ['release/instant-use/manifest.xml', 'release/self-hosted/manifest.xml']) {
      expect(readFileSync(vorlage, 'utf8').toLowerCase()).not.toContain(ID.toLowerCase())
    }
  })

  it('die Add-in-Id steht nur im Manifest', () => {
    const dateien = [
      ...skripte,
      'installer/paket-bauen.sh',
      'installer/LIESMICH-Windows.txt',
      'installer/LIESMICH-macOS.txt',
    ]
    for (const datei of dateien)
      expect(readFileSync(datei, 'utf8').toLowerCase(), datei).not.toContain(ID.toLowerCase())
  })

  it('git laesst die Zeilenenden der Windows-Dateien unveraendert', () => {
    expect(readFileSync('.gitattributes', 'utf8')).toMatch(/^installer\/windows\/\* -text$/m)
  })

  it('Pakete landen weder im Repo noch im Docker-Kontext', () => {
    expect(readFileSync('.gitignore', 'utf8').split(/\r?\n/)).toContain('/dist-installer')
    expect(readFileSync('.dockerignore', 'utf8').split(/\r?\n/)).toContain('dist-installer')
  })

  it('Anleitungen und Skripte nennen den Button so, wie er im Manifest heisst', () => {
    const label = /id="TaskpaneButton\.Label" DefaultValue="([^"]+)"/.exec(MANIFEST)![1].replaceAll('&amp;', '&')
    for (const datei of [
      'INSTALLATIONSANLEITUNG.md',
      'installer/LIESMICH-Windows.txt',
      'installer/LIESMICH-macOS.txt',
      'installer/windows/jk-word-addin.ps1',
      'installer/macos/jk-word-addin.sh',
    ]) {
      expect(readFileSync(datei, 'utf8'), datei).toContain(label)
    }
  })
})

describe.skipIf(!vorhanden('zip') || !vorhanden('unzip'))('Installer-Pakete (paket-bauen.sh)', () => {
  const ausgabe = join(basis, 'dist installer')
  const bauen = () =>
    execFileSync('bash', [join(process.cwd(), 'installer/paket-bauen.sh'), ausgabe], { cwd: '/', stdio: 'pipe' })
  beforeAll(() => void bauen())
  const entpacken = (zip: string) => {
    const ordner = mkdtempSync(join(basis, 'zip-'))
    execFileSync('unzip', ['-q', join(ausgabe, zip), '-d', ordner])
    return ordner
  }

  it('baut beide ZIPs mit genau den erwarteten Dateien, auch beim zweiten Mal', () => {
    bauen()
    expect(readdirSync(ausgabe).sort()).toEqual(['SHA256SUMS', 'jk-word-addin-macos.zip', 'jk-word-addin-windows.zip'])
    for (const [zip, dateien] of [
      ['jk-word-addin-windows.zip', WINDOWS_DATEIEN],
      ['jk-word-addin-macos.zip', MACOS_DATEIEN],
    ] as const) {
      const ordner = entpacken(zip)
      expect(readdirSync(ordner).sort()).toEqual([...dateien].sort())
      expect(readFileSync(join(ordner, 'manifest.xml'), 'utf8')).toBe(MANIFEST) // damit auch dieselbe Add-in-Id
    }
  })

  it('nimmt nur die vorgesehenen Dateien mit, keine Reste im Quell- oder Zielordner', () => {
    const repo = join(basis, 'repo kopie')
    const ziel = join(repo, 'aus')
    cpSync('installer', join(repo, 'installer'), { recursive: true })
    copyFileSync('manifest-docker-3100.xml', join(repo, 'manifest-docker-3100.xml'))
    for (const datei of ['windows/notiz.txt', 'macos/Installieren.command~'])
      writeFileSync(join(repo, 'installer', datei), '')
    mkdirSync(ziel)
    writeFileSync(join(ziel, 'jk-word-addin-alt.zip'), 'alt')
    execFileSync('bash', ['installer/paket-bauen.sh', 'aus'], {
      cwd: repo,
      stdio: 'pipe',
      env: { ...process.env, CDPATH: '/tmp' },
    })
    const inhalt = (zip: string) =>
      execFileSync('unzip', ['-Z1', join(ziel, zip)], { encoding: 'utf8' })
        .trim()
        .split('\n')
    expect(inhalt('jk-word-addin-windows.zip').sort()).toEqual([...WINDOWS_DATEIEN].sort())
    expect(inhalt('jk-word-addin-macos.zip').sort()).toEqual([...MACOS_DATEIEN].sort())
    expect(readFileSync(join(ziel, 'SHA256SUMS'), 'utf8')).not.toContain('alt')
  })

  it('SHA256SUMS passt zu den ZIPs', () => {
    expect(
      execFileSync('sha256sum', ['-c', 'SHA256SUMS'], { cwd: ausgabe, encoding: 'utf8' }).match(/: OK/g),
    ).toHaveLength(2)
  })

  it('Ausfuehrrechte bleiben im macOS-ZIP erhalten', () => {
    const ordner = entpacken('jk-word-addin-macos.zip')
    for (const datei of MACOS_DATEIEN) {
      expect(statSync(join(ordner, datei)).mode & 0o777, datei).toBe(AUSFUEHRBAR.includes(datei) ? 0o755 : 0o644)
    }
  })
})
