# Security-Review word-haertung Teil 1

| Feld | Wert |
|---|---|
| Gegenstand | Word-Add-in (Vue 3, TypeScript, Office.js, LangChain-Agent), nginx-Container (`Dockerfile`, `nginx.conf`), Ursprung `https://wordai.hekanet.de`, OWUI same-origin ueber `/bhk-api/` |
| Diff-Range | `dev_2.0.1..word-haertung-1` = `787603ab37b645f859ffd2e1c49ab122f386c5f3..d89feb256fa594d47b7b9364aa0e875aee899b47` (13 Commits, `9f94d07` bis `d89feb2`) |
| Datum | 19.12.2026 |
| Pruefer | Claude Opus (unabhaengige Review, keine Code-Aenderung) |
| Ergebnis | 0 hoch, 0 mittel, 10 niedrig. Das Sicherheitsziel des Pakets (kein Exfiltrationsweg ueber Agent-Werkzeuge) ist erreicht. |

## Methode

- `git log` / `git diff dev_2.0.1..word-haertung-1` vollstaendig gelesen (ohne Lockfile-Zeilen, die separat ausgewertet wurden).
- `git show 05c83e5 07aaea9 b3abe94 be9ee23 b3e131d` gegen die uebernommenen Fassungen verglichen;
  `git diff 05c83e5:src/utils/diagnostics.ts word-haertung-1:src/utils/diagnostics.ts` (leer, wortgleich).
- `timeout 600 npm run build` (gruen), danach `dist/` gegrept: `horosama|fetchWebContent|searchWeb|ddgs` (kein Treffer),
  alle `https?://`-Hosts, `eval(`, `new Function`, `Function(`, `new Worker`, `WebAssembly`, `console.*`, Inline-Skripte.
- `timeout 600 npx vitest run`: 10 Dateien, 24 Tests gruen. `npx eslint src`: Exit 0;
  `npx eslint --print-config src/pages/HomePage.vue`: `no-console` = 2 (error), gilt also auch fuer `.vue`.
- `package-lock.json` per `python3 -I` ausgewertet (Registry-Hosts, `integrity`, neue/entfernte Pakete, Abnehmer neuer Pakete).
- `npm audit --json` und `npm audit --omit=dev`.
- Office.js-Ladequellen statisch geprueft: `office.js`, `word-web-16.00.js`, `word-win32-16.01.js`, `word-mac-16.00.js`,
  `microsoftajax.js` von `appsforoffice.microsoft.com` in ein Wegwerf-Verzeichnis geladen und auf `eval`, `Function`,
  Netzwerk- und iframe-Aufrufe gegrept (danach geloescht). Kein Test in einem echten Office-Host.
- Kontrolle der Senken in `src/`: `fetch(`, `XMLHttpRequest`, `WebSocket`, `sendBeacon`, `window.open`, `v-html`,
  `innerHTML`, `insertHtml`, `insertOoxml`, Hyperlinks, `localStorage.getItem(`.

## 1. Exfiltrationswege

Ergebnis: geschlossen, soweit sie ueber den Agenten laufen.

- Web-Werkzeuge vollstaendig entfernt: `src/utils/generalTools.ts:9` (`GeneralToolName = 'getCurrentDate' | 'calculateMath'`),
  `src/types/tools.ts:1`, i18n-Schluessel `wordTool_fetchWebContent*`/`wordTool_searchWeb*` in `en.json`/`zh-cn.json`
  entfernt, Agent-Prompt sagt jetzt "You have no web access." (`src/pages/HomePage.vue`, `agentPrompt`).
  `grep -rniE "horosama|fetchWebContent|searchWeb|ddgs|duckduckgo" src public index.html` liefert keinen Treffer
  (`src/test/legacy.ts` setzt die Namen bewusst zusammen).
- `dist/` nach `npm run build`: kein Treffer fuer `horosama`, `fetchWebContent`, `searchWeb`, `ddgs`. Externe Hosts im
  Bundle sind nur Bibliotheks- und Anbieter-Konstanten (`api.openai.com` samt Regionalvarianten, `api.mistral.ai`,
  `api.groq.com`, `generativelanguage.googleapis.com`, LangSmith-Hosts, `tiktoken.pages.dev`, `mermaid.ink`,
  Doku-Links). LangSmith-Tracing ist im Browser nicht aktiv (keine `process.env`), `tiktoken.pages.dev` und `mermaid.ink`
  werden nur bei Token-Zaehlung bzw. Graph-Rendering geladen und sind durch `connect-src` ohnehin gesperrt.
