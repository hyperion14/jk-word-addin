# Security Review word-rest

- Umfang: `git diff origin/main..word-rest` (18 Commits, 32 Dateien), Auftragspunkte 1-20 aus
  `~/auftraege/word-rest-b/grundauftrag.md`, Schwerpunkte Proxy-Header, 401/403, Abmelden, Map-Aufloesung, Dockerfile,
  Schreib-Warteschlange, Kommentar-Werkzeuge, Verlaufsgrenze, Header in den OWUI-locations.
- Stand: `word-rest` = `ad0bb3f757ca64f7204f0567947f9b1c432aed3c`.
- Methode: Diff und betroffene Aufrufstellen gelesen, Aussagen aus `plan.md` und den ARCH-Dokumenten am Code
  nachgeprueft. OWUI-Quellcode in den lokalen Images v0.14.0, v0.14.2 und v0.14.3 gelesen (`utils/sessions.py`,
  `utils/asgi_middleware.py`, `utils/auth.py`). nginx im echten `nginx:alpine` gerendert (`nginx -T`, ok) und in einem
  Container ohne Netz gegen eine Stub-Upstream geprobt: POST mit Origin/Referer/Sec-Fetch-*/Cookie, 200, 307, 500 und
  502 in allen drei OWUI-locations. Zwei Proben als vitest in einer getrennten Kopie
  (`~/laeufe/word-rest-b/sec-probe/src/secprobe.test.ts`, nicht im Repo), gestartet mit
  `REPO=~/laeufe/word-rest-b/sec-probe ~/laeufe/word-rest-b/wt.sh src/secprobe.test.ts`: beide Fehlerszenarien
  (M1, M2) nachgestellt.

## Zusammenfassung

| Stufe | Anzahl | IDs |
|---|---|---|
| hoch | 0 | - |
| mittel | 2 | M1, M2 |
| niedrig | 6 | L1-L6 |

## Geprueft ohne Befund

- **Proxy-Header (Punkt 1):** Alle drei locations (`/jachat-api/`, `/bhk-api/`, `/openwebui-api/`) leeren `Origin`,
  `Referer` und `Sec-Fetch-Site/-Mode/-Dest/-User`, und zwar nur Richtung OWUI (`proxy_set_header`). Die Probe hat
  bestaetigt, dass bei OWUI alle sechs Header leer ankommen und auch `Cookie` leer ist. `Authorization` geht durch.
  Antworten (200, 307, 500, 502) enthalten in keiner location ein `Set-Cookie`. Ein `Location` von OWUI geht
  unveraendert durch (kein `proxy_redirect`, weil `proxy_pass` Variablen nutzt). Er zeigt auf denselben Host ohne
  Prefix, landet also in `location /` (statisch), daher kein Token-Abfluss.
- **Cookie-Sitzungen und CSRF:** OWUI >= 0.14.2 (`asgi_middleware.py:120-125`) prueft die Herkunft nur bei
  Session-Cookie oder bei Browser-Anfragen an `/api/v1/auths`. Ueber den Proxy kommt nie ein Cookie an, und es geht
  nie ein `Set-Cookie` zurueck. Damit gibt es keine Umgebungs-Credentials, die eine fremde Seite ausnutzen koennte.
  Alle anderen OWUI-Aufrufe brauchen `Authorization` bzw. einen API-Key-Header, und der Browser setzt keinen davon
  automatisch. `x-webui-client` wird nicht geleert, das ist aber unkritisch: es kann OWUI nur auf "Browser" stellen,
  und die Cookies dazu werden ausgeblendet. Weil `Origin` fehlt, setzt OWUIs CORS-Middleware keine
  `Access-Control-Allow-*`-Header mehr. Fremde Ursprunge koennen Proxy-Antworten also nicht lesen (eher eine
  Verschaerfung).
- **401/403 (Punkte 3-5):** `pruefeOwuiAntwort` (openwebuiAuth.ts:235-245): Nur 401 ruft `abmelden`, 403 behaelt das
  Token. Alle Aufrufstellen (Modelle, Wissen, Dateien, Abfrage, Chat) rufen die Funktion vor jeder eigenen
  Fehlerbehandlung auf. `fetchOpenWebUIModels` reicht dieselbe Fehlerinstanz weiter, `istGemeldet` greift also in
  SettingsPage, und `union.ts` setzt kein `errorIssue`, damit gibt es keine Doppelmeldung. Endlosschleifen gibt es
  nicht: Modelle laden nur bei Aenderung von URL/Basis/Token/Anbieter. Nach 401 ist das Token leer, und die Watcher
  laden dann nicht neu.
