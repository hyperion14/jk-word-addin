/**
 * Anmeldung am Open WebUI mit E-Mail und Passwort.
 * Das Passwort wird nur fuer den einen Anmelde-Aufruf gebraucht: nie gespeichert, nie geloggt.
 * Gespeichert werden das Token (Schluessel openwebuiAPIKey, wie ein manuell eingetragenes Token) und der Anzeigetext.
 */

import { type Ref, ref } from 'vue'

import { getPluginURL, proxyPfad, resolveBaseURL } from '@/composables/useOpenWebUIInstance'
import { SettingsStorage } from '@/settings/storage'
import { localStorageKey } from '@/utils/enum'
import { spaeteMeldung } from '@/utils/spaeteMeldung'

const TOKEN_KEY = localStorageKey.openwebuiAPIKey
const USER_KEY = localStorageKey.openwebuiLoginUser
/** Basis der Instanz, an der angemeldet wurde: das Token gehoert nur dorthin. */
const BASE_KEY = localStorageKey.openwebuiLoginBase

/** Zaehler, der bei Anmelden, Abmelden und abgelaufener Sitzung hochzaehlt; Seiten beobachten ihn. */
export const owuiSitzungZaehler = ref(0)

export type OwuiAnmeldeCode = 'url' | 'freigabe' | 'abgelehnt' | 'server' | 'csp' | 'netz' | 'keinToken' | 'zuViele'

/** i18n-Schluessel je Fehlercode (fuer die Maske). */
export const OWUI_FEHLER_SCHLUESSEL: Record<OwuiAnmeldeCode, string> = {
  url: 'owuiUrlNotAllowed',
  freigabe: 'owuiDirectNotAllowed',
  abgelehnt: 'owuiLoginFailed',
  server: 'owuiServerError',
  csp: 'owuiNotReachableCsp',
  netz: 'owuiNetworkError',
  keinToken: 'owuiNoToken',
  zuViele: 'owuiTooManyAttempts',
}

export class OwuiAnmeldeFehler extends Error {
  constructor(public readonly code: OwuiAnmeldeCode) {
    super(`OWUI-Anmeldung: ${code}`)
    this.name = 'OwuiAnmeldeFehler'
  }
}

/** Basis fuer Fehler, deren Meldung schon gezeigt wurde: Aufrufstellen zeigen nichts Weiteres. */
export class OwuiGemeldetError extends Error {}

/** pruefeOwuiZiel: Ziel-URL nicht erlaubt oder nicht freigegeben (Meldung schon gezeigt), kein fetch. */
export class OwuiZielAbgelehntError extends OwuiGemeldetError {
  constructor(public readonly code: 'url' | 'freigabe') {
    super(`OWUI target rejected: ${code}`)
    this.name = 'OwuiZielAbgelehntError'
  }
}

export class OwuiSitzungAbgelaufenError extends OwuiGemeldetError {
  constructor() {
    super('OWUI session expired')
    this.name = 'OwuiSitzungAbgelaufenError'
  }
}

/** 403: angemeldet, aber ohne Recht fuer diese Aktion. Das Token bleibt gueltig. */
export class OwuiKeineBerechtigungError extends OwuiGemeldetError {
  constructor() {
    super('OWUI forbidden')
    this.name = 'OwuiKeineBerechtigungError'
  }
}

/**
 * Hat der Nutzer zu diesem Fehler schon eine Meldung gesehen (abgelaufen, keine Berechtigung, URL/Freigabe)?
 * Dann zeigen Aufrufstellen keine zweite oder generische Meldung.
 */
export const istGemeldet = (error: unknown): boolean => error instanceof OwuiGemeldetError

const istLokal = (u: URL) => u.hostname === 'localhost' || u.hostname === '127.0.0.1'

/** Nur https; http nur fuer localhost und 127.0.0.1; keine Zugangsdaten in der URL (user@host). */
export function pruefeOwuiURL(url: string): void {
  let u: URL
  try {
    u = new URL((url ?? '').trim())
  } catch {
    throw new OwuiAnmeldeFehler('url')
  }
  if (u.username || u.password) throw new OwuiAnmeldeFehler('url')
  if (u.protocol === 'https:' || (u.protocol === 'http:' && istLokal(u))) return
  throw new OwuiAnmeldeFehler('url')
}

