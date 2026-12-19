# Entwicklungsplan word-login

Auftrag: `~/auftraege/word-login-a/grundauftrag.md`, Punkte 1 bis 3. Branch `word-login` von `origin/main` (`20dd50d`,
Teile 1+2 gemergt). Lauf A: Bau (TDD je Punkt) und `/simplify`. Security-Review, Testbericht und Uebergabe folgen in
Lauf B.

Grundsatz: einfachste stabile Loesung. Proxy- und Direkt-Variante unterscheiden sich nur durch die Server-Konfiguration
(CSP und `DOMAIN_PROXY_MAP`), nicht durch einen Schalter im Frontend.

| Nr. | Punkt | Status | Commit | Tests |
|---|---|---|---|---|
| 2 | CSP `connect-src` beim Container-Start per `CSP_CONNECT_SRC_EXTRA` erweiterbar (Template + envsubst, Pruefung in `docker/15-csp-connect-src.envsh`; Standard leer = unveraendert streng, Report-Only bleibt) | erledigt | `d12fa2f` | `src/nginx.test.ts` (Standard exakt, Erweiterung nur connect-src, 12 abgelehnte Werte, Template-Variablen, Dockerfile); echter Start in `nginx:alpine` ohne Netz |
| 1 | Anmeldung URL + E-Mail + Passwort (`/api/v1/auths/signin`), Abmelden, 401/403 = Sitzung abgelaufen an allen 5 Aufrufstellen, URL-Pruefung, CSP/CORS-Meldung, manuelles Token unter "Erweitert" | erledigt | `4e546e4`, `293854f` | `src/api/openwebuiAuth.test.ts` (signin Proxy/Direkt, Passwort nie in Storage/Konsole, URL-Pruefung, Fehlercodes inkl. `keinToken`, 401/403 je Aufrufstelle, `sk-`-Key) |
| 1 | i18n: neue Texte en/zh-cn/de; Locale `de` vollstaendig (Sprachauswahl "Deutsch", Fallback de->en) | erledigt | `b0eb226`, `293854f` | `src/i18n/locales.test.ts` |
| 3 | Doku: `docs/ARCHITECTURE_anmeldung.md` (neu), `ARCHITECTURE_sicherheit.md`, `INSTALLATIONSANLEITUNG.md`, `BENUTZERHANDBUCH.md` | erledigt | `b0f92b7`, `fcd13ff` | entfaellt |
| - | `/simplify` ueber den Paket-Diff | erledigt | `bee21c4` | Suite unveraendert gruen |

Stand Ende Lauf A: lint gruen, build gruen, vitest offline 17 Dateien / 164 Tests gruen (Basis 15 / 98), tsc
unveraendert 22 vorbestehende Fehler.

## Entscheidungen

- Token-Speicher: das vorhandene Feld `openwebuiAPIKey` (localStorage, `settingPreset`). Alle Aufrufstellen (Modelle,
  Chat, Wissen) lesen es. `settings.openwebui.jwtToken` (Schema `src/settings/`) ist nur ein Migrationsspiegel und wird
  von keiner Aufrufstelle gelesen; kein zweites Feld. Anzeige "Angemeldet als" unter `openwebuiLoginUser`.
- i18n de: Anders als in word-teil2 (dort nur en/zh-cn) verlangt dieser Auftrag de/en/zh-cn. Ein Teil-Locale `de`
  waere auf zh-cn zurueckgefallen; darum `de.json` vollstaendig (alle Schluessel, Test auf gleiche Schluesselmenge),
  Fallback de->en, Standard bleibt Englisch. Dabei fielen zwei in zh-cn fehlende Schluessel auf (ergaenzt, nicht von
  Muttersprachlern geprueft).
- 403 verwirft das Token wie 401 (Auftrag). Folge: Auch ein reiner Rechte-403 (z. B. Wissensbasis ohne Zugriff) meldet
  "Sitzung abgelaufen" und meldet ab. Auch ein manueller API-Key wird verworfen.
- Anmelde-Logik als Composable `useOwuiAnmeldung` im Modul `openwebuiAuth.ts`, damit sie ohne DOM in Node testbar ist;
  die Vue-Komponente ist duenn und nur per Build/Lint abgedeckt (kein Browser-Test in diesem Lauf).
- CSP: Pruefung als `.envsh` (wird vom nginx-Entrypoint gesourced), damit der normalisierte Wert in envsubst ankommt
  und der Standard byte-gleich bleibt. Ungueltige Werte brechen den Start ab (fail-closed).

## OWUI-Version (Owner-Punkt)

Quellcode der Images geprueft: Prod-Basis v0.14.0 gibt das Token im signin-Body aus, die Anmeldung funktioniert dort.
**Ab v0.14.2 gibt OWUI Browser-Anfragen (`Sec-Fetch-*`/`Origin`, vom Browser gesetzt) kein Token mehr im Body**, nur
HttpOnly-Cookies. Nach einem OWUI-Update ueber v0.14.0 hinaus meldet die Maske "kein Token ausgegeben"; nur API-Keys
gehen dann. Loesungsweg fuer Variante 1 waere, im Proxy die Browser-Header fuer den signin-Pfad zu entfernen
(Bearer-Sitzung, nicht erneuerbar). Variante 2 haette dann keinen Passwort-Weg. Details `docs/ARCHITECTURE_anmeldung.md`.

