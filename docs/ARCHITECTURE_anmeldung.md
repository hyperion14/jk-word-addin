# ARCHITECTURE: Anmeldung am Open WebUI

IST-Stand nach Paket word-login Lauf B (Branch `word-login`, 19.12.2026, nach Security-Review und Fixes). Herleitung
und Commits: `docs/word-login/plan.md`, Review: `docs/word-login/security-review.md`. Sicherheitsgrenzen allgemein: `docs/ARCHITECTURE_sicherheit.md`.

## Ueberblick

Der Nutzer meldet sich in den Einstellungen (Provider `openwebui`) mit OWUI-URL, E-Mail und Passwort an. Das Add-in
ruft `POST <basis>/api/v1/auths/signin` mit `{email, password}` und speichert das zurueckgegebene JWT als OWUI-Zugang.
Das manuelle Feld fuer API-Key oder JWT bleibt unter "Erweitert" erhalten; API-Keys (`sk-...`) funktionieren weiter.
Kein OAuth/SSO, kein Office-Dialog, kein Cookie-Login.

| Datei | Aufgabe |
|---|---|
| `src/api/openwebuiAuth.ts` | URL-Pruefung, `anmelden`, `abmelden`, Ziel-Pruefung `pruefeOwuiZiel` und `bindungPruefen`, `pruefeOwuiAntwort` (401/403), Zaehler `owuiSitzungZaehler`, Composable `useOwuiAnmeldung` |
| `src/components/OpenWebUILogin.vue` | Maske (E-Mail, Passwort, Anmelden / "Angemeldet als ...", Abmelden), Bereich "Erweitert" als Slot; meldet bei URL-Wechsel still ab |
| `src/pages/SettingsPage.vue` | bindet die Maske ein, manuelles Token-Feld im Slot "Erweitert"; Plugin-URL und Base URL nur Anzeige |
| `src/composables/useOpenWebUIInstance.ts` | `DOMAIN_PROXY_MAP`, `resolveBaseURL` (Proxy oder Direkt) |
| `nginx.conf.template`, `docker/15-csp-connect-src.envsh`, `Dockerfile` | CSP, beim Container-Start per `CSP_CONNECT_SRC_EXTRA` erweiterbar; dieselbe Variable ergibt die Positivliste `/owui-direkt.json`; Proxy-Locations ohne OWUI-Cookies |

## Ablauf

1. URL-Pruefung (`pruefeOwuiURL`): nur `https://`, Ausnahme `http://localhost` und `http://127.0.0.1` (jeder Port)
   fuer die Entwicklung. Sonst Meldung, kein Aufruf.
2. Basis-URL: `resolveBaseURL(openwebuiURL, getPluginURL())`, siehe Varianten unten. Die Plugin-URL ist immer der
   eigene Ursprung (`window.location.origin`), nie ein Formularwert; das Feld in den Einstellungen ist gesperrt
   (Review M1: sonst gingen E-Mail und Passwort bei einem Tippfehler an `<fremder Host>/bhk-api/...`).
3. `fetch(<basis>/api/v1/auths/signin)`, POST, JSON. Ergebnis:
   - 2xx mit `token`: Token, Anzeige und Anmelde-Basis speichern, Passwort-Feld leeren, "Angemeldet als <Name>
     (<E-Mail>)".
   - 400/401/403: "Anmeldung fehlgeschlagen", nichts gespeichert.
   - 2xx ohne Token (`{next_step}` bei Zwei-Faktor/Freigabe, oder OWUI >= 0.14.2, siehe unten): Hinweis, einen
     API-Key unter "Erweitert" einzutragen (Code `keinToken`).
   - sonstiger Status oder unlesbare Antwort: Serverfehler.
   - fetch wirft (TypeError: Netz, CSP-Block, CORS): URL ausserhalb der Map -> "Instanz nicht erreichbar oder nicht
     freigegeben (CSP/CORS)" mit Verweis auf `INSTALLATIONSANLEITUNG.md`; URL in der Map -> allgemeiner Netzfehler.