- Gespeicherte Einstellungen: alle Ladepfade von `oi-mistral-settings-v2` filtern `tools.generalTools`:
  `SettingsStorage.load` -> `autoCorrectSettings` (`src/settings/storage.ts:145`), `attemptPartialRecovery`
  (`storage.ts:173`), der Altschluessel `word-gpt-plus-settings-v2` laeuft ueber denselben Pfad (`storage.ts:15-29`),
  `migrateFromLegacy` und Defaults setzen `generalTools: []` (`src/settings/schema.ts:90,159`). Import/Export von
  Einstellungen gibt es nicht. Wichtiger: `tools.generalTools` steuert die Ausfuehrung gar nicht (nur die ungenutzte
  `AgentActivityPanel.vue`). Wirksam ist der Schluessel `enabledGeneralTools`, gelesen ueber `readToolPreference`
  (`src/utils/toolPermissions.ts:27-37`), der nur bekannte Namen durchlaesst. Altwerte bleiben dort aber gespeichert (SR-9).
- Weitere Senken: kein `fetch` mit modell- oder dokumentgesteuerter URL. Die verbleibenden `fetch`-Aufrufe gehen an feste
  bzw. vom Nutzer konfigurierte Anbieter-URLs (`src/api/mistralChat.ts:52,102`, `src/api/union.ts:201`,
  `src/api/openwebui.ts:35`, `src/api/openwebui-rag.ts:57,89,124`). Das Chat-Rendering nutzt nur Text-Interpolation
  (`HomePage.vue:59-63`, kein `v-html`, keine Bilder oder Links). Die Word-Einfuegung nutzt `insertText`/`insertParagraph`
  (`src/utils/wordFormatter.ts`, `src/api/common.ts`), kein `insertHtml`/`insertOoxml`, also keine extern nachgeladenen
  Bilder und keine Feldfunktionen. Ein Werkzeug `insertImage` steht nur im Typ (`src/utils/wordTools/types.ts:19`),
  eine Implementierung gibt es nicht.
- Bleibender, gewollter Datenweg: Dokumentinhalt geht an den gewaehlten Modellanbieter.
- Restbezuege ausserhalb von `src/`: Handbuecher und das Upstream-Manifest `release/instant-use/manifest.xml` (SR-7).

## 2. Prompt-Injection aus Dokumentinhalt

Ergebnis: Freigaben werden beim Anbieten und bei der Ausfuehrung durchgesetzt, eine Umgehung habe ich nicht gefunden.

- Ein boesartiges Dokument erreicht den Agenten ueber `getDocumentContent`, `getSelectedText` und `findText` sowie ueber
  die Auswahl, die in den Prompt eingefuegt wird. Ausloesbar sind dann alle freigegebenen Werkzeuge: 21 Word-Werkzeuge
  (lesend und schreibend, z. B. `searchAndReplace`, `deleteText`, `insertText`) sowie `getCurrentDate` und `calculateMath`.
  Keines davon hat einen Netzwerkweg.
- Anbieten: `getActiveTools()` (`src/utils/activeTools.ts:4-7`) wird je Agent-Lauf aufgerufen (`HomePage.vue:634`).
  `toolGate(...).offered` filtert die Fabriken (`generalTools.ts:108-110`, `wordTools/index.ts:41-43`).
- Ausfuehrung: `gate.assertAllowed` liest die Freigabe neu (`toolPermissions.ts:44-58`), aufgerufen in
  `generalTools.ts:118` und `wordTools/index.ts:80`. Die Ausnahme wird vom `ToolNode` (langchain
  `defaultHandleToolErrors`) in eine `ToolMessage` mit `status: 'error'` umgewandelt, die UI zeigt "failed".
- Umgehungen geprueft: Werkzeugnamen ausserhalb der Freigabe oder Altnamen beantwortet der `ToolNode` mit "not found",
  weil er nur registrierte Werkzeuge kennt (exakter, gross/klein-sensitiver Vergleich `t.name === call.name`). Abgeschaltete
  Werkzeuge werden gar nicht erst registriert. Kaputtes JSON, `null`, Nicht-Arrays oder nur unbekannte Namen geben nichts
  frei (fail-closed, `toolPermissions.ts:4-12`, Test `activeTools.test.ts`). Frueher bedeutete eine leere Liste
  "alle Werkzeuge" (`dev_2.0.1`, `createGeneralTools`); das ist behoben. Schluessel und `def.name` aller 21 Word-Werkzeuge
  stimmen ueberein.
