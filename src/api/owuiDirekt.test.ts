import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest'
import { ref } from 'vue'

// Review M1 (word-login-fix): Variante 2 "Direkt" nur fuer Ursprunge aus der Betreiber-Positivliste
// (CSP_CONNECT_SRC_EXTRA -> /owui-direkt.json). Die CSP ist nur Report-Only und haelt den Versand nicht auf.
// Jeder Test laedt die Module frisch, damit die einmal geladene (gecachte) Liste nicht in den naechsten Test wandert.

const meldung = vi.hoisted(() => ({ error: vi.fn() }))
vi.mock('@/utils/message', () => ({ message: meldung }))
vi.mock('@/i18n', () => ({ i18n: { global: { t: (key: string) => key } } }))

const PLUGIN = 'https://wordai.hekanet.de'
const LISTE_URL = `${PLUGIN}/owui-direkt.json`
const PASSWORT = 'Geheim-123!x'
const NICHT_FREIGEGEBEN = 'owuiDirectNotAllowed'
const erfolg = { token: 'jwt-neu', name: 'Erika Muster', email: 'erika@example.org' }

let speicher: Map<string, string>
let liste: () => Promise<Response>
let listenAbrufe: string[]
let ziel: Mock<(...args: any[]) => Promise<Response>>

function antwort(status: number, body: unknown = {}) {
  return new Response(JSON.stringify(body), { status })
}
const freigabe =
  (...ursprunge: unknown[]) =>
  async () =>
    antwort(200, { ursprunge })

beforeEach(() => {
  vi.resetModules()
  speicher = new Map()
  vi.stubGlobal('window', { location: { origin: PLUGIN } })
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => speicher.get(k) ?? null,
    setItem: (k: string, v: string) => void speicher.set(k, String(v)),
    removeItem: (k: string) => void speicher.delete(k),
  })
  for (const m of ['log', 'info', 'warn', 'error', 'debug'] as const) vi.spyOn(console, m).mockImplementation(() => {})
  meldung.error.mockReset()
  liste = freigabe('https://owui.example.org')
  listenAbrufe = []
  ziel = vi.fn(async () => antwort(200, erfolg))
  vi.stubGlobal('fetch', (...args: [string, RequestInit?]) => {
    if (String(args[0]).endsWith('/owui-direkt.json')) {
      listenAbrufe.push(String(args[0]))
      return liste()
    }
    return ziel(...args)
  })
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

async function module() {
  const auth = await import('./openwebuiAuth')
  const { fetchOpenWebUIModels } = await import('./openwebui')
  const { fetchKnowledgeBases, queryKnowledge } = await import('./openwebui-rag')
  const { getChatResponse } = await import('./union')
  return { auth, fetchOpenWebUIModels, fetchKnowledgeBases, queryKnowledge, getChatResponse }
}

function anmelden(openwebuiURL: string) {
  return module().then(m => m.auth.anmelden({ openwebuiURL, email: 'a@b.de', password: PASSWORT }))
}

function passwortNirgends() {
  for (const wert of speicher.values()) expect(wert).not.toContain(PASSWORT)
}

describe('Userinfo in der URL', () => {
  it.each([
    'https://chat.hekanet.de@evil.example',
    'https://user@owui.example.org',
    'https://user:pw@owui.example.org',
    'https://:pw@owui.example.org',
  ])('pruefeOwuiURL lehnt %s ab (url)', async url => {
    const { auth } = await module()
    expect(() => auth.pruefeOwuiURL(url)).toThrow(auth.OwuiAnmeldeFehler)
    try {
      auth.pruefeOwuiURL(url)
    } catch (e) {
      expect((e as { code: string }).code).toBe('url')
    }
  })

  it('anmelden mit Userinfo: Fehler url, kein Aufruf, auch wenn der Host freigegeben ist', async () => {
    liste = freigabe('https://evil.example')
    await expect(anmelden('https://chat.hekanet.de@evil.example')).rejects.toMatchObject({ code: 'url' })
    expect(ziel).not.toHaveBeenCalled()
    expect(speicher.size).toBe(0)
  })
})