4. Abmelden loescht Token, Anzeige und Anmelde-Basis lokal. Das JWT selbst bleibt auf OWUI-Seite bis zu seinem Ablauf gueltig
   (`JWT_EXPIRES_IN` der Instanz); es gibt keinen Abmelde-Aufruf an OWUI.

## Token-Speicher

- Token: localStorage-Schluessel `openwebuiAPIKey`, dasselbe Feld wie ein von Hand eingetragener Key/JWT
  (`settingForm.openwebuiAPIKey`). Kein zweites Feld. `settings.openwebui.jwtToken` im Schema `src/settings/` ist nur
  ein Migrationsspiegel und wird von keiner Aufrufstelle gelesen.
- Anzeige: localStorage-Schluessel `openwebuiLoginUser` (Name und E-Mail aus der signin-Antwort). Wird das Token von
  Hand geaendert, entfallen Anzeige und Anmelde-Basis.
- Anmelde-Basis: localStorage-Schluessel `openwebuiLoginBase`, die aufgeloeste Basis, an die der signin ging. Das
  Token gehoert nur zu dieser Instanz (Review H1). Aendert der Nutzer die OWUI-URL in der Maske und weicht die neue
  Basis ab, meldet `bindungPruefen` sofort still ab (vor dem 500-ms-Timer der Einstellungsseite, der sonst Modelle mit
  dem Token an die neue URL abriefe). Zusaetzlich prueft `pruefeOwuiZiel` an jeder Aufrufstelle vor dem fetch, siehe
  unten. Ein von Hand eingetragenes Token/API-Key hat keine Anmelde-Basis und ist nicht gebunden.
- Passwort: nur ein lokales `ref` im Composable, nie in `settingForm` (das komplett nach localStorage gespiegelt wird),
  nie in localStorage, nie in Logs. Fehlerpfade loggen weder Request-Body noch Fehlerobjekt des signin-Aufrufs.
  Nach Erfolg wird das Feld geleert. Kein automatischer Neuversuch mit Passwort.
- Seiten halten eigene `settingForm`-Kopien (HomePage liegt unter keep-alive). Anmelden, Abmelden und abgelaufene
  Sitzung zaehlen `owuiSitzungZaehler` hoch; `useSettingForm` (`src/utils/settingForm.ts`) liest dann fuer jede Kopie
  das Token neu aus localStorage. Schluessel nur ueber `localStorageKey` (`src/utils/enum.ts`).
- Zum Risiko localStorage (XSS auf dem Add-in-Ursprung) siehe `ARCHITECTURE_sicherheit.md`, "Schluessel-Speicherung".

## Ziel-Pruefung vor jedem Aufruf

`pruefeOwuiZiel(baseURL)` steht an allen fuenf OWUI-Aufrufstellen vor dem fetch (Review H1):

- Die Basis muss `https://` sein, `http://` nur fuer `localhost`/`127.0.0.1` (dieselbe Regel wie `pruefeOwuiURL`).
  Sonst kein Aufruf, das Token bleibt.
- Ist eine Anmelde-Basis gespeichert und weicht die Basis ab: kein Aufruf, abmelden, einmal "Sitzung abgelaufen, bitte
  neu anmelden" (wie bei 401), `OwuiSitzungAbgelaufenError`.

## Abgelaufene Sitzung (401/403)

`pruefeOwuiAntwort(response)` steht an allen OWUI-Aufrufstellen mit Token: Modelle (`fetchOpenWebUIModels`), Chat
(`executeOpenWebUIChatFlow` in `src/api/union.ts`), Wissen (`fetchKnowledgeBases`, `fetchKnowledgeFiles`,
`queryKnowledge`). Bei 401 oder 403: Token und Anzeige loeschen, einmal "Sitzung abgelaufen, bitte neu anmelden"
melden (`spaeteMeldung`, `src/utils/spaeteMeldung.ts`), `OwuiSitzungAbgelaufenError` werfen. Im Chat setzt dieser Fehler `errorIssue` nicht, damit HomePage die
Meldung nicht mit "Etwas ist schiefgelaufen" ueberschreibt. Andere Status (z. B. 500) verwerfen das Token nicht.
Auch ein manuell eingetragener API-Key wird bei 401/403 verworfen (Auftrag: Token verwerfen, ohne Unterschied).