- Abweichung von Upstream `07aaea9`: Die Middleware `createToolAuthorization` (Filter je Modellaufruf und `wrapToolCall`)
  fehlt. Ein Sicherheitsverlust folgt daraus nicht: Der Fork hat keinen Checkpointer (keine wiederhergestellten
  Tool-Calls), unbekannte Namen faengt der `ToolNode` ab, und widerrufene Werkzeuge sind bei der Ausfuehrung gesperrt.
  Sie bleiben nur bis zum Ende des laufenden Laufs im Werkzeugkatalog des Modells sichtbar. Ebenfalls nicht uebernommen
  wurde der Upstream-Grundsatz "Settings and lookup helpers expose metadata, never unguarded executors" (SR-8).
- Restrisiko, kein Fund dieses Diffs (vorbestehend): Schreibende Word-Werkzeuge laufen ohne Rueckfrage. Eine Injection kann
  das Dokument also veraendern oder loeschen (Integritaet, kein Abfluss). `calculateMath` nutzt `mathjs.evaluate` ohne
  Funktionssperren, das ermoeglicht DoS der Taskpane (z. B. `ones(10000,10000)`).

## 3. Logging

Ergebnis: Der eigene Code ist sauber. Die Regression-Sperre greift nur ueber den Lint-Lauf (SR-4). Es gibt zwei kleine Restwege (SR-5, SR-6).

- `grep -rn "console\." src --include=*.ts --include=*.vue --include=*.js` ohne Tests ergibt keinen Treffer. Alle
  frueheren Aufrufe laufen ueber `logDiagnostic`. `diagnostics.ts` ist wortgleich mit Upstream `05c83e5`.
- Redaktion (`src/utils/diagnostics.ts`): echte Allowlist. Durchgelassen werden nur nicht-negative Zahlen aus `numericFields`,
  IDs aus `idFields`, die `^[\w.-]{1,128}$` erfuellen, `name` aus einer festen Liste von Fehlerklassen, `code` als Zahl oder
  aus fester Liste sowie vier Korrelations-Header. `message`, `stack`, `body`, `request`, `config`, URLs und Header-Maps
  fallen weg. Getter, `toJSON` und `toString` werden nicht aufgerufen (`readField` ueber Property-Descriptor), Zyklen und
  Tiefe sind begrenzt. Ereignisnamen sind statisch; einzige Ausnahme ist `[LLM] ${llmError.type}` (`errorHandler.ts:104`),
  ein fester Enum-Wert. Theoretisch koennte ein Schluessel durchrutschen, der zufaellig in einem ID-Feld steht und
  `[\w.-]{1,128}` erfuellt. Einen solchen Aufrufer gibt es nicht.
- `activityLog` (`src/utils/activityLog.ts`) haelt Argumente und Ergebnisse nur im Speicher, ohne Persistenz und ohne
  Konsole. Der einzige Schreiber `toolSafety.ts` wird nirgends genutzt.
- `app.config.errorHandler` (`src/main.ts:14`) ersetzt Vues Standardausgabe. Uebernommen aus `05c83e5`.
- ESLint: `no-console: 'error'` (`eslint.config.js:78`), Ausnahme nur `src/utils/diagnostics.ts` (`:145-146`). Die Regel
  gilt fuer `.vue` (per `--print-config` geprueft). Aliase wie `const c = console` erkennt die Regel nicht; im Code gibt
  es keine.
- Abweichung von `05c83e5`: Die `.catch(logDiagnostic)` an den drei `Word.run` in `insertResult` fehlen (SR-5).
- Drittbibliotheken im Bundle loggen auf Fehlerpfaden Inhalte (SR-6).

## 4. CSP und Header

Ergebnis: Die Direktiven entsprechen der Vorgabe genau. Sie gelten nur in `location /` (SR-2). In einem Office-Host ist
die CSP nicht nachgewiesen (SR-3). Dass eigene Basis-URLs gesperrt sind, ist richtig, aber nicht ausreichend
dokumentiert (SR-1).

- `nginx.conf:16-18`: `default-src 'self'; script-src 'self' https://appsforoffice.microsoft.com; connect-src 'self'
  https://api.mistral.ai https://api.openai.com https://api.groq.com https://generativelanguage.googleapis.com;
  img-src 'self' data:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'self'`, dazu `nosniff` und
  `no-referrer`, alle mit `always` (also auch bei 4xx/5xx). Kein `frame-ancestors`/`X-Frame-Options`, wie gewollt.
