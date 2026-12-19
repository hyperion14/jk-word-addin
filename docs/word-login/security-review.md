# Security-Review word-login (Lauf B)

- Datum: 2026-12-19
- Diff: `origin/main..word-login` = `20dd50d7e9d9bf25120bb05fc138910fa1296134..b53ede6abad0e75076c5b43792915a6aa9685c81`
- Pruefer: Claude (Opus 5.5), unabhaengige Security-Review, nur lesend
- Methode: Diff und unveraenderte Nachbarn gelesen (`useOpenWebUIInstance.ts`, `SettingsPage.vue`, `HomePage.vue`,
  `settings/*`, `union.ts`, `diagnostics.ts`, Werkzeuge). Proben: URL-Pruefung und Map-Aufloesung mit `node` gegen
  den Code-Nachbau, CSP-Template mit dem echten `nginx:alpine`-Entrypoint (`docker run --network none`, `nginx -T`),
  OWUI-Quellcode aus den lokalen Images v0.14.0 und v0.14.2 (`utils/auth.py`, `routers/auths.py`, `config.py`,
  `utils/sessions.py`, Starlette `cors.py`). Tests `src/api/openwebuiAuth.test.ts` und `src/nginx.test.ts` offline:
  62 gruen.

## Zusammenfassung

| Einstufung | Anzahl |
|---|---|
| hoch | 1 |
| mittel | 3 |
| niedrig | 6 |

Der Kern (Passwort nie gespeichert oder geloggt, CSP-Standard byte-gleich, Pruefung von `CSP_CONNECT_SRC_EXTRA`
fail-closed, 401/403 an allen Aufrufstellen, keine Injection-Wege zum Token) ist sauber. Die Schwaechen liegen an den
Raendern: Das Token ist nicht an die Instanz gebunden, fuer die es ausgestellt wurde (H1). Die Plugin-URL wird nicht
geprueft (M1). OWUI-Cookies ueberleben das Abmelden (M2). Die Doku verspricht fuer Variante 2 eine Freigabe-Sperre, die
es heute nicht gibt (M3).

## Hoch

### H1 Token geht nach URL-Wechsel automatisch an die neue Instanz

- Ort: `src/pages/SettingsPage.vue:553-595` (Resolver-Callback und Watcher auf `[openwebuiBaseURL, openwebuiAPIKey]`
  rufen `refreshOpenWebUIModels`), `src/api/openwebui.ts:37-42`, `src/api/union.ts:202-207`. Die URL-Pruefung steht
  nur in `src/api/openwebuiAuth.ts:86` (`anmelden`).
- Problem: Das Token aus der Anmeldung ist eine volle Nutzersitzung der Instanz, an der man sich angemeldet hat
  (v0.14.0: `JWT_EXPIRES_IN`, Standard 4 Wochen). Es wird nicht an diese Instanz gebunden. Aendert der Nutzer danach die
  Open-WebUI-URL, schickt die Einstellungsseite das Token ca. 500 ms spaeter als `Authorization: Bearer` an
  `<neue URL>/api/models`. Das passiert bei jedem Tastendruck (`setTimeout` ohne Abbruch), also auch an
  Zwischenstaende. Der Chat schickt danach Token und Dokumenttext dorthin. An den Aufrufstellen gilt die
  URL-Pruefung nicht: `http://` an fremde Hosts geht auch durch (im https-Taskpane bremst nur der Mixed-Content-Block
  des Browsers). Die CSP ist Report-Only und blockt nichts. Die Anzeige "Angemeldet als ..." bleibt stehen.
- Szenario: Nutzer meldet sich an `https://chat.hekanet.de` an (Proxy `/bhk-api`). Spaeter traegt er eine Partner-Instanz
  `https://owui.partner.example` ein (Variante 2), oder auch nur `https://jachat.hekanet.de`. Die hekanet-Sitzung geht
  sofort an den Partner-Server bzw. an den jachat-Container. Wer dort Header protokolliert, kann sich bis zu 4 Wochen
  als dieser Nutzer an `chat.hekanet.de` ausgeben.
- Fix (einfach): Beim Anmelden die aufgeloeste Basis mitspeichern (z. B. `localStorageKey.openwebuiLoginBase`).
  In `OpenWebUILogin.vue` die Props `openwebuiUrl`/`pluginUrl` beobachten und bei einer Abweichung von der gespeicherten
  Basis `abmelden()` aufrufen. Der Watcher in `useSettingForm` leert das Token dann vor dem 500-ms-Timer. Zusaetzlich
  `pruefeOwuiURL` in `fetchOpenWebUIModels` und `executeOpenWebUIChatFlow` auf die Basis anwenden, oder zentral in
  `resolveBaseURL` (nicht-https ausser localhost ergibt `''`).