## OWUI-Version (wichtig vor jedem OWUI-Update)

Geprueft am Quellcode der Images (19.12.2026):

- **v0.14.0 (Prod-Basis, `jk-openwebui/open_webui/Dockerfile`):** `/api/v1/auths/signin` gibt `token` immer im
  JSON-Body zurueck (Laufzeit `JWT_EXPIRES_IN`, Standard `4w`). Die Anmeldung funktioniert. Zusaetzlich setzt OWUI ein
  HttpOnly-Cookie `token` (und `device_cookie`, Pfad `/api/v1/auths/signin`). Die Proxy-Locations in
  `nginx.conf.template` verwerfen `Set-Cookie` und senden kein `Cookie` (Review M2): Das Add-in arbeitet nur mit
  Bearer, eine Cookie-Sitzung auf dem Add-in-Ursprung wuerde "Abmelden" ueberleben und an die anderen Proxy-Pfade
  mitgehen. In Variante 2 setzt der Browser fremde Cookies nur fuer die OWUI-Domain; Anfragen des Add-ins senden sie
  ohne `credentials` nicht mit.
- **v0.14.2 und v0.14.3:** Erkennt OWUI eine Browser-Anfrage (`Sec-Fetch-*`, `Origin`, `Referer`; diese Header
  setzt der Browser selbst, das Add-in kann sie nicht weglassen), gibt es **kein Token im Body** aus, nur Cookies
  (`utils/auth.py`, `create_session_response`). Die Anmeldung meldet dann `keinToken`; nur API-Keys gehen weiter.
  Vor einem OWUI-Update ueber v0.14.0 hinaus muss die Anmeldung neu geloest werden (z. B. in Variante 1 im Proxy die
  Browser-Header fuer den signin-Pfad entfernen, dann gilt die Anfrage als API-Client mit Bearer-Sitzung
  `ENABLE_BEARER_SESSIONS`, nicht erneuerbar, hoechstens `ACCESS_TOKEN_MAX_AGE`). Variante 2 (cross-origin) hat dann
  keinen Weg ueber das Passwort.
- Instanzen mit Zwei-Faktor oder ausstehender Freigabe liefern `{next_step: ...}` statt Token: dort nur API-Key.

## Varianten

Proxy und Direkt unterscheiden sich nur durch die Server-Konfiguration, nicht durch einen Schalter im Frontend.

### Variante 1 "Proxy" (unser Deploy, Standard)

Die Domain der eingegebenen URL steht in `DOMAIN_PROXY_MAP` (z. B. `chat.hekanet.de` -> `/bhk-api`). Alle Aufrufe gehen
same-origin an `<Plugin-URL><Proxy-Pfad>`, nginx leitet an den OWUI-Container weiter. Die CSP bleibt streng
(`connect-src 'self' https://api.mistral.ai`), CORS spielt keine Rolle. OWUI-Cookies laufen nicht ueber den Proxy
(`proxy_hide_header Set-Cookie`, `proxy_set_header Cookie ""`). Eine neue Domain kommt mit dem Deploy als
Proxy-Location plus Map-Eintrag, nicht in diesem Paket.

### Variante 2 "Direkt" (fremde Instanzen)

Die Domain steht nicht in der Map: Das Add-in ruft die eingegebene URL direkt, aber **nur, wenn ihr Ursprung in der
Positivliste des Betreibers steht**. Die Positivliste ist `CSP_CONNECT_SRC_EXTRA` (Punkt 1); sie wirkt auch, solange
die CSP nur Report-Only ist (Review M1, word-login-fix).

