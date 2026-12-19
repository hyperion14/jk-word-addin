import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { type Component, createRenderer, defineComponent, h, nextTick, ref } from 'vue'

// Maske fuer die OWUI-Anmeldung an der echten Komponente und den echten Funktionen aus openwebuiAuth.ts.
// Kein jsdom im Projekt: ein kleiner Renderer baut den Baum als einfache Objekte (wie HomePage.keepAlive.client.test.ts).

interface Knoten {
  tag: string
  text: string
  kinder: Knoten[]
  eltern: Knoten | null
  props: Record<string, any>
  value?: unknown
  listeners: Record<string, ((e: unknown) => void)[]>
  addEventListener: (name: string, fn: (e: unknown) => void) => void
  removeEventListener: () => void
}

function knoten(tag: string, text = ''): Knoten {
  const k: Knoten = {
    tag,
    text,
    kinder: [],
    eltern: null,
    props: {},
    listeners: {},
    addEventListener: (name, fn) => void (k.listeners[name] ??= []).push(fn),
    removeEventListener() {},
  }
  return k
}

function entfernen(k: Knoten) {
  if (!k.eltern) return
  k.eltern.kinder.splice(k.eltern.kinder.indexOf(k), 1)
  k.eltern = null
}

function alle(wurzel: Knoten, tag: string): Knoten[] {
  return wurzel.kinder.flatMap(k => [...(k.tag === tag ? [k] : []), ...alle(k, tag)])
}

function text(k: Knoten): string {
  return k.tag === '#text' ? k.text : k.kinder.map(text).join('')
}

const { createApp } = createRenderer<Knoten, Knoten>({
  createElement: tag => knoten(tag),
  createText: t => knoten('#text', t),
  createComment: t => knoten('#comment', t),
  setText: (k, t) => {
    k.text = t
  },
  setElementText: (k, t) => {
    k.kinder.forEach(c => (c.eltern = null))
    k.kinder = []
    if (t) {
      const neu = knoten('#text', t)
      neu.eltern = k
      k.kinder.push(neu)
    }
  },
  insert: (kind, eltern, anker) => {
    entfernen(kind)
    const i = anker ? eltern.kinder.indexOf(anker) : -1
    eltern.kinder.splice(i < 0 ? eltern.kinder.length : i, 0, kind)
    kind.eltern = eltern
  },
  remove: entfernen,
  parentNode: k => k.eltern,
  nextSibling: k => (k.eltern ? (k.eltern.kinder[k.eltern.kinder.indexOf(k) + 1] ?? null) : null),
  patchProp: (k, key, _alt, neu) => {
    k.props[key] = neu
    if (key === 'value') k.value = neu
  },
})

const PLUGIN = 'https://wordai.hekanet.de'
const PROXY_BASIS = `${PLUGIN}/bhk-api`
const erfolg = { token: 'jwt-neu', name: 'Erika Muster', email: 'erika@example.org' }

let speicher: Map<string, string>
let fetchSpion: ReturnType<typeof vi.fn>

beforeEach(() => {
  speicher = new Map()
  vi.stubGlobal('window', { location: { origin: PLUGIN } })
  // v-model (vModelText) liest document.activeElement beim Aktualisieren
  vi.stubGlobal('document', { activeElement: null })
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => speicher.get(k) ?? null,
    setItem: (k: string, v: string) => void speicher.set(k, String(v)),
    removeItem: (k: string) => void speicher.delete(k),
  })
  speicher.set('localLanguage', 'en')
  fetchSpion = vi.fn(async () => new Response(JSON.stringify(erfolg), { status: 200 }))
  vi.stubGlobal('fetch', fetchSpion)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

async function ruhe() {
  for (let i = 0; i < 3; i++) await nextTick()
}

function angemeldet(basis = PROXY_BASIS) {
  speicher.set('openwebuiAPIKey', 'jwt-alt')
  speicher.set('openwebuiLoginUser', 'Erika Muster (erika@example.org)')
  speicher.set('openwebuiLoginBase', basis)
}