## Mittel

### M1 Plugin-URL ungeprueft: Passwort und Token gehen an die eingegebene Plugin-URL

- Ort: `src/api/openwebuiAuth.ts:86-90` (geprueft wird nur `p.openwebuiURL`, gesendet wird an
  `resolveBaseURL(p.openwebuiURL, p.pluginURL)`), `src/pages/SettingsPage.vue:135-140` (Feld frei editierbar) und
  `:167` (Uebergabe an die Maske).
- Problem: In Variante 1 ist das Ziel des signin `<Plugin-URL><Proxy-Pfad>`. Die Plugin-URL ist ein freies
  Eingabefeld ohne Pruefung auf https oder auf den eigenen Ursprung. Beim naechsten Laden setzt `getFunc` sie zwar
  wieder auf `window.location.origin`, bis dahin gilt aber der eingegebene Wert. Ueber
  `openwebuiBaseURL` gilt er auch fuer den Modellabruf mit Token.
- Szenario: Tippfehler oder falsche Anleitung, Plugin-URL `https://wordai.hekanet.com`, OWUI-URL
  `https://chat.hekanet.de` (Map). `pruefeOwuiURL` laesst es durch. E-Mail und Passwort gehen per POST an
  `https://wordai.hekanet.com/bhk-api/api/v1/auths/signin`, also an einen fremden Host. Das umgeht die Regel
  "Map-URL = same-origin-Proxy".
- Fix (einfach): In `anmelden` (und in `resolveBaseURL` fuer Map-Treffer) immer `getPluginURL()`
  (`window.location.origin`) nehmen statt des Formularwerts. Oder das Feld wie die Base URL `disabled` setzen. Der
  Proxy-Pfad liegt per Definition auf dem eigenen Ursprung.

### M2 OWUI-Cookie `token` landet ueber den Proxy auf dem Add-in-Ursprung und ueberlebt das Abmelden

- Ort: `nginx.conf.template:25-95` (Proxy-Locations ohne `proxy_hide_header Set-Cookie` und ohne
  `proxy_set_header Cookie ""`), `src/api/openwebuiAuth.ts:63-67` (`abmelden` loescht nur localStorage).
- Belege (OWUI v0.14.0): `routers/auths.py:924` ruft `create_signin_response(..., set_cookie=True)`.
  `utils/auth.py:772-781` setzt `token` (HttpOnly, Pfad `/` als Starlette-Standard, SameSite `lax`, `Secure` nur mit
  `WEBUI_AUTH_COOKIE_SECURE`, Standard false). `utils/auth.py:440-444` nimmt das Cookie, wenn kein
  `Authorization`-Header kommt. nginx reicht `Set-Cookie` standardmaessig durch. Ab v0.14.2 setzt OWUI fuer
  Browser-Anfragen nur noch Cookies (`create_session_response`, `set_browser_cookies`), dort wird es eher schlimmer.
- Folgen:
  1. Nach "Abmelden" (und nach "Sitzung abgelaufen" durch 403) bleibt im Taskpane-Browser eine gueltige Sitzung bis
     `JWT_EXPIRES_IN` (Standard 4 Wochen). Jede Anfrage an `/bhk-api/...` ohne Bearer ist per Cookie angemeldet.
     Nutzen koennen sie: Skript auf dem Add-in-Ursprung (XSS) auch nach dem Abmelden, ein naechster Nutzer am selben
     Rechner, Top-Level-GET-Navigationen fremder Seiten (Lax).
  2. Weil das Cookie den Pfad `/` hat, schickt der Browser die bhk-Sitzung auch an `/jachat-api/` und
     `/openwebui-api/`, also an eine andere OWUI-Instanz.
  - Bedingung: Das Cookie wird nur gespeichert, wenn der Host Erstanbieter-Cookies im Taskpane zulaesst (Word
    Desktop/WebView2 ja; Word im Web im fremden iframe wird `Lax` beim Setzen meist verworfen).