describe('anmelden: Direkt-Ziel nur aus der Positivliste', () => {
  it('ausserhalb der Liste: Fehler freigabe, kein signin, nichts gespeichert', async () => {
    await expect(anmelden('https://evil.example')).rejects.toMatchObject({ code: 'freigabe' })
    expect(ziel).not.toHaveBeenCalled()
    expect(listenAbrufe).toEqual([LISTE_URL])
    expect(speicher.size).toBe(0)
    passwortNirgends()
  })

  it('Fehlercode freigabe hat einen eigenen Maskentext', async () => {
    const { auth } = await module()
    expect(auth.OWUI_FEHLER_SCHLUESSEL.freigabe).toBe(NICHT_FREIGEGEBEN)
  })

  it('innerhalb der Liste: signin an die Instanz (Ursprung kleingeschrieben, Standardport normalisiert)', async () => {
    liste = freigabe('https://OWUI.Example.org:443', 'https://b.example.org:8443')
    await anmelden('https://owui.EXAMPLE.org/')
    await anmelden('https://b.example.org:8443')
    expect(ziel.mock.calls.map(c => new URL(c[0]).href)).toEqual([
      'https://owui.example.org/api/v1/auths/signin',
      'https://b.example.org:8443/api/v1/auths/signin',
    ])
    expect(listenAbrufe).toEqual([LISTE_URL])
  })

  it('anderer Port als freigegeben: nicht freigegeben', async () => {
    liste = freigabe('https://owui.example.org')
    await expect(anmelden('https://owui.example.org:8443')).rejects.toMatchObject({ code: 'freigabe' })
    expect(ziel).not.toHaveBeenCalled()
  })

  it('useOwuiAnmeldung zeigt den Schluessel der Maske', async () => {
    const { auth } = await module()
    const a = auth.useOwuiAnmeldung(ref('https://evil.example'))
    a.email.value = 'a@b.de'
    a.passwort.value = PASSWORT
    await a.anmelden()
    expect(a.fehler.value).toBe(NICHT_FREIGEGEBEN)
    expect(ziel).not.toHaveBeenCalled()
  })
})

describe('fehlende oder kaputte Liste: nur Proxy (und localhost)', () => {
  const kaputt: [string, () => Promise<Response>][] = [
    ['404', async () => new Response('nicht da', { status: 404 })],
    ['index.html statt JSON (try_files)', async () => new Response('<!doctype html><html></html>', { status: 200 })],
    ['ursprunge kein Array', async () => antwort(200, { ursprunge: 'https://owui.example.org' })],
    ['falscher Schluessel', async () => antwort(200, { origins: ['https://owui.example.org'] })],
    ['null', async () => antwort(200, null)],
    [
      'Netzfehler',
      async () => {
        throw new TypeError('Failed to fetch')
      },
    ],
    ['nur ungueltige Eintraege', freigabe('http://owui.example.org', 'owui.example.org', 42, null, 'Unsinn')],
  ]

  it.each(kaputt)('%s: Direkt-Ziel gesperrt', async (_n, l) => {
    liste = l
    await expect(anmelden('https://owui.example.org')).rejects.toMatchObject({ code: 'freigabe' })
    expect(ziel).not.toHaveBeenCalled()
  })

  it.each(kaputt)('%s: Proxy-Ziel und localhost unveraendert', async (_n, l) => {
    liste = l
    await anmelden('https://chat.hekanet.de')
    await anmelden('http://localhost:8080')
    await anmelden('http://127.0.0.1:8080')
    expect(ziel.mock.calls.map(c => c[0])).toEqual([
      `${PLUGIN}/bhk-api/api/v1/auths/signin`,
      'http://localhost:8080/api/v1/auths/signin',
      'http://127.0.0.1:8080/api/v1/auths/signin',
    ])
  })

  it('Proxy-Ziel braucht die Liste nicht', async () => {
    await anmelden('https://jachat.hekanet.de')
    expect(ziel).toHaveBeenCalledTimes(1)
    expect(listenAbrufe).toEqual([])
  })

  it('ungueltige Eintraege werden uebersprungen, gueltige bleiben', async () => {
    liste = freigabe('http://evil.example', 7, 'https://owui.example.org')
    await anmelden('https://owui.example.org')
    expect(ziel).toHaveBeenCalledTimes(1)
  })

  it('Liste wird nur einmal geladen (gecacht), auch nach einem Fehler', async () => {
    liste = async () => {
      throw new TypeError('Failed to fetch')
    }
    await expect(anmelden('https://owui.example.org')).rejects.toMatchObject({ code: 'freigabe' })
    liste = freigabe('https://owui.example.org')
    await expect(anmelden('https://owui.example.org')).rejects.toMatchObject({ code: 'freigabe' })
    expect(listenAbrufe).toEqual([LISTE_URL])
  })
})