async function aufbauen(start: { url?: string; token?: string } = {}) {
  const { default: OpenWebUILogin } = (await import('@/components/OpenWebUILogin.vue')) as { default: Component }
  const { i18n } = await import('@/i18n')
  const auth = await import('@/api/openwebuiAuth')
  const url = ref(start.url ?? 'https://chat.hekanet.de')
  const token = ref(start.token ?? speicher.get('openwebuiAPIKey') ?? '')
  const slot = { verwerfen: () => {} }
  const Wurzel = defineComponent({
    render: () =>
      h(
        OpenWebUILogin,
        { openwebuiUrl: url.value, token: token.value },
        {
          advanced: (p: { verwerfen: () => void }) => {
            slot.verwerfen = p.verwerfen
            return h('span', 'erweitert')
          },
        },
      ),
  })
  const wurzel = knoten('root')
  const app = createApp(Wurzel)
  app.use(i18n)
  app.mount(wurzel)
  await ruhe()
  const t = (schluessel: string, p?: Record<string, string>) => i18n.global.t(schluessel, p ?? {})
  return { app, wurzel, url, token, slot, auth, t }
}

const knopf = (wurzel: Knoten, beschriftung: string) => {
  const k = alle(wurzel, 'button').find(b => text(b).trim() === beschriftung)
  expect(k, `Knopf ${beschriftung}`).toBeDefined()
  return k!
}

const enter = (k: Knoten) => k.props.onKeyup({ key: 'Enter' })

function felder(wurzel: Knoten) {
  const [email, passwort] = alle(wurzel, 'input')
  return { email, passwort }
}

describe('OpenWebUILogin: URL-Watch', () => {
  it('anderes Ziel als bei der Anmeldung: still abgemeldet, Formular wieder da', async () => {
    angemeldet()
    const { app, wurzel, url, auth, t } = await aufbauen()
    expect(text(wurzel)).toContain(t('owuiSignedInAs', { name: 'Erika Muster (erika@example.org)' }))
    const zaehler = auth.owuiSitzungZaehler.value

    url.value = 'https://jachat.hekanet.de'
    await ruhe()

    expect(speicher.has('openwebuiAPIKey')).toBe(false)
    expect(speicher.has('openwebuiLoginUser')).toBe(false)
    expect(speicher.has('openwebuiLoginBase')).toBe(false)
    expect(auth.owuiSitzungZaehler.value).toBe(zaehler + 1)
    expect(text(wurzel)).not.toContain('Signed in as')
    expect(alle(wurzel, 'input')).toHaveLength(2)
    app.unmount()
  })

  it('gleiche Basis (andere Map-Domain, Slash am Ende): bleibt angemeldet', async () => {
    angemeldet()
    const { app, wurzel, url } = await aufbauen()
    url.value = 'https://chat.bhk-x.de/'
    await ruhe()
    expect(speicher.get('openwebuiAPIKey')).toBe('jwt-alt')
    expect(text(wurzel)).toContain('Signed in as')
    app.unmount()
  })
})

describe('OpenWebUILogin: Enter', () => {
  it.each([
    ['leeres Passwort', 'erika@example.org', ''],
    ['leere E-Mail', '', 'geheim'],
    ['nur Leerzeichen als E-Mail', '   ', 'geheim'],
  ])('%s: kein fetch, kein Fehlertext', async (_n, mail, passwort) => {
    const { app, wurzel } = await aufbauen()
    await setzeEingaben(wurzel, mail, passwort)
    const eingabe = felder(wurzel)
    enter(eingabe.passwort)
    enter(eingabe.email)
    await ruhe()
    expect(fetchSpion).not.toHaveBeenCalled()
    expect(text(wurzel)).not.toContain('Sign-in failed')
    expect(speicher.has('openwebuiAPIKey')).toBe(false)
    app.unmount()
  })

  it('Gegenprobe: mit E-Mail und Passwort sendet Enter genau einen signin', async () => {
    const { app, wurzel } = await aufbauen()
    await setzeEingaben(wurzel, 'erika@example.org', 'geheim')
    enter(felder(wurzel).passwort)
    await new Promise(r => setTimeout(r, 0))
    await ruhe()
    expect(fetchSpion).toHaveBeenCalledTimes(1)
    expect(fetchSpion.mock.calls[0][0]).toBe(`${PROXY_BASIS}/api/v1/auths/signin`)
    expect(speicher.get('openwebuiAPIKey')).toBe('jwt-neu')
    app.unmount()
  })
})