- connect-src gegen den Code: `'self'` deckt OWUI ueber `/bhk-api/` und `/jachat-api/` ab (`useOpenWebUIInstance.ts:15-21,44-45`).
  Mistral ist fest verdrahtet (`mistralChat.ts:52,102`), OpenAI-Standard steht in `union.ts:30`, Groq und Gemini nutzen die
  festen SDK-Hosts. Damit ist nichts zu weit im Sinne der Vorgabe. Wenn das Haus nur OWUI und Mistral nutzt, liessen sich
  OpenAI, Groq und Gemini zusaetzlich streichen (optional, kein Fund).
- Vererbung: `add_header` steht nur in `location /`, auf `server`-Ebene gibt es keines. Die Proxy-Locations `/jachat-api/`,
  `/bhk-api/` und `/openwebui-api/` liefern ihre Antworten daher ohne CSP und ohne `nosniff` auf dem Add-in-Ursprung aus
  (SR-2). `try_files ... /index.html` ist ein interner Redirect innerhalb von `location /`, die Header gelten also auch
  fuer SPA-Fallback und `PrivacyPage.html`.
- Funktion laut statischer Pruefung von `dist/`: `index.html` hat kein Inline-Skript, nur `office.js` von
  `appsforoffice.microsoft.com` und Module von `'self'`. `PrivacyPage.html` hat ein Inline-`<style>`, gedeckt durch
  `'unsafe-inline'`. Im Bundle stehen kein `eval`, kein `new Function`, keine Worker und kein WASM. Das einzige
  `Function("return this")` ist der lodash-Fallback und wird im Browser nicht erreicht. Es gibt keine externen Fonts;
  CSS-`url()` nutzt nur `data:` und lokale Fragmente. Office.js laedt seine Host-Skripte
  (`word-*-16.0x.js`, `office_strings.js`, `telemetry/oteljs_agave.js`, `microsoftajax.js`) vom erlaubten Host.
  `word-*.js` enthalten kein `eval`. `microsoftajax.js` enthaelt `eval` (`Type.parse`, `Array.parse`), und
  `word-web-16.00.js` legt fuer den HostTrustDialog ein verstecktes iframe an. Ob diese Pfade im Taskpane laufen, zeigt
  nur ein Test im Host (SR-3).
- Bewertung der gesperrten eigenen Basis-URLs: Die Sperre ist richtig. `connect-src` ist die einzige Browser-Grenze gegen
  Abfluss nach einer Skript-Injection, und eine Platzhalter-Freigabe wuerde sie entwerten. Betroffen sind der
  OpenAI-Anbieter mit eigener `openaiBaseURL`, Azure (`*.openai.azure.com`), Ollama (Standard `http://localhost:11434`,
  `union.ts:40`) und unbekannte OWUI-Domains. Letztere laufen direkt statt ueber den Proxy
  (`useOpenWebUIInstance.ts:46-48`). Dokumentiert ist das nur in `docs/word-haertung/plan.md` und im Kommentar
  `nginx.conf:13-15`. Dieser verweist auf `docs/ARCHITECTURE_sicherheit.md`, die es noch nicht gibt. Nutzerdoku und
  Oberflaeche bieten diese Anbieter weiter an (SR-1).

## 5. Abhaengigkeiten und Lockfiles

Ergebnis: unauffaellig.

- `package.json`: LangChain-Familie innerhalb der Major-Version angehoben (`@langchain/core` ^1.1.8 auf ^1.5.6,
  `langchain` ^1.2.3 auf ^1.6.13, `langgraph` ^1.0.7 auf ^1.8.1, `openai` ^1.2.0 auf ^1.9.0 u. a.), neu ist `vitest`
  ^5.1.2 (dev). Aufgeloest: `langchain` 1.6.13, `@langchain/core` 1.5.6, `vite` 7.3.8, `vitest` 5.1.2, `mathjs` 15.3.0.
- `package-lock.json` (lockfileVersion 3): 792 Pakete, alle `resolved` auf `registry.npmjs.org`, alle mit `integrity`
  (sha512, kein sha1-only), kein Eintrag ohne `resolved`, im Diff kein neues `hasInstallScript`. 31 Pakete sind neu, vor
  allem die vitest-Kette und Rollup-Plattformbinaries. Neue Laufzeitpakete sind `@langchain/protocol` 0.0.21 (von
  langgraph), `is-network-error` 1.3.2 (von p-retry), `@intlify/devtools-types` 11.5.2 (von vue-i18n) und
  `@standard-schema/spec`. Die Abnehmer sind plausibel. 28 Pakete fallen weg, darunter `node-fetch`, `form-data`,
  `agentkeepalive` und `formdata-node` aus der alten OpenAI-SDK-Kette.