- **Abmelden, sichtbare Kopien (Punkt 10):** `abmelden` entfernt `openwebuiAPIKey`, Anzeige, Basis,
  `openwebuiJWTToken` und das gespeicherte v2-`jwtToken`. Die settingForm-Kopien von SettingsPage und HomePage
  (keep-alive) ziehen das Token ueber den einen Watcher nach (settingForm.ts:49-51 schreibt in das jeweils aktuelle
  `form.value`). SettingsPage schreibt danach `''` zurueck. Ausnahme ist die In-Memory-Kopie in `useSettings`, siehe M1.
- **Map-Aufloesung (Punkt 8):** `proxyPfad` nutzt `Object.prototype.hasOwnProperty.call`. `constructor`, `__proto__`
  und `toString` sind keine Proxy-Domains. `resolveBaseURL` und `istProxyURL` nutzen dieselbe Funktion. Die
  Userinfo-Variante `https://chat.hekanet.de@evil.example` loest nach `evil.example` auf, `pruefeOwuiURL` lehnt sie ab,
  und `pruefeOwuiZiel` laesst sie ohne Positivliste nicht durch. `https://x@chat.hekanet.de` loest auf den eigenen
  Proxy auf, das ist harmlos. Gross-/Kleinschreibung und Standardport werden durch `URL` normalisiert. Der Eintrag
  `wordai.hekanet.de` ist entfernt.
- **Dockerfile (Punkt 12):** `rm -f /etc/nginx/conf.d/default.conf` steht vor dem COPY des Templates. Ist das Template
  nicht gerendert, gibt es keinen server-Block und damit keinen Port. Die envsh endet bei ungueltigem Wert oder nicht
  schreibbarer `owui-direkt.json` mit `exit 1`, und der Entrypoint bricht ab (Container-Probe in
  `~/laeufe/word-rest-b/container-probe.txt`). Fehlt die `owui-direkt.json`, liefert `try_files` die `index.html`; das
  JSON-Parsen scheitert, die Positivliste bleibt leer (fail-closed).
- **Header in den OWUI-locations (Punkt 20/9):** Auf server-Ebene gab und gibt es kein `add_header`. Die CSP
  (Report-Only) stand schon vor dem Diff nur in `location /`. Durch die neuen `add_header` in den OWUI-locations geht
  also nichts verloren. Upstream-`X-Content-Type-Options`/`Referrer-Policy` werden ausgeblendet, und die Probe zeigt
  jeden Header nur einmal, auch bei 307/500/502 (`always`). Haertung siehe L6.
- **Kommentar-Werkzeuge (Punkte 15/16):** `$top: 51` mit nur drei Eigenschaften, Ausgabe hoechstens 50, das JSON ist
  auf 20 000 Zeichen begrenzt und bleibt gueltig. Fremdtext ist gekuerzt, `<<<`/`>>>`-Folgen sind entschaerft,
  `JSON.stringify` maskiert Anfuehrungszeichen und Zeilenumbrueche, die Datenmarke laesst sich also nicht schliessen.
  `addComment` prueft Text und `searchText` vor jedem Word-Zugriff, das Zod-Schema erzwingt `string`/`boolean`. Dass
  eine Prompt-Injection aus Kommentaren grundsaetzlich moeglich bleibt, ist im Konzept dokumentiert (Datenmarke ist
  nur ein Hinweis, die KI-Aenderungen bleiben sichtbar). Die Standardaktivierung ist laut Grundauftrag nicht im Scope.
- **Verlaufsgrenze (Punkt 19):** `buildChatMessages` ist die einzige Stelle fuer Chat, Agent und OWUI-Chat. Die
  Grenzen von 40 Nachrichten und 60 000 Zeichen greifen. Die neueste Nachricht bleibt auch dann, wenn sie die
  Zeichengrenze allein reisst, und der Systemprompt zaehlt nicht mit. Beides ist dokumentiert und so gewollt, ein
  Sicherheitsproblem ist es nicht, denn der Nutzer steuert beides selbst. Nach dem Kuerzen beginnt der Verlauf mit
  `human`, die Systemnachricht steht genau einmal vorn. Werkzeugergebnisse innerhalb eines Agent-Laufs sind nicht
  Teil des Verlaufs und fallen nicht unter die Grenze (Hinweis, kein Fund).