- Fix (einfach): In alle drei Proxy-Locations `proxy_hide_header Set-Cookie;` und `proxy_set_header Cookie "";`. Das
  Add-in arbeitet nur mit Bearer und braucht keine OWUI-Cookies. Dazu ein Test in `src/nginx.test.ts`. Optional beim
  Abmelden `POST <basis>/api/v1/auths/signout` mit Bearer, damit OWUI die Sitzung serverseitig beendet, soweit die
  Version das kann.

### M3 Doku verspricht fuer Variante 2 eine Freigabe-Sperre, die es heute nicht gibt

- Ort: `docs/ARCHITECTURE_anmeldung.md:91-104` ("Das funktioniert nur, wenn beide Seiten mitspielen", "Ohne diese
  Einstellung blockt der Browser die Antwort"), `INSTALLATIONSANLEITUNG.md:121-129`, `BENUTZERHANDBUCH.md:276`
  ("funktionieren nur, wenn der Administrator sie freigegeben hat").
- Problem: Beide Sperren sind heute offen.
  1. Die CSP ist Report-Only (`nginx.conf.template:20`). `CSP_CONNECT_SRC_EXTRA` blockt nichts und gibt auch nichts
     frei.
  2. Bei OWUI ist `CORS_ALLOW_ORIGIN` standardmaessig `*` (`config.py:2270`), mit `allow_credentials=True`
     (`main.py:773-778`). Starlette spiegelt dann jeden Origin (`cors.py:37,112-115,163-164`). Eine OWUI-Instanz mit
     Standardwerten nimmt also Anfragen von jedem Ursprung an.
  - Folge: Jede https-Instanz, die ein Nutzer eintraegt, bekommt heute ohne Zutun eines Administrators E-Mail,
    Passwort, Token und Dokumenttext. Die Doku stellt CSP und CORS als wirksame Freigabe dar. Das fuehrt bei Betreiber
    und Nutzer zu falscher Sicherheit.
- Inhaltlich richtig ist: `CORS_ALLOW_ORIGIN` exakt auf den Add-in-Ursprung, kein `*`. Credentials braucht es nicht,
  weil das Add-in Bearer schickt. Diese Empfehlung steht so in der Doku.
- Fix: Die drei Stellen korrigieren. Solange die CSP Report-Only ist, gibt es keine technische Sperre fuer fremde
  Instanzen. Bei OWUI ist `CORS_ALLOW_ORIGIN=*` der Standard, das schliesst nur der fremde Betreiber selbst. Die
  wirksame Sperre kommt erst mit der erzwungenen CSP (SR-3). Im Benutzerhandbuch statt "funktionieren nur, wenn ...
  freigegeben" schreiben: "nur Instanzen eintragen, die der Administrator freigegeben hat".

## Niedrig

### N1 Abmelden laesst Alt-Kopien des Tokens stehen

- Ort: `src/api/openwebuiAuth.ts:63-67`, `src/settings/storage.ts:247`, `src/settings/useSettings.ts:20-31`.
- Vor `097523d` (April 2026) schrieb die App `openwebui.jwtToken` in `oi-mistral-settings-v2`. `useSettings`
  speichert bei jeder Aenderung (z. B. `trackAiChanges`) das ganze Objekt mit diesem Altwert neu. Der Legacy-Schluessel
  `openwebuiJWTToken` wird auch nicht entfernt. Beide liest keine Aufrufstelle (die Doku "Migrationsspiegel" stimmt).
  Ein altes Token kann dort aber unbegrenzt liegen bleiben, auch nach "Abmelden".
- Fix: In `abmelden()` zusaetzlich `localStorage.removeItem('openwebuiJWTToken')`. In
  `SettingsStorage.autoCorrectSettings` `corrected.openwebui.jwtToken = ''` setzen, oder das Feld aus dem Schema nehmen.

### N2 Ein verspaetetes 401/403 verwirft das falsche Token

- Ort: `src/api/openwebuiAuth.ts:120-125`.
- `pruefeOwuiAntwort` loescht immer das aktuell gespeicherte Token, nicht das der fehlgeschlagenen Anfrage.
  - Szenario: Sitzung laeuft ab, ein Modellabruf ist noch unterwegs, der Nutzer meldet sich neu an. Das 401 der alten
    Anfrage kommt danach und loescht das frische Token.
  - Szenario: Waehrend der URL-Eingabe (H1) antwortet ein Zwischen-Host mit 401 und meldet den Nutzer ab.
  - Fremd-401 anderer Anbieter (Mistral usw.) beruehren das OWUI-Token nicht, umgekehrt auch nicht.
- Fix: Das benutzte Token mitgeben, `pruefeOwuiAntwort(response, token)`, und `abmelden()` nur aufrufen, wenn
  `leseOwuiToken() === token`.

### N3 Rechte-Fehler gelten als abgelaufene Sitzung

- Ort: `src/api/openwebuiAuth.ts:121`, `src/api/openwebui-rag.ts:67,95,138`.
- OWUI meldet fehlende Rechte teils mit 401/403. Beispiel v0.14.0 `routers/knowledge.py:1137-1140`:
  `GET /api/v1/knowledge/{id}` ohne Zugriff gibt `401 ACCESS_PROHIBITED`. Das meldet den Nutzer ab. Das entspricht dem
  Auftrag ("ohne Unterschied") und ist sicherheitlich fail-safe. Die Wissens-Funktionen sind derzeit nicht verdrahtet
  (`OpenWebUIRagSettings.vue` wird nirgends eingebunden).
- Fix: Keiner noetig. Bei Aktivierung von RAG den Fehlertext von OWUI (`detail`) auswerten oder nur 401 ohne
  `ACCESS_PROHIBITED` als Ablauf werten.

### N4 `resolveBaseURL` liest die Map ohne `Object.hasOwn`

- Ort: `src/composables/useOpenWebUIInstance.ts:43` (im Gegensatz zu `istProxyURL`, `openwebuiAuth.ts:59`).
- `https://__proto__` bzw. `https://constructor` liefern `https://wordai.hekanet.de[object Object]` bzw.
  `...defunction Object() {...}`. Probe: beides ergibt eine ungueltige URL, `fetch` wirft vor jedem Netzverkehr.
  Damit fail-closed, nicht ausnutzbar. Die beiden Funktionen sind aber uneinheitlich (Meldung "csp" statt "url").
- Fix: `const proxyPath = Object.hasOwn(DOMAIN_PROXY_MAP, openwebuiDomain) ? DOMAIN_PROXY_MAP[openwebuiDomain] : undefined`.

### N5 Doku zu OWUI >= 0.14.2: Umweg schwaecht eine OWUI-Schutzmassnahme, Erkennung unvollstaendig beschrieben

- Ort: `docs/ARCHITECTURE_anmeldung.md:69-76`.
- Die Tatsachen stimmen. v0.14.2 gibt Browser-Anfragen kein Token im Body (`create_session_response`,
  `browser = set_cookie or is_browser_request(request)`), nur Cookies.
- Unvollstaendig ist die Erkennung: `is_browser_request` (`utils/sessions.py:136-143`) prueft neben
  `Sec-Fetch-*`/`Origin`/`Referer` auch `X-WebUI-Client: browser` und ein vorhandenes Sitzungs-Cookie.
- Der vorgeschlagene Umweg (Browser-Header im Proxy entfernen) hebelt bewusst die OWUI-Regel "Cookie credentials must
  never be convertible into bearer credentials" aus. Das ist eine Sicherheitsentscheidung, keine reine Technikfrage.
- Fix: Den Satz ergaenzen: auch `Cookie` entfernen (passt zu M2), und den Umweg vor Umsetzung als eigene
  Security-Entscheidung kennzeichnen.

### N6 `useSettingForm` haengt bei jeder HomePage-Aktivierung einen weiteren Watcher an

- Ort: `src/utils/settingForm.ts:42-44` mit `src/pages/HomePage.vue:825-834` (`reloadSettings` in `onActivated`,
  HomePage unter keep-alive).
- Jeder Wechsel zurueck zur HomePage legt ein neues Formular und einen neuen Watcher auf `owuiSitzungZaehler` an. Die
  alten werden nie gestoppt, weil die Komponente nie unmountet. Das ist ein kleines Speicherleck und schreibt Tokens in
  verwaiste Formular-Kopien, ohne Sicherheitsfolge.
- Fix: In `reloadSettings` nur die Werte uebernehmen (`Object.assign(settingForm.value, initializeSettings())`), oder
  den Watcher einmalig auf Modulebene halten.

## Geprueft, in Ordnung

### 1. Passwort

- Das Passwort ist nur ein lokales `ref` in `useOwuiAnmeldung` (`openwebuiAuth.ts:129-155`). Es steht nicht in
  `settingForm` (das `addWatch` komplett nach localStorage spiegelt), nicht in `useSettings` und nicht in
  Office-Settings. sessionStorage wird nicht benutzt. `OpenWebUILogin` liegt in der SettingsPage, die nicht unter
  keep-alive steht. Beim Verlassen der Seite wird das ref verworfen.
- Kein Logging: Der `fetch`-Fehler wird verschluckt (`openwebuiAuth.ts:95-98`). `OwuiAnmeldeFehler` traegt nur den
  Code. Der Antwort-Body wird nicht geloggt. `logDiagnostic` filtert ohnehin auf Metadaten (`diagnostics.ts`). Die
  Meldungen sind feste i18n-Schluessel, kein Server-Text. Das Passwort geht nur im JSON-Body an signin, nie in eine URL.
- Nach Erfolg wird das Feld geleert (`:145`). Nach einem Fehler bleibt es zur Korrektur stehen (ueblich).
  `autocomplete="current-password"` ueberlaesst das Speichern dem Passwortmanager des Nutzers.
- Kein automatischer Neuversuch mit Passwort. `laeuft` verhindert Doppel-Absenden. Die Tests pruefen localStorage und
  Konsole auf das Passwort, auch in den Fehlerpfaden.

### 2. Token-Speicher und Abmelden

- Das Token liegt nur unter `openwebuiAPIKey`, die Anzeige unter `openwebuiLoginUser`. `abmelden` entfernt beide und
  zaehlt `owuiSitzungZaehler` hoch. `useSettingForm` zieht das Token in jeder Formular-Kopie nach (HomePage unter
  keep-alive inklusive). `addWatch` schreibt danach `''` zurueck, kein Altwert.
- `checkAuth` und `refreshOpenWebUIModels` rufen ohne Token nicht auf. Ein leerer Bearer, bei dem OWUI auf das Cookie
  zurueckfallen wuerde, entsteht also nicht.
- Von Hand geaendertes Token: `@input="verwerfen"` entfernt die Anzeige.
- Rest: alte Kopien (N1) und das OWUI-Cookie (M2). Das JWT bleibt serverseitig bis zum Ablauf gueltig. Das ist
  dokumentiert (`ARCHITECTURE_anmeldung.md:34`).

### 3. 401/403

- `pruefeOwuiAntwort` steht an allen fuenf OWUI-Aufrufstellen mit Token: `openwebui.ts:46`, `union.ts:219`,
  `openwebui-rag.ts:67,95,138`. Andere `fetch`-Stellen gibt es nur fuer Mistral (fest `api.mistral.ai`), ohne
  OWUI-Bezug. Der signin selbst wertet 400/401/403 als "abgelehnt" und verwirft nichts.
- Kein Neuversuch, kein Passwort im Pfad. 500 verwirft nicht. Im Chat setzt `OwuiSitzungAbgelaufenError` `errorIssue`
  nicht.
- Fremd-401 (Mistral, LangChain-Anbieter) laufen nicht ueber `pruefeOwuiAntwort` und loeschen kein OWUI-Token.
  Umgekehrt loescht ein OWUI-401 keine anderen Keys. Einschraenkungen siehe N2, N3.

### 4. URL-Pruefung

Probe (`node`, `new URL` wie im Code):

- `HTTPS://`, `HtTp://localhost`, `http://LOCALHOST` werden normalisiert und korrekt behandelt.
- `http://localhost@evil.com`, `http://127.0.0.1.evil.com`, `http://localhost.:3000` und `http://[::1]` werden
  abgelehnt. IPv6-Loopback ist nicht zugelassen (fail-closed).
- `http://0x7f000001`, `http://127.1`, `http://2130706433` normalisiert WHATWG zu `127.0.0.1`. Erlaubt, aber echtes
  Loopback.
- `javascript:` wird abgelehnt.
- Map-Aufloesung nur ueber `hostname[:port]` aus `new URL`: `https://chat.hekanet.de.evil.com`,
  `https://evil.com/chat.hekanet.de`, `https://evil.com?@chat.hekanet.de` und `https://evil.com#@...` gehen direkt
  an `evil.com`. Keine fremde URL kommt auf den Proxy-Pfad. Das ist auch unkritisch, der Proxy-Pfad ist der eigene
  Ursprung.
- `https://user@chat.hekanet.de`, `https://chat.hekanet.de\@evil.com` (Backslash = Pfad), `:443`, `/../`, `?`, `#`,
  Trailing-Slash und Grossschreibung landen korrekt auf `/bhk-api`. `:8443` und `chat.hekanet.de.` (Punkt am Ende)
  gehen direkt. Kein Leck, nur nicht gemappt.
- Prototyp-Namen: siehe N4, fail-closed.
- Offen bleiben der URL-Wechsel nach der Anmeldung (H1) und die Plugin-URL (M1).

### 5. CSP

- Gerendert mit dem echten `nginx:alpine`-Entrypoint: Mit leerem `CSP_CONNECT_SRC_EXTRA` ist der CSP-Header
  byte-gleich zu `origin/main:nginx.conf` (`cmp`). Die ganze Datei unterscheidet sich nur in zwei Kommentarzeilen und
  einem Zeilenende. `$host`, `$uri`, `$remote_addr`, `$jachat_upstream` usw. bleiben unberuehrt
  (`NGINX_ENVSUBST_FILTER=^CSP_`, im Template nur `${CSP_CONNECT_SRC_EXTRA}`).
- Abgelehnt mit Container-Abbruch (Exit 1, nginx startet nicht): `*`, `https:`, `https://*.x.org`,
  `https://a.org;script-src *`, `https://a.org'`, `data:`, `http://a.org`, `https://a.org/`, `$host`,
  `https://a.org${CSP_X}`, CR am Ende, Tab-getrennter Muell.
- Zeilenumbruch zwischen zwei gueltigen Ursprungen wird wie ein Leerzeichen getrennt, jeder Teil einzeln geprueft. Das
  ist unkritisch.
- fail-closed: `exit 1` im gesourcten `.envsh` beendet die Entrypoint-Pipeline, `set -e` beendet den Entrypoint.
  `COPY --chmod=755` braucht BuildKit, ohne BuildKit scheitert der Build (auch fail-closed).
- Der Regex laesst harmlose Formen zu (`a..b`, Port bis 99999, IP-Literale). Kein Injection-Weg.
- Die CSP bleibt Report-Only, wie dokumentiert (Folge siehe M3).

### 6. Prompt-Injection

- Agent-Werkzeuge: `generalTools` (`getCurrentDate`, `calculateMath` ueber mathjs `evaluate`) und die Word-Werkzeuge
  in `src/utils/wordTools/` haben keinen Zugriff auf `localStorage`, `fetch`, Settings oder Router (geprueft per grep).
- OWUI laeuft ohnehin ohne Agent-Modus (`HomePage.vue:631`).
- Es gibt kein `v-html`, `innerHTML`, `insertHtml`, `insertOoxml`, `eval` oder `new Function`. Chat-Ausgabe und Toasts
  (`Message.vue:12`) sind Text-Interpolation.
- Kein Werkzeug kann einen Login ausloesen, die URL aendern oder Token bzw. Passwort lesen. Dokumentinhalt erreicht
  nur das gewaehlte Modell.

### 7. CORS-Doku und OWUI-Version

- Die Empfehlung `CORS_ALLOW_ORIGIN` exakt auf den Add-in-Ursprung, mehrere mit `;`, kein `*`, ist richtig. Fuer
  Bearer braucht es keine Credentials.
- Das Risiko der Variante 2 (zusaetzlicher Abflussweg, Betreiber sieht alles, nur vertrauenswuerdige Hosts einzeln
  freigeben) ist sachlich richtig beschrieben.
- Falsch ist die Wirkung der Sperren: siehe M3.
- OWUI >= 0.14.2 (kein Token im Body fuer Browser-Anfragen, nur Cookies, `{next_step}` bei MFA/Freigabe):
  am Quellcode v0.14.0/v0.14.2 bestaetigt. Ergaenzungen siehe N5.
- v0.14.0 gibt das Token immer im Body zurueck (`utils/auth.py:804-806`). Die Anmeldung funktioniert dort wie beschrieben.

### 8. Sonstiges

- "Angemeldet als": `name`/`email` aus der signin-Antwort laufen als i18n-Parameter in eine `{{ }}`-Interpolation, also
  escaped. Die Parameterwerte werden von vue-i18n nicht als Nachrichtensyntax kompiliert. Kein XSS.
- Fehlermeldungen der Maske sind feste Schluessel ohne Server-Text. Die Chat-Fehlermeldung mit `errorBody` geht nur in
  ein `Error` und in `logDiagnostic`, das nur Metadaten ausgibt.
- Antworten mit Token werden nirgends geloggt. Das Token steht nie in einer URL.
- Timing: "abgelehnt" unterscheidet nicht zwischen unbekannter E-Mail und falschem Passwort. Keine Aufzaehlung ueber
  das Add-in.
- `@keyup.enter` umgeht `:disabled` (leeres Passwort wird gesendet, OWUI antwortet 400). Harmlos.
