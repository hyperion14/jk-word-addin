# ARCHITECTURE: Sicherheit des Word-Add-ins

IST-Stand nach Paket word-haertung Teil 1 (Branch `word-haertung-1`, 19.12.2026). Herleitung und Commits:
`docs/word-haertung/plan.md`, Security-Review `docs/word-haertung/security-review.md` (SR-1 bis SR-10, alle niedrig).
Fortgeschrieben mit Paket word-rest (Branch `word-rest`, 19.12.2026): Security-Review `docs/word-rest/security-review.md`
(0 hoch, M1/M2 behoben, L1-L6 niedrig offen, siehe unten und `ARCHITECTURE_anmeldung.md`).

## Bedrohungsbild

Das Add-in (Vue 3, Office.js, LangChain-Agent) laeuft als Taskpane im Office-iframe und wird als nginx-Container
ausgeliefert (`Dockerfile`, `nginx.conf.template`, Ursprung `https://wordai.hekanet.de`). Es liest Dokumentinhalt und schickt
ihn an den gewaehlten Modellanbieter. Das ist der einzige gewollte Datenweg nach aussen.

Das Hauptrisiko ist Prompt-Injection: Text im Dokument bringt den Agenten dazu, Werkzeuge aufzurufen. Deshalb darf kein
Agent-Werkzeug einen Netzwerkweg haben. Die zweite Grenze ist die CSP, die direkte Verbindungen des Browsers begrenzt.

## Agent-Werkzeuge

- Die Web-Werkzeuge `fetchWebContent` (Seitenabruf) und `searchWeb` (Websuche ueber den fremden Dienst
  `ddgs.horosama.com`) sind entfernt: aus `src/utils/generalTools.ts`, `src/types/tools.ts`, der Oberflaeche, i18n und
  dem Agent-Prompt ("You have no web access."). `src/build.test.ts` baut `dist/` und prueft, dass der Suchdienst darin
  nicht vorkommt. Die Namen stehen nur zusammengesetzt in `src/test/legacy.ts`.
- Es bleiben die allgemeinen Werkzeuge `getCurrentDate` und `calculateMath` sowie 23 Word-Werkzeuge (lesend und
  schreibend, seit word-teil2 mit `readComments` und `addComment`). Keines davon spricht das Netz an.
- Freigaben (`src/utils/toolPermissions.ts`): `toolGate` prueft zweimal. Beim Anbieten registriert es nur freigegebene
  Werkzeuge, bei jeder Ausfuehrung liest `assertAllowed` die Freigabe neu. Fail-closed: Kaputtes JSON, Nicht-Arrays und
  Listen mit nur unbekannten Namen geben nichts frei. Nur ein fehlender Eintrag nimmt die Defaults. Gespeicherte Altnamen
  werden beim Lesen herausgefiltert (`readToolPreference`, `src/settings/storage.ts` fuer `tools.generalTools`). Im
  localStorage bleiben sie aber stehen, bis der Nutzer neu speichert (SR-9).
- Restrisiko: Schreibende Word-Werkzeuge laufen ohne Rueckfrage. Eine Injection kann also das Dokument veraendern,
  aber nichts nach aussen schicken. Seit word-teil2 schreibt die KI nur als Ueberarbeitung, Kommentare tragen den
  Praefix `[KI] ` (`docs/ARCHITECTURE_word-werkzeuge.md`). `calculateMath` (`mathjs.evaluate`) kann die Taskpane lahmlegen. Exportierte
  Werkzeugdefinitionen enthalten noch die Ausfuehrungsfunktion. Heute nutzt nur die Anzeige diese Exporte, und neue
  Aufrufer muessen ueber `getActiveTools` gehen (SR-8).

## Logging

- Eigener Code loggt nur ueber `logDiagnostic` (`src/utils/diagnostics.ts`, wortgleich mit Upstream `05c83e5`). Die
  Funktion arbeitet mit einer Allowlist: durch kommen feste Ereignisnamen, Zahlenfelder, Korrelations-IDs, bekannte
  Fehlerklassen und -codes. Meldungstexte, Stacks, Request-Bodies, URLs und Header fallen weg. Keys, Prompts und
  Dokumenttext erscheinen also nicht in der Konsole. `app.config.errorHandler` in `src/main.ts` ersetzt Vues
  Standardausgabe.