## Lauf B: Security-Review und Fixes

Review (opus, unabhaengig) ueber `origin/main..word-login` (b53ede6): 1 hoch, 3 mittel, 6 niedrig,
`docs/word-login/security-review.md`. Hoch/mittel gefixt (TDD, Bau-Agent sonnet; Rot-Nachweis selbst: 20 neue Tests
auf b53ede6 rot), niedrig nur notiert (`docs/ARCHITECTURE_anmeldung.md`, "Offene Punkte"). Kein zweiter Review-Durchgang.

| Fund | Fix | Commit |
|---|---|---|
| H1 Token nicht an die Instanz gebunden (URL-Wechsel schickt es an die neue URL) | Anmelde-Basis `openwebuiLoginBase`; `bindungPruefen` in der Maske (still abmelden), `pruefeOwuiZiel` an allen 5 Aufrufstellen vor dem fetch (https-Pflicht, Basis = Anmelde-Basis) | `705afdb` |
| M1 Plugin-URL aus dem Formular (Passwort an Tippfehler-Host) | signin und Anmelde-Basis immer mit `getPluginURL()`; Feld gesperrt | `705afdb`, `b2e98b3` |
| M2 OWUI-Cookie `token` ueber den Proxy auf dem Add-in-Ursprung | `proxy_hide_header Set-Cookie`, `proxy_set_header Cookie ""` in allen drei Proxy-Locations | `9d7ceda` |
| M3 Doku versprach Sperre fuer Variante 2 | ARCH, Installationsanleitung, Benutzerhandbuch: heute keine technische Sperre (CSP Report-Only, OWUI CORS `*` Standard) | Doku-Commit Lauf B |

## Offen aus Lauf A (in Lauf B erledigt bzw. bewusst offen)

- v0.14.0 setzt beim signin zusaetzlich ein HttpOnly-Cookie `token` (Pfad `/`) und `device_cookie`. In Variante 1 landen
  sie ueber den Proxy auf dem Add-in-Ursprung; "Abmelden" im Add-in loescht sie nicht, und Anfragen an `/bhk-api/` waeren
  per Cookie weiter angemeldet. Kandidat: `proxy_hide_header Set-Cookie` in den Proxy-Locations (das Add-in braucht
  keine OWUI-Cookies).
- Abmelden ruft OWUI nicht auf; das JWT bleibt bis `JWT_EXPIRES_IN` (Standard 4w) gueltig.

## /simplify: Ergebnis

Vier Pruefer (Reuse, Vereinfachung, Effizienz, Altitude; sonnet) auf `20dd50d..HEAD` ohne `docs/` und Uebersetzungen.

Umgesetzt (`bee21c4`):

- localStorage-Schluessel nur ueber `localStorageKey` (neu `openwebuiLoginUser`), Lese-/Verwerf-Helfer in
  `openwebuiAuth.ts` statt Literalen in Komponente und Seiten.
- Token-Abgleich nach Anmelden/Abmelden/Ablauf einmal in `useSettingForm` statt je eine Watch in SettingsPage und
  HomePage (jede weitere Seite bekommt ihn automatisch).
- Tote 401/403-Zweige in `openwebui.ts`/`openwebui-rag.ts` entfernt.
- `abmelden` statt Wrapper um `sitzungLoeschen`; `response.json().catch(() => null)`.
- `spaeteMeldung` (`src/utils/spaeteMeldung.ts`): ein Weg fuer Meldungen mit spaet geladenem i18n/message, genutzt von
  `trackChanges.ts` und `pruefeOwuiAntwort` (vorher kopiert).
- Typ `LocalLanguage` aus dem Schema statt wiederholter Literal-Unions.

Bewusst nicht umgesetzt:

- Composable in die Komponente ziehen: Es macht die Passwort-Regeln in Node testbar (Brief), die Komponente bleibt duenn.
- Fehlercode = i18n-Schluessel (Map entfernen): kleiner Gewinn, Tests und Klarheit der Codes leiden.
- Meldung "Sitzung abgelaufen" aus der API-Schicht in die Aufrufer verlagern: fuenf Aufrufstellen in drei UI-Orten
  muessten sie je selbst zeigen; der eine Sonderfall in `union.ts` ist kleiner.
- `owuiFetch`-Wrapper fuer alle Aufrufstellen: die fuenf Stellen haben verschiedene Fehlerbehandlung, ein Wrapper waere
  eine weitere Schicht.
- `csp`/`netz` zusammenlegen: Der Auftrag verlangt die eigene CSP/CORS-Meldung fuer URLs ausserhalb der Map.
- Anzeige aus dem JWT dekodieren statt `openwebuiLoginUser`: mehr Code, API-Keys haben keinen Namen.
- Gemeinsames Token-`ref` statt Kopie in `settingForm`: Umbau von `settingForm` ausserhalb des Pakets.
- Inline-Styles in `OpenWebUILogin.vue` (Fehlerfarbe): es gibt keine vorhandene Fehlerklasse; Optik-Feinschliff.
- de.json eager laden: wenige KB, wie die anderen Locales (Effizienz-Pruefer: nichts Wesentliches).