- `yarn.lock` ist entfernt, das `Dockerfile` baut mit `COPY package.json package-lock.json ./` und `RUN npm ci` (`Dockerfile:6-8`).
  Die Endstufe kopiert nur `dist` und `nginx.conf`, ein Build-Kontext gelangt nicht ins Image.
- `npm audit`: 13 Funde (1 hoch `tmp`, 10 mittel, 2 niedrig), alle in Dev-Werkzeugen (commitizen, cz-customizable,
  dpdm, stylus, node-bump-version, inquirer/external-editor). `npm audit --omit=dev`: "found 0 vulnerabilities".
- `.dockerignore` (`node_modules`, `dist`, `.git`) laesst `.env*` und `.claude/` im Build-Kontext (SR-10). Aktuell gibt es
  keine `.env`. `.claude/settings.local.json` ist versioniert und enthaelt laut Grep auf Schluesselmuster nichts Geheimes.

## 6. Uebernommene Upstream-Commits

| Commit | Fork | Bewertung |
|---|---|---|
| `05c83e5` Logging | `5ae15b9` | `diagnostics.ts` wortgleich, `main.ts`-errorHandler uebernommen. Die Settings-Logs mit Klartextwerten (Upstream: "Saved setting ${key} ... value") fehlen im Fork ganz. Verloren ging `.catch(logDiagnostic)` an `Word.run` in `insertResult` (SR-5). |
| `07aaea9` Freigaben | `c346cd1`, `1599f65` | `toolPermissions.ts` gleichwertig, `toolGate` zusammengefasst. Middleware entfaellt ohne Sicherheitsverlust (Abschnitt 2). Nicht uebernommen: Metadaten-only-Export (SR-8). Statt des Opt-in fuer `searchWeb` sind die Web-Werkzeuge ganz entfernt, das ist strenger. |
| `b3abe94` #126 | `dcfa3c1` | `buildChatMessages` statt Inline-Code. Der Checkpointer ist entfernt, damit der Verlauf nicht doppelt geschickt wird. Kein Sicherheitsbezug. |
| `be9ee23` #146 | `d952599` | `include="HomePage"` korrigiert (Upstream `Home` traf nicht). `onActivated` laedt die Einstellungen neu. Ein Agent-Lauf, der waehrend der Einstellungen weiterlaeuft, wird bei der Ausfuehrung erneut geprueft. |
| `b3e131d` #128 | `6733dda` | Nur ein Regressionstest. |

## 7. Allgemeine Regressionen

Gefunden habe ich nichts Neues mit Sicherheitsbezug ausser SR-1 bis SR-10. Positiv ist, dass das Verhalten jetzt
fail-closed ist: Kaputte Freigaben gaben vorher alle Werkzeuge frei, jetzt keine (`SettingsPage.vue:924-928` nutzt
dieselben Lader). `tsc --noEmit` meldet laut Plan 21 vorbestehende Typfehler; das ist nicht Gegenstand dieser Review.

Ausser Scope, nur genannt: API-Key und JWT in `localStorage` (Owner-Entscheid), Proxy `/jachat-api/` (offene Frage),
Tailwind/Node-24, HSTS (TLS endet vor dem Container).

## Fundliste

### SR-1 (niedrig): Gesperrte eigene Basis-URLs nicht fuer Nutzer dokumentiert

- Ort: `nginx.conf:13-16`, `src/api/union.ts:30,40,64-72`, `src/composables/useOpenWebUIInstance.ts:46-48`,
  `src/utils/constant.ts:48ff` (`availableAPIs`), `BENUTZERHANDBUCH.md`, `MANUAL.md:25`, `PLUGIN_PROVIDERS.md:496-499`.
- Beschreibung: `connect-src` sperrt Azure, Ollama, eine eigene `openaiBaseURL` und OWUI-Domains ausserhalb von
  `DOMAIN_PROXY_MAP`. Die Oberflaeche bietet diese Anbieter weiter an, die Handbuecher nennen sie als unterstuetzt. Der
  Kommentar in `nginx.conf` verweist auf das noch fehlende `docs/ARCHITECTURE_sicherheit.md`.