describe('OpenWebUILogin: Abmelden', () => {
  it('Knopf Sign out entfernt Token, Anzeige und Basis und zeigt das Formular', async () => {
    angemeldet()
    const { app, wurzel, t } = await aufbauen()
    knopf(wurzel, t('owuiSignOut')).props.onClick()
    await ruhe()
    expect(speicher.has('openwebuiAPIKey')).toBe(false)
    expect(speicher.has('openwebuiLoginUser')).toBe(false)
    expect(speicher.has('openwebuiLoginBase')).toBe(false)
    expect(alle(wurzel, 'input')).toHaveLength(2)
    expect(text(wurzel)).not.toContain('Signed in as')
    app.unmount()
  })
})

describe('OpenWebUILogin: manuell eingetragener Token', () => {
  it('Token ohne Anzeige: Hinweis und Entfernen-Knopf, Formular bleibt', async () => {
    speicher.set('openwebuiAPIKey', 'sk-manuell')
    const { app, wurzel, token, auth, t } = await aufbauen()
    expect(text(wurzel)).toContain(t('owuiManualAccess'))
    expect(alle(wurzel, 'input')).toHaveLength(2)

    const zaehler = auth.owuiSitzungZaehler.value
    knopf(wurzel, t('owuiRemove')).props.onClick()
    await ruhe()
    expect(speicher.has('openwebuiAPIKey')).toBe(false)
    expect(auth.owuiSitzungZaehler.value).toBe(zaehler + 1)

    // Die Seiten ziehen das leere Token ueber den Zaehler nach (Prop token): Hinweis weg.
    token.value = ''
    await ruhe()
    expect(text(wurzel)).not.toContain(t('owuiManualAccess'))
    app.unmount()
  })

  it('reagiert, wenn der Nutzer unter Erweitert ein Token eintippt oder loescht', async () => {
    const { app, wurzel, token, t } = await aufbauen({ token: '' })
    expect(text(wurzel)).not.toContain(t('owuiManualAccess'))
    token.value = 'sk-getippt'
    await ruhe()
    expect(text(wurzel)).toContain(t('owuiManualAccess'))
    token.value = ''
    await ruhe()
    expect(text(wurzel)).not.toContain(t('owuiManualAccess'))
    app.unmount()
  })

  it('Anmeldung per Passwort zeigt keinen Hinweis "manuell"', async () => {
    angemeldet()
    const { app, wurzel, t } = await aufbauen()
    expect(text(wurzel)).not.toContain(t('owuiManualAccess'))
    app.unmount()
  })
})

describe('OpenWebUILogin: verwerfen aus dem advanced-Slot', () => {
  it('Token von Hand geaendert: Anzeige und Basis weg, Token bleibt, Formular wieder da', async () => {
    angemeldet()
    const { app, wurzel, slot } = await aufbauen()
    expect(text(wurzel)).toContain('Signed in as')
    expect(text(wurzel)).toContain('erweitert')

    slot.verwerfen()
    await ruhe()

    expect(speicher.has('openwebuiLoginUser')).toBe(false)
    expect(speicher.has('openwebuiLoginBase')).toBe(false)
    expect(speicher.get('openwebuiAPIKey')).toBe('jwt-alt')
    expect(text(wurzel)).not.toContain('Signed in as')
    expect(alle(wurzel, 'input')).toHaveLength(2)
    app.unmount()
  })
})

// Setzt E-Mail und Passwort wie eine Eingabe: v-model hoert auf "input" und liest el.value.
async function setzeEingaben(wurzel: Knoten, mail: string, passwort: string) {
  const { email, passwort: pw } = felder(wurzel)
  for (const [feld, wert] of [
    [email, mail],
    [pw, passwort],
  ] as const) {
    feld.value = wert
    for (const fn of feld.listeners.input ?? []) fn({ target: feld })
  }
  await ruhe()
}
