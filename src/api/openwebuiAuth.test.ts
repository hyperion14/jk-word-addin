import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'

import { fetchOpenWebUIModels } from './openwebui'
import { fetchKnowledgeBases, queryKnowledge } from './openwebui-rag'
import {
  abmelden,
  anmelden,
  anzeigeVerwerfen,
  bindungPruefen,
  istProxyURL,
  OwuiAnmeldeFehler,
  owuiSitzungZaehler,
  pruefeOwuiURL,
  useOwuiAnmeldung,
} from './openwebuiAuth'
import { getChatResponse } from './union'

const meldung = vi.hoisted(() => ({ error: vi.fn() }))
vi.mock('@/utils/message', () => ({ message: meldung }))
vi.mock('@/i18n', () => ({ i18n: { global: { t: (key: string) => key } } }))

const PASSWORT = 'Geheim-123!x'
const ABGELAUFEN = 'owuiSessionExpired'

let speicher: Map<string, string>
let konsole: ReturnType<typeof vi.spyOn>[]

function antwort(status: number, body: unknown = {}) {
  return new Response(JSON.stringify(body), { status })
}

// Positivliste fuer Variante 2 "Direkt" (/owui-direkt.json, same-origin); der Abruf zaehlt nicht als OWUI-Aufruf.
// Die Liste wird einmal je Modul geladen und bleibt gecacht, daher in dieser Datei fuer alle Tests gleich
// (Verhalten bei fehlender/kaputter Liste: owuiDirekt.test.ts).
const FREIGEGEBEN = ['https://owui.example.org', 'https://o.example.org', 'https://partner.example.org']

function stubFetch(impl: (...args: any[]) => Promise<Response>) {
  const fn = vi.fn(impl)
  vi.stubGlobal('fetch', (...args: any[]) =>
    String(args[0]) === 'https://wordai.hekanet.de/owui-direkt.json'
      ? Promise.resolve(antwort(200, { ursprunge: FREIGEGEBEN }))
      : fn(...args),
  )
  return fn
}

beforeEach(() => {
  speicher = new Map()
  vi.stubGlobal('window', { location: { origin: 'https://wordai.hekanet.de' } })
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => speicher.get(k) ?? null,
    setItem: (k: string, v: string) => void speicher.set(k, String(v)),
    removeItem: (k: string) => void speicher.delete(k),
  })
  konsole = (['log', 'info', 'warn', 'error', 'debug'] as const).map(m =>
    vi.spyOn(console, m).mockImplementation(() => {}),
  )
  meldung.error.mockReset()
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

function passwortNirgends() {
  for (const wert of speicher.values()) expect(wert).not.toContain(PASSWORT)
  for (const spion of konsole) expect(JSON.stringify(spion.mock.calls)).not.toContain(PASSWORT)
}

const erfolg = { token: 'jwt-abc', token_type: 'Bearer', name: 'Erika Muster', email: 'erika@example.org' }

describe('pruefeOwuiURL', () => {
  it.each(['http://owui.example.org', 'ftp://x', 'javascript:alert(1)', '', 'Unsinn', 'http://localhost.evil.org'])(
    'lehnt %j ab',
    url => {
      expect(() => pruefeOwuiURL(url)).toThrow(OwuiAnmeldeFehler)
    },
  )
  it.each(['http://localhost:3010', 'http://127.0.0.1:8080', 'https://owui.example.org'])('erlaubt %s', url => {
    expect(() => pruefeOwuiURL(url)).not.toThrow()
  })
})

describe('istProxyURL', () => {
  it('erkennt Domains aus der Proxy-Map', () => {
    expect(istProxyURL('https://constructor')).toBe(false)
    expect(istProxyURL('https://__proto__')).toBe(false)
    expect(istProxyURL('https://chat.hekanet.de')).toBe(true)
    expect(istProxyURL('https://owui.example.org')).toBe(false)
  })
})