- Szenario: Ein Nutzer waehlt Azure oder Ollama und bekommt nur "Failed to fetch". Support oder Betrieb lockern daraufhin
  die CSP pauschal, etwa mit `connect-src *` oder `https:`, und oeffnen damit den Abflussweg wieder, den das Paket
  geschlossen hat.
- Behebung: Die Sperre so lassen. Dokumentieren in `ARCHITECTURE_sicherheit.md`, `BENUTZERHANDBUCH.md` und `MANUAL.md`:
  welche Anbieter im Container gehen, und dass ein neuer Host nur einzeln in `connect-src` aufgenommen wird (mit
  Review). Optional die gesperrten Anbieter in der Container-Auslieferung ausblenden oder einen Hinweis zeigen.
  Test: `src/nginx.test.ts` prueft schon die exakte Zeichenkette; zusaetzlich ein Doku-Check, dass jede
  `connect-src`-Quelle in der ARCH-Doku steht.

### SR-2 (niedrig): Sicherheits-Header fehlen auf den Proxy-Locations des Add-in-Ursprungs

- Ort: `nginx.conf:16-18` (nur in `location /`), `nginx.conf:21,45,69` (Proxy-Locations ohne `add_header`).
- Beschreibung: OWUI-Antworten werden unter `https://wordai.hekanet.de/bhk-api/...` ausgeliefert, also auf demselben
  Ursprung, der in `localStorage` die API-Keys und das JWT haelt. Dort gibt es weder CSP noch `nosniff`.
- Szenario: Eine OWUI-Route liefert nutzerkontrollierten Inhalt als HTML oder SVG oder mit sniff-faehigem Typ aus (etwa
  eine Datei oder Cache-Ressource). Ein Opfer oeffnet den Link auf dem Add-in-Ursprung, das Skript liest `localStorage`
  aus. Ob es eine solche Route ohne Bearer-Auth gibt, ist nicht nachgewiesen. Das Add-in setzt kein OWUI-Cookie, daher
  ist die Schwere niedrig.
- Behebung: `nosniff` und `Referrer-Policy` auf `server`-Ebene setzen (keine Location hat sonst `add_header`, die
  Vererbung greift also). In den Proxy-Locations zusaetzlich `add_header Content-Security-Policy "default-src 'none';
  sandbox" always;` setzen und `proxy_hide_header` fuer upstream-eigene CSP pruefen. JSON und SSE bleiben davon
  unberuehrt. Test: `src/nginx.test.ts` um die Proxy-Locations erweitern, im Container mit
  `curl -sI https://<host>/bhk-api/api/version` gegenpruefen.

### SR-3 (niedrig): CSP im Office-Host nicht nachgewiesen

- Ort: `nginx.conf:16`, `src/nginx.test.ts` (prueft nur die Zeichenkette), `dist/index.html`.
- Beschreibung: Im eigenen Bundle ist alles CSP-konform. Office.js laedt aber `microsoftajax.js`, das `eval` enthaelt,
  und `word-web-16.00.js` erzeugt fuer den HostTrustDialog ein verstecktes iframe (`frame-src` faellt auf `'self'`
  zurueck). Telemetrie-Ziele von Office sind nicht in `connect-src`. Ob diese Pfade im Taskpane laufen, ist ungeprueft.
- Szenario: Nach dem Deploy laeuft das Add-in in Word fuer Windows, Mac oder Web nicht oder nur teilweise. Unter Zeitdruck
  wird die CSP dann pauschal gelockert (z. B. `'unsafe-eval'` oder `*`).
- Behebung: Vor dem Prod-Deploy einen Rauchtest in Word Web und Desktop machen (Taskpane laden, Chat, Agent mit einem
  Lese- und einem Schreibwerkzeug, Einfuegen). Dabei die DevTools-Konsole auf "Refused to ..." pruefen. Alternativ zuerst
  eine Woche `Content-Security-Policy-Report-Only` mit `report-to` ausrollen. Ergebnis in `ARCHITECTURE_sicherheit.md`
  festhalten.

### SR-4 (niedrig): Konsolen-Verbot nur ueber Lint, nicht in `npm test` oder im Docker-Build

- Ort: `eslint.config.js:78`, `package.json:10,13`, `Dockerfile:10`. Der Quelltext-Scan in `src/utils/diagnostics.test.ts`
  wurde in `1599f65` entfernt.
- Beschreibung: Die Regel wirkt (eslint Exit 0, gilt fuer `.vue`). `npm test`, `npm run build` und `docker build` fuehren
  sie aber nicht aus, und es gibt keine CI im Fork (`.github/workflows/docker.yml` ist die Upstream-Pipeline ohne Lint).