- **Einfuegen ohne Klartext-Fallback nach Zeitueberschreitung (common.ts:37-42):** Der automatische Doppel-Fallback
  ist wirksam verhindert. Was nach der Zeitueberschreitung trotzdem passieren kann, steht in M2.
- **Anmeldemaske (Punkte 7, 11):** Enter mit leeren Feldern sendet nichts. "Entfernen" ruft `abmelden`. Das Passwort
  bleibt ein lokales ref und wird nach Erfolg geleert.

## Funde

### Hoch

Keine.

### Mittel

**M1 - Abmelden: altes v2-`jwtToken` kommt aus dem `useSettings`-Singleton zurueck**
`src/settings/storage.ts:50-55`, `src/settings/useSettings.ts:22-34`, `src/api/openwebuiAuth.ts:141`

`clearJwtToken()` leert das Token nur im gespeicherten v2-Objekt (`load` -> `save`). Die In-Memory-Kopie
`settingsInstance` in `useSettings` (angelegt im setup der SettingsPage) behaelt das alte `openwebui.jwtToken`. Der
Watcher dort speichert bei jeder spaeteren Aenderung das ganze Objekt (Debounce 500 ms) und schreibt das Token zurueck.
Das Gleiche passiert, wenn ein Speichern beim Abmelden schon wartet.

Fehlerszenario: Ein Nutzer hat aus einer frueheren Version ein `oi-mistral-settings-v2` mit `jwtToken`, also genau der
Fall, den Punkt 10 beheben soll. Er oeffnet die Einstellungen, klickt "Abmelden" bzw. "Entfernen" und schaltet danach
auf derselben Seite "KI-Aenderungen als Ueberarbeitung markieren" um. 500 ms spaeter steht das alte Token wieder in
`localStorage`. Die Probe in `sec-probe` hat das nachgestellt: nach `abmelden()` ist `jwtToken` `''`, nach dem
Umschalten wieder `alt-jwt`. Heute liest niemand diese Kopie, sie bleibt aber als Zugangsdaten-Rest auf dem Geraet,
also "Token bleibt nach Abmelden liegen".

Einfachster Fix: `jwtToken` gar nicht mehr persistieren. `SettingsStorage.save` schreibt `openwebui.jwtToken` immer als
`''`. Niemand liest das Feld, die einzige Quelle ist `openwebuiAPIKey`. Damit ist jede Rueckkehr ueber `save` und
ueber das Singleton ausgeschlossen. Alternativ in `abmelden` zusaetzlich die Singleton-Kopie leeren
(`getCurrentSettings().openwebui.jwtToken = ''`). Ein Test sollte den Ablauf "Abmelden, dann trackAiChanges
umschalten" abdecken.

**M2 - `wordSchreiben`: nach Zeitueberschreitung laufen alter und neuer Schreibauftrag ueberlappt; Doppel-Einfuegung
durch Wiederholen**
`src/utils/trackChanges.ts:98-111` (vor allem 107/110), `src/api/common.ts:26-30,37-42`,
`src/utils/wordTools/index.ts:89`

Nach 60 s gibt `Promise.race` dem Aufrufer den Fehler, und `letzterSchreibzugriff` ist sofort erledigt. Der naechste
Auftrag startet also, waehrend der alte `Word.run` noch laeuft. Damit ist die Serialisierung aufgehoben, die
"Security Review H1" (Modus-Ruecksetzen bei parallelen Schreibzugriffen) eingefuehrt hatte. Ein typischer Haenger
ist ein modaler Dialog in Word: Die Batches stauen sich und laufen nach dem Schliessen verschraenkt ab.

Fehlerszenario a (in `sec-probe` nachgestellt): Auftrag A setzt `TrackAll` und haengt. B startet nach dem Timeout,
liest `TrackAll` als "alten Modus" und setzt `TrackAll`. A wird fertig und stellt `Off` her. B schreibt jetzt
**ohne Nachverfolgung** und stellt danach `TrackAll` her. Ergebnis: Die KI-Aenderung ist nicht als Ueberarbeitung
markiert, und das Dokument bleibt dauerhaft auf `TrackAll` (Probe-Protokoll:
`A start | B start | A schreibt (Modus TrackAll) | B schreibt (Modus Off) | Ende Modus TrackAll`).