/**
 * Positivliste fuer Variante 2 "Direkt": docker/15-csp-connect-src.envsh schreibt sie beim Container-Start aus
 * CSP_CONNECT_SRC_EXTRA nach /owui-direkt.json ({"ursprunge": [...]}). Einmal je Seite geladen und gecacht;
 * fehlt sie oder ist sie kaputt, ist sie leer (nur Proxy). Noetig, weil die CSP nur Report-Only ist.
 */
let direktUrsprunge: Promise<ReadonlySet<string>> | undefined

function httpsUrsprung(eintrag: unknown): string[] {
  try {
    const u = new URL(String(eintrag))
    return typeof eintrag === 'string' && u.protocol === 'https:' ? [u.origin] : []
  } catch {
    return []
  }
}

async function ladeDirektUrsprunge(): Promise<ReadonlySet<string>> {
  try {
    const response = await fetch(`${getPluginURL()}/owui-direkt.json`, { cache: 'no-cache' })
    const data: { ursprunge?: unknown } | null = response.ok ? await response.json() : null
    return new Set(Array.isArray(data?.ursprunge) ? data.ursprunge.flatMap(httpsUrsprung) : [])
  } catch {
    return new Set()
  }
}

/**
 * Darf an diese (schon per pruefeOwuiURL gepruefte) Basis gesendet werden? Eigener Ursprung (Proxy-Ziele aus der
 * Map) und localhost immer, fremde Ursprunge nur aus der Positivliste.
 */
async function istFreigegeben(basis: string): Promise<boolean> {
  const u = new URL(basis)
  if (istLokal(u) || u.origin === new URL(getPluginURL()).origin) return true
  direktUrsprunge ??= ladeDirektUrsprunge()
  return (await direktUrsprunge).has(u.origin)
}

export function istProxyURL(openwebuiURL: string): boolean {
  return proxyPfad(openwebuiURL) !== undefined
}

/** Aufgeloeste Basis ohne Slash am Ende; die Plugin-URL ist immer der eigene Ursprung (nie aus dem Formular). */
const loginBasis = (openwebuiURL: string) => resolveBaseURL(openwebuiURL, getPluginURL()).trim().replace(/\/$/, '')

/** Token, Anzeige und Anmelde-Basis entfernen (Abmelden, abgelaufene Sitzung). */
export function abmelden(): void {
  localStorage.removeItem(TOKEN_KEY)
  localStorage.removeItem(USER_KEY)
  localStorage.removeItem(BASE_KEY)
  // Altkopien des Tokens aus frueheren Versionen: Altschluessel und jwtToken im v2-Settings-Objekt.
  localStorage.removeItem(localStorageKey.openwebuiJWTToken)
  SettingsStorage.clearJwtToken()
  owuiSitzungZaehler.value++
}

/** Gespeichertes Token ('' ohne Anmeldung). */
export const leseOwuiToken = () => localStorage.getItem(TOKEN_KEY) ?? ''

/** Anzeige "Angemeldet als ..." ('' wenn keine Anmeldung per Passwort). */
export const leseOwuiAnzeige = () => localStorage.getItem(USER_KEY) ?? ''

/** Token von Hand geaendert: die Anzeige gehoert nicht mehr dazu. */
export function anzeigeVerwerfen(): void {
  localStorage.removeItem(USER_KEY)
  localStorage.removeItem(BASE_KEY)
}

/**
 * URL in der Maske geaendert: weicht die neue Basis von der Anmelde-Basis ab, still abmelden.
 * Liefert true, wenn abgemeldet wurde. Ohne Anmelde-Basis (manuelles Token) passiert nichts.
 */
export function bindungPruefen(openwebuiURL: string): boolean {
  const gespeichert = localStorage.getItem(BASE_KEY)
  if (!gespeichert || gespeichert === loginBasis(openwebuiURL)) return false
  abmelden()
  return true
}

/**
 * Fuer die OWUI-Aufrufstellen, VOR dem fetch: nur https (http nur localhost), Direkt-Ziele nur aus der
 * Positivliste und nur die Instanz, an der angemeldet wurde. Sonst kein fetch: nicht freigegeben -> einmal melden;
 * bei fremder Basis Sitzung verwerfen und einmal melden.
 */