- Szenario: Ein spaeterer Fix fuegt `console.log(options)` mit API-Key oder Prompt ein. Die Suite ist gruen, das Image
  wird gebaut, und der Key steht in der Konsole.
- Behebung: `npm run lint` in die Paket-Suite aufnehmen (oder `RUN npm run lint` vor `npm run build` im Dockerfile). Alternativ
  einen vitest-Test, der `new ESLint()` mit nur `no-console` ueber `src/` laufen laesst. Gegenprobe: Ein `console.warn` in
  einer Probedatei macht `npm test` rot.

### SR-5 (niedrig): Upstream-`.catch` an `Word.run` in `insertResult` nicht uebernommen

- Ort: `src/api/common.ts:13,23,33` (Upstream `05c83e5` haengt dort `.catch(error => logDiagnostic(...))` an).
- Beschreibung: Die Promises von `Word.run` werden weder erwartet noch abgefangen. Schlaegt das Einfuegen fehl,
  protokolliert der Browser "Uncaught (in promise)" mit dem ungefilterten Fehlerobjekt (Office `debugInfo` mit
  Statement-Texten). Der Nutzer bekommt keine Rueckmeldung.
- Szenario: Das Einfuegen scheitert (z. B. Auswahl verloren, Dokument geschuetzt). Die Konsole zeigt Office-Fehlerdetails
  am Redaktionspfad vorbei, und der Nutzer haelt den Text fuer eingefuegt.
- Behebung: Wie Upstream `.catch(error => logDiagnostic('error', '[Word] Plain text insertion failed', { error }))` an alle
  drei `Word.run` haengen, besser `insertResult` `async` machen und den Fehler an die UI weiterreichen. Test: `Word.run`
  mocken, sodass er rejectet, und pruefen, dass kein `unhandledrejection` auftritt und `logDiagnostic` aufgerufen wird.

### SR-6 (niedrig): Drittbibliotheken loggen auf Fehlerpfaden Modellausgaben und Werkzeugargumente

- Ort: `dist/assets/HomePage-*.js`, `settingForm-*.js` (Bundle-Grep). Beispiele: OpenAI-SSE-Parser
  `console.error("Could not parse message into JSON:", l.data)` und `("From chunk:", l.raw)`, `@langchain/openai`
  `console.error("Error parsing function arguments", ..., JSON.stringify(function_call))`, langgraph
  `console.warn(\`Ignoring invalid packet ${JSON.stringify(g)}\`)`, Google-SDK `console.error(h)`.
- Beschreibung: `no-console` und `logDiagnostic` decken nur den eigenen Code ab. Auf seltenen Fehlerpfaden geben
  Abhaengigkeiten Modellantworten oder Tool-Argumente (mit Dokumenttext) in die lokale Konsole aus.
- Szenario: Ein Anbieter liefert einen kaputten Stream-Chunk. Der Chunk mit Antworttext steht in der Konsole und landet
  etwa per Screenshot oder Konsolen-Export in einem Support-Ticket.
- Behebung: Als akzeptiertes Restrisiko in `ARCHITECTURE_sicherheit.md` dokumentieren (nur lokal, nur Fehlerpfade). Den
  Plan-Satz "keine Prompts/Texte in console.*" auf "im eigenen Code" praezisieren. Eine technische Unterdrueckung
  (z. B. `console` in Produktion umbiegen) waere moeglich, ist aber eher Overengineering.

### SR-7 (niedrig): Restbezuege auf Web-Werkzeuge und Fremd-Host ausserhalb von `src/`

- Ort: `BENUTZERHANDBUCH.md:185` ("Bild einfuegen ... von einer URL", gibt es nicht), `:199-200` (Websuche,
  Webseite abrufen), `:410` (Agent-Modus "Websuche: Ja"); `MANUAL.md:384-390` (`searchWeb`, `fetchWebContent`);
  `release/instant-use/manifest.xml:32` (`<AppDomain>https://horosama.com</AppDomain>`, Quelle `https://word.msq.pub`).
- Beschreibung: Die Handbuecher versprechen entfernte Funktionen. Im Repo liegt ein Upstream-Manifest, das das Add-in von
  einem fremden Host laedt.
- Szenario: Nutzer erwarten Internetrecherche und verlassen sich auf vermeintlich gepruefte Fakten. Jemand installiert
  versehentlich `release/instant-use/manifest.xml`, dann gehen alle Dokumentdaten an eine fremde Instanz.