describe('anmelden', () => {
  it('Proxy-Variante: genau ein POST an die Proxy-Adresse mit JSON-Body', async () => {
    const f = stubFetch(async () => antwort(200, erfolg))
    await anmelden({
      openwebuiURL: 'https://chat.hekanet.de',
      email: 'erika@example.org',
      password: PASSWORT,
    })
    expect(f).toHaveBeenCalledTimes(1)
    const [url, init] = f.mock.calls[0]
    expect(url).toBe('https://wordai.hekanet.de/bhk-api/api/v1/auths/signin')
    expect(init.method).toBe('POST')
    expect(init.headers['Content-Type']).toBe('application/json')
    expect(JSON.parse(init.body)).toEqual({ email: 'erika@example.org', password: PASSWORT })
  })

  it('Direkt-Variante: POST an die Instanz selbst', async () => {
    const f = stubFetch(async () => antwort(200, erfolg))
    await anmelden({
      openwebuiURL: 'https://owui.example.org',
      email: 'a@b.de',
      password: PASSWORT,
    })
    expect(f.mock.calls[0][0]).toBe('https://owui.example.org/api/v1/auths/signin')
  })

  it('Erfolg: Token und Anzeige in localStorage, Passwort nirgends', async () => {
    stubFetch(async () => antwort(200, erfolg))
    const r = await anmelden({
      openwebuiURL: 'https://owui.example.org',
      email: 'erika@example.org',
      password: PASSWORT,
    })
    expect(r).toEqual({ token: 'jwt-abc', anzeige: 'Erika Muster (erika@example.org)' })
    expect(speicher.get('openwebuiAPIKey')).toBe('jwt-abc')
    expect(speicher.get('openwebuiLoginUser')).toBe('Erika Muster (erika@example.org)')
    passwortNirgends()
  })

  it('Anzeige ohne Namen ist die E-Mail', async () => {
    stubFetch(async () => antwort(200, { token: 't', email: 'x@y.de' }))
    const r = await anmelden({
      openwebuiURL: 'https://o.example.org',
      email: 'x@y.de',
      password: PASSWORT,
    })
    expect(r.anzeige).toBe('x@y.de')
  })

  it.each([400, 401, 403])('Status %i: abgelehnt, nichts gespeichert, Passwort nirgends', async status => {
    stubFetch(async () => antwort(status, { detail: 'nein' }))
    const p = anmelden({
      openwebuiURL: 'https://o.example.org',
      email: 'a@b.de',
      password: PASSWORT,
    })
    await expect(p).rejects.toMatchObject({ code: 'abgelehnt' })
    expect(speicher.size).toBe(0)
    passwortNirgends()
  })

  it('Status 500 und unlesbare Antwort: Serverfehler', async () => {
    for (const a of [antwort(500), new Response('kein json', { status: 200 })]) {
      stubFetch(async () => a)
      const p = anmelden({
        openwebuiURL: 'https://o.example.org',
        email: 'a@b.de',
        password: PASSWORT,
      })
      await expect(p).rejects.toMatchObject({ code: 'server' })
      expect(speicher.size).toBe(0)
      passwortNirgends()
    }
  })

  // OWUI ohne Token im Body: zweiter Faktor/Freigabe ({next_step}) oder ab v0.14.2 Browser-Sitzung nur per Cookie.
  it.each([
    { next_step: 'pending' },
    { next_step: 'mfa' },
    { id: 'u1', email: 'a@b.de', name: 'A', token_type: 'Bearer' },
  ])('Antwort %j ohne Token: eigener Hinweis, nichts gespeichert', async body => {
    stubFetch(async () => antwort(200, body))
    const p = anmelden({
      openwebuiURL: 'https://o.example.org',
      email: 'a@b.de',
      password: PASSWORT,
    })
    await expect(p).rejects.toMatchObject({ code: 'keinToken' })
    expect(speicher.size).toBe(0)
    passwortNirgends()
  })

  it('TypeError ausserhalb der Map: CSP/CORS, in der Map: Netzfehler', async () => {
    stubFetch(async () => {
      throw new TypeError('Failed to fetch')
    })
    await expect(
      anmelden({ openwebuiURL: 'https://o.example.org', email: 'a@b.de', password: PASSWORT }),
    ).rejects.toMatchObject({ code: 'csp' })
    await expect(
      anmelden({
        openwebuiURL: 'https://chat.hekanet.de',
        email: 'a@b.de',
        password: PASSWORT,
      }),
    ).rejects.toMatchObject({ code: 'netz' })
    passwortNirgends()
  })

  it.each(['http://owui.example.org', 'ftp://x', 'javascript:alert(1)', '', 'Unsinn'])(
    'ungueltige URL %j: Fehler url, kein fetch',
    async url => {
      const f = stubFetch(async () => antwort(200, erfolg))
      await expect(anmelden({ openwebuiURL: url, email: 'a@b.de', password: PASSWORT })).rejects.toMatchObject({
        code: 'url',
      })
      expect(f).not.toHaveBeenCalled()
    },
  )

  it.each(['http://localhost:3010', 'http://127.0.0.1:8080', 'https://owui.example.org'])(
    '%s ruft fetch auf',
    async url => {
      const f = stubFetch(async () => antwort(200, erfolg))
      await anmelden({ openwebuiURL: url, email: 'a@b.de', password: PASSWORT })
      expect(f).toHaveBeenCalledTimes(1)
    },
  )
})