export async function pruefeOwuiZiel(baseURL: string): Promise<void> {
  const basis = (baseURL ?? '').trim().replace(/\/$/, '')
  try {
    pruefeOwuiURL(basis)
  } catch {
    await spaeteMeldung('error', OWUI_FEHLER_SCHLUESSEL.url)
    throw new OwuiZielAbgelehntError('url')
  }
  if (!(await istFreigegeben(basis))) {
    await spaeteMeldung('error', OWUI_FEHLER_SCHLUESSEL.freigabe)
    throw new OwuiZielAbgelehntError('freigabe')
  }
  const gespeichert = localStorage.getItem(BASE_KEY)
  if (!gespeichert || gespeichert === basis) return
  abmelden()
  await spaeteMeldung('error', 'owuiSessionExpired')
  throw new OwuiSitzungAbgelaufenError()
}

export async function anmelden(p: {
  openwebuiURL: string
  email: string
  password: string
}): Promise<{ token: string; anzeige: string }> {
  pruefeOwuiURL(p.openwebuiURL)

  const basis = loginBasis(p.openwebuiURL)
  if (!(await istFreigegeben(basis))) throw new OwuiAnmeldeFehler('freigabe')
  let response: Response
  try {
    response = await fetch(`${basis}/api/v1/auths/signin`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: p.email, password: p.password }),
    })
  } catch {
    // Fehlerobjekt nicht weitergeben: bewusst nichts loggen, was die Anfrage enthalten koennte.
    throw new OwuiAnmeldeFehler(istProxyURL(p.openwebuiURL) ? 'netz' : 'csp')
  }

  if ([400, 401, 403].includes(response.status)) throw new OwuiAnmeldeFehler('abgelehnt')
  if (response.status === 429) throw new OwuiAnmeldeFehler('zuViele')
  if (!response.ok) throw new OwuiAnmeldeFehler('server')

  const data: { token?: unknown; name?: unknown; email?: unknown } | null = await response.json().catch(() => null)
  if (!data || typeof data !== 'object') throw new OwuiAnmeldeFehler('server')
  // Ohne Token: zweiter Faktor/Freigabe ({next_step}) oder OWUI >= 0.14.2 gibt Browsern nur ein Cookie.
  if (typeof data.token !== 'string' || !data.token) throw new OwuiAnmeldeFehler('keinToken')

  const email = typeof data.email === 'string' && data.email ? data.email : p.email
  const anzeige = typeof data.name === 'string' && data.name ? `${data.name} (${email})` : email
  localStorage.setItem(TOKEN_KEY, data.token)
  localStorage.setItem(USER_KEY, anzeige)
  localStorage.setItem(BASE_KEY, basis)
  owuiSitzungZaehler.value++
  return { token: data.token, anzeige }
}

/**
 * Fuer die OWUI-Aufrufstellen: 401 = Sitzung abgelaufen (abmelden, einmal melden, erkennbarer Fehler).
 * 403 = keine Berechtigung fuer diese Aktion: einmal melden, das Token bleibt. Kein Neuversuch, kein Passwort.
 */
export async function pruefeOwuiAntwort(response: Response): Promise<void> {
  if (response.status === 401) {
    abmelden()
    await spaeteMeldung('error', 'owuiSessionExpired')
    throw new OwuiSitzungAbgelaufenError()
  }
  if (response.status === 403) {
    await spaeteMeldung('error', 'owuiForbidden')
    throw new OwuiKeineBerechtigungError()
  }
}

/** Zustand der Anmeldemaske; das Passwort bleibt ein lokales ref. */
export function useOwuiAnmeldung(urlRef: Ref<string>) {
  const email = ref('')
  const passwort = ref('')
  const fehler = ref('')
  const laeuft = ref(false)

  async function anmeldenKlick() {
    // Enter im Feld umgeht den deaktivierten Knopf: ohne E-Mail oder Passwort nichts senden.
    if (laeuft.value || !email.value.trim() || !passwort.value) return
    laeuft.value = true
    fehler.value = ''
    try {
      await anmelden({
        openwebuiURL: urlRef.value,
        email: email.value.trim(),
        password: passwort.value,
      })
      passwort.value = ''
    } catch (error) {
      fehler.value =
        error instanceof OwuiAnmeldeFehler ? OWUI_FEHLER_SCHLUESSEL[error.code] : OWUI_FEHLER_SCHLUESSEL.server
    } finally {
      laeuft.value = false
    }
  }

  return { email, passwort, fehler, laeuft, anmelden: anmeldenKlick }
}