Fehlerszenario b: Nach der Zeitueberschreitung sieht der Nutzer "Das Einfuegen in das Dokument ist fehlgeschlagen."
(`insertFailed`) und klickt erneut auf Einfuegen. Im Agent-Modus bekommt das Modell `Error: Word write timed out
after 60 s` und ruft das Werkzeug typischerweise noch einmal auf. Wird A spaeter doch ausgefuehrt, steht der Text
doppelt im Dokument. Der Verzicht auf den Klartext-Fallback verhindert nur die automatische Doppelung, nicht diese.
Die Meldung sagt ausserdem etwas Falsches: Der Text kann noch kommen. Plan und ARCH-Doku nennen das "selten,
akzeptiert". Es ist aber genau der Fall, fuer den die Zeitgrenze gebaut wurde. Auch die Aussage in
`ARCHITECTURE_word-werkzeuge.md:122`, das Mitautoren-Fenster sei "hoechstens die Zeitgrenze von 60 s", stimmt nicht:
Der haengende Auftrag haelt `TrackAll`, bis er endet.

Einfachster Fix: Die Kette erst nach dem echten Ende des alten Auftrags freigeben, also `letzterSchreibzugriff` an
`auftrag` haengen statt an `lauf`. Solange ein Auftrag nach Zeitueberschreitung noch offen ist, neue
`wordSchreiben`-Aufrufe sofort mit einem eigenen Fehler ablehnen. Der Aufrufer bekommt weiter nach 60 s seinen Fehler,
blockiert ist nichts, und es gibt keine Ueberlappung. Meldung und Werkzeugtext auf "Ergebnis unklar, Dokument pruefen,
nicht wiederholen" aendern (eigener i18n-Schluessel statt `insertFailed`).

### Niedrig

**L1 - `clearJwtToken` uebersieht Randfaelle**
`src/settings/storage.ts:50-55`

(a) Gibt es nur den Altschluessel `word-gpt-plus-settings-v2` (noch nicht migriert, z. B. Abmelden durch 401 im Chat,
ohne dass in dieser Sitzung die Einstellungen geoeffnet wurden), kehrt die Funktion sofort zurueck. Das Token im
Altobjekt bleibt. (b) Scheitert das gespeicherte v2-Objekt am Schema, liefert `load` die Teilrettung mit dem rohen
`openwebui`. Scheitert `save` an demselben Feld, wird der Fehler verschluckt, und das Token bleibt ebenfalls.
Fix: zusammen mit M1. `jwtToken` beim Speichern immer leeren und in `abmelden` den Altschluessel
`word-gpt-plus-settings-v2` mit entfernen oder gleich mit bereinigen.

**L2 - Eigener Ursprung gilt fuer jeden Pfad als freigegeben**
`src/api/openwebuiAuth.ts:122`

`istFreigegeben` laesst jede Basis mit dem Ursprung der Taskpane durch, nicht nur die Proxy-Pfade aus der Map. Gibt
der Nutzer die Add-in-Domain selbst als OWUI-URL ein (frueher der Map-Eintrag `wordai.hekanet.de`), gehen Passwort und
Token an `<Ursprung>/api/v1/...`. Im Container ist das die statische `location /` und harmlos. Leitet ein Edge-vhost
der neuen Domain `/api/` direkt an OWUI (wie frueher bei wordai, Vorbefund), fehlen das Cookie- und
Header-Stripping, und OWUI setzt ein Cookie auf dem Taskpane-Ursprung. Das haengt vom Deploy ab.
Fix: Fuer den eigenen Ursprung nur `<Ursprung><proxyPfad>` aus `DOMAIN_PROXY_MAP` (und localhost) zulassen.

**L3 - Variante "Direkt" ab OWUI 0.14.2: Meldung und Doku passen nicht**
`src/api/openwebuiAuth.ts:213`, `docs/ARCHITECTURE_anmeldung.md:120-122`