- Durchsetzung: ESLint `no-console: 'error'` (auch fuer `.vue`), Ausnahme nur `diagnostics.ts`. Das greift nur bei
  `npm run lint`, nicht in `npm test` und nicht im Docker-Build. Lint gehoert deshalb zu jedem Paketlauf (SR-4).
- `src/utils/activityLog.ts` haelt Werkzeugaufrufe nur im Speicher, ohne Konsole und ohne Persistenz.
- Restrisiko, akzeptiert (SR-5, SR-6): Mitgelieferte Bibliotheken (OpenAI-SSE-Parser, `@langchain/openai`, langgraph,
  Google-SDK) schreiben auf seltenen Fehlerpfaden Stream-Chunks oder Werkzeugargumente mit `console.*` in die Konsole.
  Ein fehlgeschlagenes Einfuegen in `src/api/common.ts` faengt `insertResult` seit word-teil2 ab und meldet es ueber
  `logDiagnostic`, ohne Inhalt. Die Ausgabe bleibt lokal im Browser. Konsolen-Ausgaben gehoeren deshalb nicht ungeprueft in Tickets.

## HTTP-Header und CSP (`nginx.conf.template`, location `/`)

```
Content-Security-Policy-Report-Only: default-src 'self'; script-src 'self' https://appsforoffice.microsoft.com;
  connect-src 'self' https://api.mistral.ai; img-src 'self' data:; style-src 'self' 'unsafe-inline';
  object-src 'none'; base-uri 'self'
X-Content-Type-Options: nosniff
Referrer-Policy: no-referrer
```

Alle drei Header werden mit `always` gesetzt, also auch fuer Fehlerseiten. `src/nginx.test.ts` prueft die exakte
Zeichenkette.

Seit word-login ist die Konfiguration ein Template: Das nginx-Image setzt beim Start per envsubst nur
`CSP_CONNECT_SRC_EXTRA` ein (`NGINX_ENVSUBST_FILTER=^CSP_`). Standard leer = die CSP oben, unveraendert. Gesetzt wird
sie nur fuer Variante 2 "Direkt" (fremde OWUI-Instanz); `docker/15-csp-connect-src.envsh` laesst nur einzelne
`https://host[:port]` zu und bricht den Start sonst ab (kein `*`, kein `https:`, kein Pfad, kein `;`). Ablauf,
CORS und Risiko: `docs/ARCHITECTURE_anmeldung.md`.
Solange die CSP Report-Only ist, sperrt sie fremde Instanzen nicht (Review M3). Seit word-login-fix schreibt das
envsh-Skript dieselben Eintraege zusaetzlich nach `/owui-direkt.json`; das Frontend ruft Direkt-Ziele nur aus dieser
Positivliste auf (leer/fehlend = nur Proxy), unabhaengig von der CSP. Die
Proxy-Locations (`/heka-api/`, `/jachat-api/`, `/bhk-api/`, `/openwebui-api/`) reichen keine OWUI-Cookies durch (Review M2).