- Behebung: Die Handbuchabschnitte anpassen, das Manifest loeschen oder deutlich als Upstream markieren.
  Test: `grep -rniE "horosama|fetchWebContent|searchWeb|msq\.pub" --include=*.md --include=*.xml .` ohne Treffer
  (ausser `docs/word-haertung/`).

### SR-8 (niedrig): Ungeschuetzte Executors weiter exportiert

- Ort: `src/utils/generalTools.ts:82-93,125-131` (`generalToolDefinitions[].tool`, `getGeneralTool`),
  `src/utils/wordTools/index.ts:13,22-28` (`wordToolDefinitions`, `getWordToolByName` mit `execute`).
- Beschreibung: Upstream `07aaea9` gibt ueber Lookup-Helfer bewusst nur Metadaten heraus ("never unguarded executors").
  Der Fork exportiert die rohen Werkzeuge ohne `toolGate`. Heute nutzt sie nur die Anzeige in `SettingsPage.vue:585,957`,
  eine Umgehung besteht also derzeit nicht.
- Szenario: Ein spaeterer Change baut Werkzeuge aus `getGeneralToolDefinitions().map(d => d.tool)`, etwa fuer einen neuen
  Modus. Damit laufen Werkzeuge an der Freigabe vorbei.
- Behebung: Wie Upstream nur `{ name, description }` exportieren und `tool`/`execute` modulintern halten. Test: Ein
  vitest-Fall prueft, dass `getGeneralToolDefinitions()` und `getWordToolDefinitions()` keine Funktionen enthalten.

### SR-9 (niedrig): Alte Freigaben bleiben im Schluessel `enabledGeneralTools`

- Ort: `src/utils/generalTools.ts:102-104`, `src/utils/toolPermissions.ts:27-37`, `src/pages/SettingsPage.vue:931-932`.
- Beschreibung: Gefiltert wird nur beim Lesen. Ein gespeichertes `["fetchWebContent","searchWeb",...]` bleibt im
  `localStorage`, bis der Nutzer die Werkzeuge neu speichert. Dasselbe gilt fuer `tools.generalTools` in
  `oi-mistral-settings-v2`, das erst beim naechsten Speichern bereinigt wird.
- Szenario: Eine spaetere Version (etwa ein Rebase auf Upstream mit Opt-in-`searchWeb`) bringt ein Werkzeug gleichen
  Namens zurueck. Die alte Zustimmung wird dann stillschweigend wieder wirksam, ohne neues Opt-in.
- Behebung: Beim Start einmal migrieren: `enabledGeneralTools` gefiltert zurueckschreiben, oder Altnamen explizit auf eine
  Sperrliste setzen. Test: Altwert setzen, App-Init bzw. Migration laufen lassen, gespeicherten Wert pruefen.

### SR-10 (niedrig): `.dockerignore` schliesst Env- und lokale Konfig-Dateien nicht aus

- Ort: `.dockerignore:1-3`, `Dockerfile:9` (`COPY . .`).
- Beschreibung: `.env*`, `.claude/` und `docker-compose.yml` gehen in den Build-Kontext und in die Build-Stufe. Ins
  Endimage gelangen sie nicht (nur `dist` und `nginx.conf`). Vite bettet nur referenzierte `VITE_*`-Variablen ein, und
  `src/` referenziert keine.
- Szenario: Auf dem Build-Host liegt eine `.env` mit Schluesseln. Sie landet im Build-Cache bzw. einem Remote-Builder,
  oder ein spaeterer Code-Zugriff auf `import.meta.env.VITE_...` bettet sie ins Bundle ein.
- Behebung: `.env*`, `.claude`, `docker-compose.yml`, `release`, `docs` und `*.md` in `.dockerignore` aufnehmen. Test:
  `src/lockfile.test.ts` um diese Eintraege erweitern.

## Umgang mit den Funden (Lauf 1b)

Keine Funde mit Schwere hoch oder mittel. Laut Auftrag gibt es deshalb keinen Fix-Diff und keine zweite Review. Die
niedrigen Funde sind nur notiert. SR-1, SR-3 und SR-6 sowie die Restrisiken (SR-2, SR-4, SR-5, SR-7 bis SR-10) stehen
mit Handlungsregel in `docs/ARCHITECTURE_sicherheit.md`. Kandidaten fuer ein Folgepaket: SR-3 (Rauchtest im
Office-Host vor dem Prod-Deploy), SR-7 (Handbuecher, Upstream-Manifest), SR-2, SR-4 und SR-9.