describe('Aufrufstellen: kein Aufruf an ein Direkt-Ziel ausserhalb der Liste', () => {
  type M = Awaited<ReturnType<typeof module>>
  function chat(m: M, basis: string) {
    const errorIssue = ref(false)
    const loading = ref(true)
    const p = m.getChatResponse({
      provider: 'openwebui',
      openwebuiBaseURL: basis,
      openwebuiAPIKey: 'sk-manuell',
      openwebuiModel: 'm',
      messages: [],
      errorIssue,
      loading,
      threadId: 't',
      onStream: () => {},
    } as never)
    return { p, errorIssue, loading }
  }
  const stellen: [string, (m: M, basis: string) => Promise<unknown>][] = [
    ['fetchOpenWebUIModels', (m, b) => m.fetchOpenWebUIModels(b, 'sk-manuell').catch(() => {})],
    ['fetchKnowledgeBases', (m, b) => m.fetchKnowledgeBases(b, 'sk-manuell').catch(() => {})],
    ['queryKnowledge', (m, b) => m.queryKnowledge(b, 'sk-manuell', 'f', {}).catch(() => {})],
    ['Chat', (m, b) => chat(m, b).p],
  ]

  it.each(stellen)('%s: ausserhalb -> kein fetch an das Ziel, eine Meldung, Token bleibt', async (_n, aufruf) => {
    speicher.set('openwebuiAPIKey', 'sk-manuell')
    ziel.mockImplementation(async () => antwort(200, []))
    await aufruf(await module(), 'https://evil.example')
    expect(ziel).not.toHaveBeenCalled()
    expect(meldung.error).toHaveBeenCalledTimes(1)
    expect(meldung.error).toHaveBeenCalledWith(NICHT_FREIGEGEBEN)
    expect(speicher.get('openwebuiAPIKey')).toBe('sk-manuell')
  })

  it.each(stellen)('%s: ausserhalb auch nach Anmeldung dort -> kein fetch', async (_n, aufruf) => {
    // z. B. Instanz spaeter aus CSP_CONNECT_SRC_EXTRA entfernt
    speicher.set('openwebuiAPIKey', 'jwt-alt')
    speicher.set('openwebuiLoginBase', 'https://evil.example')
    ziel.mockImplementation(async () => antwort(200, []))
    await aufruf(await module(), 'https://evil.example')
    expect(ziel).not.toHaveBeenCalled()
    expect(meldung.error).toHaveBeenCalledWith(NICHT_FREIGEGEBEN)
  })

  it.each(stellen)('%s: innerhalb -> fetch mit Bearer', async (_n, aufruf) => {
    ziel.mockImplementation(async () => antwort(200, []))
    await aufruf(await module(), 'https://owui.example.org/')
    expect(ziel).toHaveBeenCalledTimes(1)
    expect(String(ziel.mock.calls[0][0]).startsWith('https://owui.example.org/api/')).toBe(true)
    expect(ziel.mock.calls[0][1].headers.Authorization).toBe('Bearer sk-manuell')
    expect(meldung.error).not.toHaveBeenCalled()
  })

  it.each(stellen)('%s: Proxy-Basis ohne Liste -> fetch', async (_n, aufruf) => {
    liste = async () => new Response('', { status: 404 })
    ziel.mockImplementation(async () => antwort(200, []))
    await aufruf(await module(), `${PLUGIN}/bhk-api`)
    expect(ziel).toHaveBeenCalledTimes(1)
  })

  it('Chat ausserhalb: errorIssue unberuehrt (Meldung nicht ueberschreiben), loading false', async () => {
    const c = chat(await module(), 'https://evil.example')
    await c.p
    expect(ziel).not.toHaveBeenCalled()
    expect(c.errorIssue.value).toBe(false)
    expect(c.loading.value).toBe(false)
  })
})