**Die CSP laeuft vorerst nur als `Content-Security-Policy-Report-Only`** (word-haertung-1-fix, M3): Sie ist in keinem
echten Office-Host getestet. Der Browser blockt nichts, meldet Verstoesse aber in der Konsole ("[Report Only] Refused
to ..."; es gibt keinen `report-uri`). `nosniff` und `no-referrer` sind scharf. **Nach erfolgreichem Rauchtest in Word
Desktop und Word im Web (SR-3 unten) auf die erzwingende `Content-Security-Policy` mit gleichem Inhalt umstellen** und
`src/nginx.test.ts` mit anpassen. Bis dahin schuetzt die CSP nicht; die Aussagen unten zu `connect-src` gelten erst
danach.

- Ein `frame-ancestors` bzw. `X-Frame-Options` fehlt bewusst, weil die Taskpane im Office-iframe laeuft.
- `connect-src` enthaelt nur die Hosts, die der Browser-Code direkt anspricht: OWUI same-origin ueber `/heka-api/`, `/bhk-api/` und
  `/jachat-api/` (`DOMAIN_PROXY_MAP` in `src/composables/useOpenWebUIInstance.ts`; `chat.hekanet.de` und das seit
  28.09.2026 stillgelegte `chat.bhk-x.de` gehen ueber `/bhk-api/`), dazu Mistral (fest verdrahtet). Seit word-teil2
  sind die Standard-Endpunkte von OpenAI, Groq und Gemini nicht mehr freigegeben (Betrieb nur ueber OWUI und Mistral).
- **Gesperrt sind** OpenAI, Groq, Gemini, Azure (`*.openai.azure.com`), Ollama (Standard `http://localhost:11434`), eine eigene
  OpenAI-Basis-URL und OWUI-Domains, die nicht in `DOMAIN_PROXY_MAP` stehen und deshalb direkt angesprochen wuerden.
  Die Oberflaeche bietet diese Anbieter weiter an, sie enden aber mit "Failed to fetch". Das ist Absicht (SR-1).
  **Regel:** Einen neuen Host nur einzeln und mit Review in `connect-src` aufnehmen, nie `*`, `https:` oder
  Platzhalter-Domains. Eine pauschal gelockerte `connect-src` oeffnet genau den Abflussweg wieder, den die entfernten
  Web-Werkzeuge geschlossen haben. Ein weiterer OWUI-Host bekommt besser eine Proxy-Location und einen Eintrag in
  `DOMAIN_PROXY_MAP`.
  `CSP_CONNECT_SRC_EXTRA` folgt derselben Regel: nur vertrauenswuerdige, selbst kontrollierte Hosts.
- Wenn das Haus nur OWUI und Mistral nutzt, koennen OpenAI, Groq und Gemini aus `connect-src` gestrichen werden.
- **Offen vor dem Prod-Deploy (SR-3):** In einem Office-Host ist die CSP noch nicht nachgewiesen. Office.js laedt
  `microsoftajax.js`, das `eval` enthaelt, und Word Web legt ein verstecktes iframe an (`frame-src` faellt auf `'self'`
  zurueck). Vor dem Deploy deshalb einen Rauchtest in Word Web und Desktop machen: Taskpane laden, Chat, Agent mit einem
  Lese- und einem Schreibwerkzeug, Einfuegen. Dabei die Konsole auf "[Report Only] Refused to ..." pruefen (die
  Report-Only-Phase laeuft, siehe oben). Ist die Konsole sauber, auf erzwingend umstellen. Faellt der Test rot aus, die CSP gezielt um die eine Quelle
  ergaenzen, nicht pauschal mit `'unsafe-eval'` oder `*`.
- Die Proxy-Locations (`/heka-api/`, `/bhk-api/`, `/jachat-api/`, `/openwebui-api/`) setzen seit word-rest selbst `nosniff` und
  `no-referrer` (`add_header ... always`). Noetig, weil `add_header` in einer location die geerbten Header ersetzt. Die
  gleichnamigen Upstream-Header werden per `proxy_hide_header` ausgeblendet (keine Doppel-Header). Eine CSP gibt es dort
  weiterhin nicht (SR-2 bzw. word-rest L6, offen: `add_header Content-Security-Policy "sandbox; default-src 'none';
  frame-ancestors 'none'" always;` je Proxy-Location; OWUI-Inhalte laufen sonst auf dem Taskpane-Ursprung, auf dem das
  Token liegt). Der `/jachat-api/`-Proxy selbst ist eine
  offene Frage an den Owner.
- Die Proxy-Locations leeren Richtung OWUI `Origin`, `Referer`, `Sec-Fetch-Site`, `Sec-Fetch-Mode`, `Sec-Fetch-Dest` und
  `Sec-Fetch-User`. OWUI >= 0.14.2 gibt Browser-Anfragen kein Token im signin-Body; der Proxy tritt als API-Client auf
  (`docs/ARCHITECTURE_anmeldung.md`). Das ist sicher, weil das Add-in nur Bearer nutzt und Cookies gestrippt sind
  (`Cookie ""`, `Set-Cookie` ausgeblendet): ohne Cookie-Sitzung entfaellt CSRF. Security-Review word-rest hat das gegen eine Stub-Upstream
  geprobt (alle sechs Header und `Cookie` kommen leer an, `Authorization` geht durch, bei 200/307/500/502 kein
  `Set-Cookie`) und am OWUI-Code v0.14.0/0.14.2/0.14.3 geprueft (Herkunftspruefung nur bei Cookie bzw. Browser-Anfragen).
- `Dockerfile`: `RUN rm -f /etc/nginx/conf.d/default.conf` in der nginx-Stufe. Rendert der Start das Template nicht
  (z. B. schreibgeschuetztes Dateisystem, anderer Startbefehl), startet nginx ohne Server-Block statt mit der
  Stock-Konfiguration ohne CSP und Proxy (fail-closed). `src/nginx.test.ts` prueft das Dockerfile. Container-Probe
  (word-rest, nginx-Stufe des Dockerfiles): `conf.d` im Image leer; normaler Start rendert das Template mit CSP; Start
  ohne Entrypoint lauscht auf keinem Port; schreibgeschuetztes Dateisystem bricht im envsh mit Exit 1 ab.

## Schluessel-Speicherung

API-Keys (`apiKey`, `azureAPIKey`, `geminiAPIKey`, `groqAPIKey`, `mistralAPIKey`, `openwebuiAPIKey`, Schluessel in
`src/utils/enum.ts`) und das OWUI-JWT liegen im `localStorage` des Add-in-Ursprungs. Das ist ein Owner-Entscheid: Der
Owner nutzt einen eigenen Key mit geringen Rechten. Deshalb haengt viel an der CSP und daran, dass auf dem Ursprung
kein fremdes Skript laeuft: kein `v-html`, kein `insertHtml`/`insertOoxml`, Chat-Ausgabe nur als Text.
Seit word-login kommt das OWUI-JWT normalerweise aus der Anmeldung mit E-Mail und Passwort (gleiches Feld
`openwebuiAPIKey`); das Passwort wird nicht gespeichert (`docs/ARCHITECTURE_anmeldung.md`).

## Build und Abhaengigkeiten

- Es gibt ein Lockfile: `package-lock.json`. `yarn.lock` ist entfernt, das `Dockerfile` baut mit `npm ci`. Alle
  Lockfile-Eintraege kommen von `registry.npmjs.org` und haben `integrity`. `src/lockfile.test.ts` prueft, dass nur
  `package-lock.json` existiert und das `Dockerfile` per `npm ci` daraus baut.
- `npm audit --omit=dev` findet nichts. 13 Restfunde liegen in Dev-Werkzeugen (commitizen, cz-customizable, dpdm,
  stylus, node-bump-version). Beheben liessen sie sich nur mit `--force`.
- `.dockerignore` schliesst `node_modules`, `dist` und `.git` aus. `.env*` und `.claude/` landen im Build-Kontext, aber
  nicht im Endimage. Dorthin kommen nur `dist`, `nginx.conf.template` und `docker/15-csp-connect-src.envsh` (SR-10).
- Im Repo liegen noch Upstream-Reste, die nicht zum eigenen Betrieb gehoeren: `release/instant-use/manifest.xml` laedt
  das Add-in von `word.msq.pub` und nennt `horosama.com` als AppDomain. Nicht installieren. Die Handbuecher
  `BENUTZERHANDBUCH.md` und `MANUAL.md` beschreiben noch Websuche und Seitenabruf (SR-7).

## Pruefung

`npm run lint`, `npm test` (vitest) und `npm run build`. Die Sicherheits-Tests sind `src/build.test.ts`,
`src/nginx.test.ts`, `src/lockfile.test.ts`, `src/utils/diagnostics.test.ts`, `src/utils/activeTools.test.ts`,
`src/utils/generalTools.test.ts` und `src/settings/storage.test.ts`.