describe('abmelden', () => {
  it('entfernt Token und Anzeige und zaehlt hoch', () => {
    speicher.set('openwebuiAPIKey', 't')
    speicher.set('openwebuiLoginUser', 'x')
    const vorher = owuiSitzungZaehler.value
    abmelden()
    expect(speicher.size).toBe(0)
    expect(owuiSitzungZaehler.value).toBe(vorher + 1)
  })
})

describe('useOwuiAnmeldung', () => {
  it('leert das Passwort nach Erfolg und meldet den Fehlerschluessel bei Misserfolg', async () => {
    const m = useOwuiAnmeldung(ref('https://o.example.org'))
    m.email.value = 'a@b.de'
    m.passwort.value = PASSWORT
    stubFetch(async () => antwort(401))
    await m.anmelden()
    expect(m.fehler.value).toBe('owuiLoginFailed')
    expect(m.laeuft.value).toBe(false)
    stubFetch(async () => antwort(200, erfolg))
    await m.anmelden()
    expect(m.fehler.value).toBe('')
    expect(m.passwort.value).toBe('')
    expect(speicher.get('openwebuiAPIKey')).toBe('jwt-abc')
    passwortNirgends()
  })
})

describe('Sitzung abgelaufen an den Aufrufstellen', () => {
  const basis = 'https://o.example.org'
  beforeEach(() => {
    speicher.set('openwebuiAPIKey', 'jwt-alt')
    speicher.set('openwebuiLoginUser', 'Erika')
  })

  function pruefeAbgelaufen(f: ReturnType<typeof stubFetch>) {
    expect(speicher.has('openwebuiAPIKey')).toBe(false)
    expect(speicher.has('openwebuiLoginUser')).toBe(false)
    expect(meldung.error).toHaveBeenCalledTimes(1)
    expect(meldung.error).toHaveBeenCalledWith(ABGELAUFEN)
    expect(f).toHaveBeenCalledTimes(1)
  }

  it.each([401, 403])('fetchOpenWebUIModels %i', async status => {
    const f = stubFetch(async () => antwort(status))
    await expect(fetchOpenWebUIModels(basis, 'jwt-alt')).rejects.toThrow()
    pruefeAbgelaufen(f)
  })

  it.each([401, 403])('fetchKnowledgeBases %i', async status => {
    const f = stubFetch(async () => antwort(status))
    await expect(fetchKnowledgeBases(basis, 'jwt-alt')).rejects.toThrow()
    pruefeAbgelaufen(f)
  })

  it.each([401, 403])('queryKnowledge %i', async status => {
    const f = stubFetch(async () => antwort(status))
    await expect(queryKnowledge(basis, 'jwt-alt', 'frage', {})).rejects.toThrow()
    pruefeAbgelaufen(f)
  })

  it.each([401, 403])('Chat %i: eine Meldung, errorIssue bleibt unberuehrt', async status => {
    const f = stubFetch(async () => antwort(status))
    const errorIssue = ref(false)
    const loading = ref(true)
    await getChatResponse({
      provider: 'openwebui',
      openwebuiBaseURL: basis,
      openwebuiAPIKey: 'jwt-alt',
      openwebuiModel: 'm',
      messages: [],
      errorIssue,
      loading,
      threadId: 't',
      onStream: () => {},
    } as never)
    pruefeAbgelaufen(f)
    expect(errorIssue.value).toBe(false)
    expect(loading.value).toBe(false)
  })

  it('Gegenprobe: 500 verwirft das Token nicht', async () => {
    stubFetch(async () => antwort(500))
    await expect(fetchOpenWebUIModels(basis, 'jwt-alt')).rejects.toThrow()
    await expect(fetchKnowledgeBases(basis, 'jwt-alt')).rejects.toThrow()
    expect(speicher.get('openwebuiAPIKey')).toBe('jwt-alt')
    expect(speicher.get('openwebuiLoginUser')).toBe('Erika')
    expect(meldung.error).not.toHaveBeenCalled()
  })

  it('manuelles sk-Token wird unveraendert als Bearer gesendet', async () => {
    const f = stubFetch(async () => antwort(500, {}))
    const errorIssue = ref(false)
    await getChatResponse({
      provider: 'openwebui',
      openwebuiBaseURL: basis,
      openwebuiAPIKey: 'sk-manuell123',
      openwebuiModel: 'm',
      messages: [],
      errorIssue,
      loading: ref(true),
      threadId: 't',
      onStream: () => {},
    } as never)
    expect(f.mock.calls[0][1].headers.Authorization).toBe('Bearer sk-manuell123')
    expect(errorIssue.value).toBe(true)
  })
})