Im OWUI-Code v0.14.2 und v0.14.3 (`asgi_middleware.py:120-125`) lehnt die CSRF-Pruefung einen Browser-POST an
`/api/v1/auths/signin` von fremdem Ursprung mit 403 "Invalid request origin." ab, noch bevor `keinToken` entstehen
kann. Das Add-in zeigt dann "Anmeldung fehlgeschlagen" (bzw. `csp`, wenn die 403-Antwort keine CORS-Header hat) statt
des Hinweises auf den API-Key. Die Doku verspricht `keinToken`. Das ist kein Sicherheitsfehler, der Nutzer findet so
aber den Ausweg nicht.
Fix: 403 bei signin in der Direkt-Variante (`!istProxyURL`) auf `keinToken` bzw. einen eigenen Hinweis abbilden und
die Doku-Zeilen 120-122 korrigieren.

**L4 - Fehlermeldung bei jedem Tastendruck in der URL (manuelles Token)**
`src/pages/SettingsPage.vue:557-597`, `src/api/openwebuiAuth.ts:178,182`

Hat ein Nutzer ein manuelles Token (ohne Anmelde-Basis, also kein stilles Abmelden) und tippt die OWUI-URL neu ein,
plant jeder Tastendruck einen Modell-Abruf (`setTimeout` ohne Entprellen). `pruefeOwuiZiel` zeigt fuer jeden
Zwischenstand einen Toast ("URL nicht erlaubt" bzw. "nicht freigegeben"). Frueher landete das nur in
`modelsFetchError`. Das Token geht dabei nicht hinaus. Es ist nur eine Meldungsflut und keine Doppelmeldung im engeren
Sinn.
Fix: Den Abruf entprellen (Timer vor dem Neusetzen loeschen) oder in `refreshOpenWebUIModels` vor
`fetchOpenWebUIModels` `pruefeOwuiURL` still pruefen.

**L5 - `readComments` laedt mehr als noetig**
`src/utils/wordTools/comment-tools.ts:58-63`

`k.replies.load('items')` holt alle Antworten mit allen Eigenschaften (Text, Autor ...), nur um sie zu zaehlen.
`getRange().load('text')` holt den vollen verankerten Text, auch wenn ein Kommentar das ganze Dokument umfasst, und
kuerzt erst danach auf 200 Zeichen. Bei bis zu 50 Kommentaren kann das in grossen Dokumenten viel Speicher und Zeit
kosten. Ob Word `$top` serverseitig beachtet, ist nur gegen Stubs getestet (Rauchtest steht aus). Die Ausgabe bleibt
wegen `slice` korrekt.
Fix: `k.replies.load('items/id')` und den Ankertext nur bei Bedarf laden; den Rauchtest fuer `$top` in die
Release-Checkliste aufnehmen.

**L6 - OWUI-Inhalte laufen auf dem Taskpane-Ursprung ohne eigene CSP (Haertung)**
`nginx.conf.template:48-51, 90-93, 132-135`

Die OWUI-locations liefern beliebige OWUI-Antworten auf demselben Ursprung aus, auf dem das Token in `localStorage`
liegt (z. B. die OWUI-SPA unter `/bhk-api/`, `/static/`, kuenftige Endpunkte mit HTML/SVG). `nosniff` ist jetzt
gesetzt, eine CSP fehlt dort aber, auch als Report-Only. Einen konkret ausnutzbaren Pfad ohne Anmeldung habe ich in
v0.14.0/0.14.3 nicht gefunden (`/cache` ist nicht gemountet, Artefakt-Seiten setzen selbst `sandbox`).
Fix: In den drei OWUI-locations zusaetzlich
`add_header Content-Security-Policy "sandbox; default-src 'none'; frame-ancestors 'none'" always;` setzen. Das stoert
JSON und SSE fuer `fetch` nicht, aktive Inhalte von OWUI laufen dann nicht mehr mit dem Taskpane-Ursprung.

## Umsetzung (Lauf B)

- M1: behoben in `bb91ddf` (`SettingsStorage.save` speichert `jwtToken` immer leer), Regressionstests in
  `src/settings/storage.test.ts` und `src/api/openwebuiAuth.test.ts`.
- M2: behoben in `2b860d1` (Kette erst nach echtem Ende frei, `WordSchreibenBlockiert`, Meldungen `insertUnclear` /
  `wordWriteBusy`), Regressionstests in `src/utils/trackChanges.test.ts` und `src/api/common.test.ts`.
- L1-L6: nicht umgesetzt, in den ARCH-Dokumenten notiert (Auftrag: niedrig nur notieren). Kein zweiter Review-Durchgang.