- `15-csp-connect-src.envsh` schreibt beim Container-Start aus den bereits per Regex geprueften Eintraegen
  `/usr/share/nginx/html/owui-direkt.json` (`{"ursprunge":["https://owui.example.org"]}`, leer bei Variante 1).
  Laesst sich die Datei nicht schreiben, startet der Container nicht.
- Das Frontend laedt die Datei einmal je Seite same-origin (`<Plugin-URL>/owui-direkt.json`, gecacht). Fehlt sie,
  ist sie kaputt oder scheitert der Abruf, ist die Liste leer: nur Proxy-Ziele und localhost.
- Geprueft wird in `pruefeOwuiZiel` (Modelle, Chat, Wissen) und vor dem signin in `anmelden`: erlaubt sind der eigene
  Ursprung (alle Proxy-Ziele der Map), `localhost`/`127.0.0.1` (Entwicklung) und Ursprunge aus der Liste
  (`URL.origin`, Host kleingeschrieben, Standardport 443 normalisiert, anderer Port = anderer Ursprung). Sonst kein
  fetch: die Maske zeigt `owuiDirectNotAllowed`, die Aufrufstellen melden es einmal (der Chat setzt dann kein
  `errorIssue`). URLs mit Zugangsdaten (`https://chat.hekanet.de@evil.example`) lehnt `pruefeOwuiURL` ab (`url`).

Ohne diese Liste (vor word-login-fix) war Variante 2 keine technische Sperre (Security-Review M3): Die CSP ist
Report-Only, und OWUI setzt `CORS_ALLOW_ORIGIN` standardmaessig auf `*`; CORS verhindert nur das Lesen der Antwort,
nicht den Versand. Jede eingetragene `https://`-Instanz bekam E-Mail, Passwort und Token. Die erzwungene CSP nach dem
Rauchtest (SR-3, `ARCHITECTURE_sicherheit.md`) kommt als zweite Schicht dazu (gleiche Liste). Die Punkte unten sind
die Konfiguration fuer eine freigegebene Instanz:

1. **Add-in-Betreiber oeffnet die CSP** beim Container-Start:
   `CSP_CONNECT_SRC_EXTRA="https://owui.example.org"` (mehrere durch Leerzeichen). Das nginx-Image setzt den Wert per
   envsubst in `connect-src` ein (`NGINX_ENVSUBST_FILTER=^CSP_`, nur diese Variable). Vorher prueft
   `15-csp-connect-src.envsh`: erlaubt sind nur einzelne `https://host[:port]`, kein `*`, kein `https:`, kein Pfad,
   kein `;`, keine Anfuehrungszeichen. Ein ungueltiger Wert verhindert den Start. Leer (Standard) = Variante 1,
   CSP unveraendert, Positivliste leer. Dieselben Eintraege werden die Positivliste `/owui-direkt.json` (siehe oben).
   Die CSP bleibt Report-Only bis zum Rauchtest (`ARCHITECTURE_sicherheit.md`).
2. **OWUI-Betreiber erlaubt die Herkunft des Add-ins** per CORS: in der OWUI-Instanz
   `CORS_ALLOW_ORIGIN=https://<Ursprung des Add-ins>` (z. B. `https://wordai.hekanet.de`; mehrere Ursprunge mit `;`
   getrennt). Ist `CORS_ALLOW_ORIGIN` auf andere Ursprunge eingeschraenkt (nicht der OWUI-Standard `*`), blockt der
   Browser die Antwort und das Add-in meldet "nicht erreichbar oder nicht freigegeben (CSP/CORS)". Credentials
   braucht es nicht, das Add-in schickt Bearer. Die Instanz muss die Anmeldung mit Passwort erlauben (`ENABLE_PASSWORD_AUTH`, Standard
   an; sonst 403 = "Anmeldung fehlgeschlagen"); reine SSO-/LDAP-Instanzen gehen nur ueber das manuelle Token unter
   "Erweitert". Fuer die Versionsgrenze siehe oben.