describe('H1: Token an die Anmelde-Instanz binden', () => {
  const alt = { openwebuiAPIKey: 'jwt-alt', openwebuiLoginUser: 'Erika' }
  function angemeldetAn(basis: string) {
    for (const [k, v] of Object.entries({ ...alt, openwebuiLoginBase: basis })) speicher.set(k, v)
  }

  it('Anmelden speichert die aufgeloeste Basis (Proxy und Direkt, ohne Slash)', async () => {
    stubFetch(async () => antwort(200, erfolg))
    await anmelden({ openwebuiURL: 'https://chat.hekanet.de/', email: 'a@b.de', password: PASSWORT })
    expect(speicher.get('openwebuiLoginBase')).toBe('https://wordai.hekanet.de/bhk-api')
    await anmelden({ openwebuiURL: 'https://owui.example.org/', email: 'a@b.de', password: PASSWORT })
    expect(speicher.get('openwebuiLoginBase')).toBe('https://owui.example.org')
  })

  it('Abmelden entfernt die Basis mit', () => {
    angemeldetAn('https://owui.example.org')
    abmelden()
    expect(speicher.size).toBe(0)
  })

  it('anzeigeVerwerfen (Token von Hand geaendert) verwirft auch die Basis', () => {
    angemeldetAn('https://owui.example.org')
    anzeigeVerwerfen()
    expect(speicher.has('openwebuiLoginUser')).toBe(false)
    expect(speicher.has('openwebuiLoginBase')).toBe(false)
  })

  function chat(basis: string, token = 'jwt-alt') {
    const errorIssue = ref(false)
    const loading = ref(true)
    const p = getChatResponse({
      provider: 'openwebui',
      openwebuiBaseURL: basis,
      openwebuiAPIKey: token,
      openwebuiModel: 'm',
      messages: [],
      errorIssue,
      loading,
      threadId: 't',
      onStream: () => {},
    } as never)
    return { p, errorIssue, loading }
  }

  const stellen: [string, (basis: string) => Promise<unknown>][] = [
    ['fetchOpenWebUIModels', b => fetchOpenWebUIModels(b, 'jwt-alt').catch(() => {})],
    ['fetchKnowledgeBases', b => fetchKnowledgeBases(b, 'jwt-alt').catch(() => {})],
    ['queryKnowledge', b => queryKnowledge(b, 'jwt-alt', 'f', {}).catch(() => {})],
    ['Chat', b => chat(b).p],
  ]

  it.each(stellen)('%s: andere Basis nach Anmeldung -> kein fetch, abgemeldet, eine Meldung', async (_n, aufruf) => {
    angemeldetAn('https://owui.example.org')
    const f = stubFetch(async () => antwort(200, []))
    await aufruf('https://partner.example.org')
    expect(f).not.toHaveBeenCalled()
    expect(speicher.size).toBe(0)
    expect(meldung.error).toHaveBeenCalledTimes(1)
    expect(meldung.error).toHaveBeenCalledWith(ABGELAUFEN)
  })

  it('Chat mit anderer Basis: errorIssue unberuehrt, loading false', async () => {
    angemeldetAn('https://owui.example.org')
    stubFetch(async () => antwort(200))
    const c = chat('https://partner.example.org')
    await c.p
    expect(c.errorIssue.value).toBe(false)
    expect(c.loading.value).toBe(false)
  })

  it.each(stellen)('%s: gleiche Basis -> fetch mit Bearer', async (_n, aufruf) => {
    angemeldetAn('https://owui.example.org')
    const f = stubFetch(async () => antwort(200, []))
    await aufruf('https://owui.example.org/')
    expect(f).toHaveBeenCalledTimes(1)
    expect(f.mock.calls[0][1].headers.Authorization).toBe('Bearer jwt-alt')
    expect(speicher.get('openwebuiAPIKey')).toBe('jwt-alt')
    expect(meldung.error).not.toHaveBeenCalled()
  })

  it.each(stellen)('%s: http-Fremdbasis -> kein fetch, auch ohne Anmeldung', async (_n, aufruf) => {
    speicher.set('openwebuiAPIKey', 'sk-manuell')
    const f = stubFetch(async () => antwort(200, []))
    await aufruf('http://fremd.example')
    expect(f).not.toHaveBeenCalled()
    expect(speicher.get('openwebuiAPIKey')).toBe('sk-manuell')
  })

  it.each(stellen)('%s: manuelles Token ohne Anmelde-Basis an freigegebene Direkt-Basis', async (_n, aufruf) => {
    speicher.set('openwebuiAPIKey', 'jwt-alt')
    const f = stubFetch(async () => antwort(200, []))
    await aufruf('https://partner.example.org')
    expect(f).toHaveBeenCalledTimes(1)
    expect(speicher.get('openwebuiAPIKey')).toBe('jwt-alt')
  })

  describe('bindungPruefen', () => {
    it('abweichende Basis: abgemeldet, ohne Meldung', () => {
      angemeldetAn('https://wordai.hekanet.de/bhk-api')
      const vorher = owuiSitzungZaehler.value
      expect(bindungPruefen('https://jachat.hekanet.de')).toBe(true)
      expect(speicher.size).toBe(0)
      expect(owuiSitzungZaehler.value).toBe(vorher + 1)
      expect(meldung.error).not.toHaveBeenCalled()
    })
    it('gleiche Basis (auch ueber andere Map-Domain) und ohne Anmeldung: nichts', () => {
      angemeldetAn('https://wordai.hekanet.de/bhk-api')
      expect(bindungPruefen('https://chat.bhk-x.de/')).toBe(false)
      expect(speicher.get('openwebuiAPIKey')).toBe('jwt-alt')
      speicher.clear()
      speicher.set('openwebuiAPIKey', 'sk-manuell')
      expect(bindungPruefen('https://anders.example.org')).toBe(false)
      expect(speicher.get('openwebuiAPIKey')).toBe('sk-manuell')
    })
  })
})

describe('M1: Plugin-URL kommt nur aus window.location.origin', () => {
  it('signin geht an <origin><Proxy-Pfad>, auch wenn im Formular etwas anderes steht', async () => {
    const f = stubFetch(async () => antwort(200, erfolg))
    await anmelden({
      openwebuiURL: 'https://chat.hekanet.de',
      pluginURL: 'https://boese.example.org',
      email: 'a@b.de',
      password: PASSWORT,
    } as never)
    expect(f.mock.calls[0][0]).toBe('https://wordai.hekanet.de/bhk-api/api/v1/auths/signin')
  })
})
