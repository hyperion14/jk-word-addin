# Entwicklungsplan word-haertung Teil 1

Auftrag: `~/auftraege/word-haertung-1a/grundauftrag.md`, Punkte 1 bis 7. Branch `word-haertung-1` von `dev_2.0.1`
(`787603a`). Jeder Punkt wurde per TDD gebaut: zuerst der rote Test, dann der Code. Lauf 1a umfasst Codehaertung und
Verbesserung. Security-Review, Testbericht, ARCH-Doku und Uebergabe folgen in Lauf 1b.

Vorarbeit: `9f94d07` (eslint --fix und drei Restfehler, Lint war auf der Basis rot).

| Nr. | Punkt | Status | Commit | Tests |
|---|---|---|---|---|
| 1 | Test-Infrastruktur: vitest, `npm test` = `vitest run` | erledigt | `01ad95e` | `src/utils/generalTools.test.ts` |
| 2 | Web-Werkzeuge entfernt (`fetchWebContent`, `searchWeb`), Altwerte beim Laden gefiltert | erledigt | `0c0af95` | `generalTools.test.ts`, `src/settings/storage.test.ts`, `src/build.test.ts` (dist ohne Suchdienst) |
| 3a | Logging nur ueber `logDiagnostic` (Upstream `05c83e5`): keine Keys, Prompts oder Texte in `console.*` | erledigt | `5ae15b9` | `src/utils/diagnostics.test.ts` (Redaktion); console-Verbot seit `1599f65` per ESLint `no-console` |
| 3b | Werkzeugfreigaben durchsetzen (Upstream `07aaea9`, angepasst) | erledigt | `c346cd1` | `src/utils/activeTools.test.ts` |
| 4a | #126 Systemnachricht zuerst, ganzer Verlauf (`b3abe94`) | erledigt | `dcfa3c1` | `src/api/union.test.ts` |
| 4b | #146 HomePage per keep-alive (`be9ee23`, `include` korrigiert) | erledigt | `d952599` | `src/router/keepAlive.test.ts` |
| 4c | #128 insertParagraph (`b3e131d`): Fork hatte den Fehler nicht, nur Regressionstest | erledigt | `6733dda` | `src/utils/wordTools/text-tools.test.ts` |
| 5 | CSP, nosniff und no-referrer in `nginx.conf` (location /) | erledigt | `a8b3f57` | `src/nginx.test.ts` |
| 6 | `npm audit fix` ohne `--force` (54 auf 13 Funde), ein Lockfile, Dockerfile mit `npm ci` | erledigt | `8b1bc60` | `src/lockfile.test.ts` |
| 7 | Rebase-Messung (Wegwerf-Probe, Branch nicht abgegeben) | erledigt | `3f98fd2` | entfaellt: nur Messung, `rebase-messung.md` |
| - | `/simplify` ueber den Gesamt-Diff | erledigt | `1599f65` | bestehende Tests, `no-console` per Lint |

## Punkt 6: Entscheidungen

- `npm audit` vorher: 54 Funde (4 kritisch, 27 hoch, 20 mittel, 3 niedrig).
- Nachher: 13 Funde (1 hoch, 10 mittel, 2 niedrig). Alle liegen in Dev-Werkzeugen, die nicht ins `dist/` gehen:
  commitizen, cz-customizable (tmp), dpdm, stylus, node-bump-version. Beheben liesse sich das nur mit `--force`
  (Major-Spruenge), deshalb bleibt es offen.
- `yarn.lock` ist entfernt. Es war schon vor dem Paket nicht mehr synchron mit `package.json`, zum Beispiel fehlte
  vitest. Das Dockerfile baut jetzt mit `npm ci` aus `package-lock.json`. Neu ist `.dockerignore` (`node_modules`,
  `dist`, `.git`). Ohne sie hat `COPY . .` das lokale `node_modules` ueber die Installation kopiert. Der Docker-Build
  wurde aus einem sauberen Kontext geprueft: gruen, das Image enthaelt die CSP und kein `horosama`.

## /simplify: Ergebnis

Vier Pruefer haben den Diff `9f94d07..HEAD` ohne Lockfiles angesehen (Reuse, Vereinfachung, Effizienz, Altitude).

Umgesetzt (`1599f65`):

- `toolGate` in `toolPermissions.ts` ist jetzt die eine Freigabepruefung fuer allgemeine und Word-Werkzeuge. Vorher
  stand dieselbe Pruefung in beiden Fabriken. Die Freigabe wird beim Anbieten einmal gelesen statt etwa 25-mal je
  Agent-Lauf. Bei der Ausfuehrung wird weiterhin erneut geprueft.
- `filterGeneralToolNames` nutzt `resolveToolNames` statt einer eigenen Kopie.
- `storage.ts` legt `tools` nur noch an einer Stelle an.
- `no-console` ist eine ESLint-Regel mit Ausnahme fuer `diagnostics.ts` und ersetzt den Quelltext-Scan im Test.
  Gegenprobe: Ein `console.warn` in einer Probedatei macht den Lint rot.

Bewusst nicht umgesetzt:

- Freigabepruefung nur einmal in `getActiveTools` statt in den Fabriken: Das aendert die API der Fabriken und der
  Tests, der Gewinn ist gering.
- Chatverlauf in einen Store statt keep-alive: Das ist ein Architekturumbau. keep-alive entspricht Upstream #146 und
  erleichtert den spaeteren Rebase.
- Allowlisten in `diagnostics.ts` kuerzen: Die Datei ist bewusst wortgleich mit Upstream `05c83e5`.
- `src/test/legacy.ts` (zusammengesetzte Altnamen) und der Vite-Build im Test: Beides ist so gewollt, die Abnahme
  verlangt "kein Treffer in `src/`" und einen Test auf `dist/`.
- Toter Altcode (`src/types/tools.ts`, `executeWithRecovery` in `errorHandler.ts`): Er lag schon vor dem Paket vor,
  ausserhalb des Scopes.
- `connect-src` aus einer Quelle erzeugen (envsubst): YAGNI. Fuer Lauf 1b ist jedoch zu bewerten, dass eigene
  Basis-URLs (custom, Azure, Ollama, OpenAI-kompatibel) direkt aus dem Browser von der CSP blockiert werden. Das ist
  Absicht, gehoert aber in die Security-Review und in die Doku.

Hinweis: `tsc --noEmit` meldet auf diesem Stand 21 Typfehler, alle vorbestehend (zum Beispiel
`wordToolDefinitions`-Record). Mit dem `/simplify`-Commit kam keiner dazu. `npm run build` ist nur `vite build`
ohne Typecheck. `tsconfig` hat `ignoreDeprecations: "5.9"`, das tsc 5.8 nicht kennt.

## Offen fuer Lauf 1b

Security-Review (opus) ueber den vollen Diff, `docs/ARCHITECTURE_sicherheit.md`, Testbericht, `jk-uebergabe`.