**Risiko Variante 2:** Jeder freigegebene Host ist ein zusaetzlicher Abflussweg fuer Dokumenttext. Eine
Prompt-Injection im Dokument kann das Modell zwar nicht direkt fetchen lassen (kein Netz-Werkzeug), aber jede
Schwachstelle, die Skript auf dem Add-in-Ursprung ausfuehrt, koennte Dokumentinhalt an jeden Host in `connect-src`
senden. Und alles, was an die freigegebene Instanz geht, verarbeitet deren Betreiber. Darum nur vertrauenswuerdige,
selbst kontrollierte Hosts freigeben, einzeln und mit Review, nie Platzhalter.

## Offene Punkte (Security-Review, niedrig, nicht umgesetzt)

Details in `docs/word-login/security-review.md`.

- N1: Abmelden laesst Alt-Kopien stehen (`openwebuiJWTToken`, `oi-mistral-settings-v2.openwebui.jwtToken` aus
  Versionen vor April 2026); keine Aufrufstelle liest sie.
- N2: Ein verspaetetes 401/403 verwirft das aktuelle Token, auch wenn die Anfrage mit einem aelteren lief.
- N3: Rechte-Fehler (OWUI 401/403 z. B. bei Wissensbasis ohne Zugriff) gelten als abgelaufene Sitzung (Auftrag).
- N4: `resolveBaseURL` liest die Map ohne `Object.hasOwn` (fail-closed, nur uneinheitlich).
- N5: Der Umweg fuer OWUI >= 0.14.2 (Browser-Header im Proxy entfernen) muesste auch `X-WebUI-Client` und `Cookie`
  beachten und hebelt eine bewusste OWUI-Schutzregel aus; eigene Security-Entscheidung, falls je noetig.
- N6: `useSettingForm` haengt bei jedem Seitenwechsel einen weiteren Watcher an (kleines Speicherleck).
- Abmelden ruft OWUI nicht auf (`/api/v1/auths/signout`); das JWT bleibt bis `JWT_EXPIRES_IN` gueltig.
- Variante 2 ist seit word-login-fix ueber die Positivliste gesperrt; die erzwungene CSP (SR-3) steht noch aus.

## Tests

- `src/api/openwebuiAuth.test.ts`: signin mit gestubbtem fetch (Proxy- und Direkt-URL, Body, Header), Speichern von
  Token und Anzeige, Passwort in keinem localStorage-Wert und keiner Konsolen-Ausgabe (Erfolg und Fehlerpfade),
  URL-Pruefung, Fehlercodes (abgelehnt, keinToken, CSP/CORS, Netz, Server), Abmelden, 401/403 an jeder Aufrufstelle (genau eine
  Meldung, kein Neuversuch, 500 verwirft nicht), `sk-`-Key im Chat unveraendert. Seit Lauf B: signin immer an
  `<window.location.origin><Proxy-Pfad>`, Anmelde-Basis speichern/verwerfen, andere Basis oder `http://`-Fremdbasis
  an jeder Aufrufstelle -> kein fetch, `bindungPruefen`.
- `src/api/owuiDirekt.test.ts` (word-login-fix): Userinfo-URL abgelehnt, Direkt-Ziel ausserhalb der Positivliste ->
  kein fetch an das Ziel (signin und jede Aufrufstelle, Meldung, Chat ohne `errorIssue`), innerhalb -> Aufruf
  (Normalisierung), fehlende/kaputte Liste -> nur Proxy und localhost, Liste einmal geladen.
- `src/nginx.test.ts`: Standard-CSP unveraendert streng, Erweiterung nur in `connect-src`, abgelehnte Werte,
  Template ohne weitere envsubst-Variablen, Dockerfile-Zeilen, drei Proxy-Locations ohne Cookies; envsh schreibt
  `owui-direkt.json` (leer, zwei Eintraege, kein Einschleusen, nicht schreibbar = Abbruch).
- `src/i18n/locales.test.ts`: de/en/zh-cn mit gleicher Schluesselmenge und Platzhaltern.
