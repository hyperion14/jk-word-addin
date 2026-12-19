# Rebase-Messung (Punkt 7, Wegwerf-Probe)

Stand 19.12.2026. Probe-Branch `rebase-probe` = `dev_2.0.1` rebased auf `upstream/master` (`3e48047`), gebaut nur in
einem Wegwerf-Klon ausserhalb des Haupt-Checkouts. Der Branch wird nicht abgegeben. Upstream seit Fork-Basis `a037bfc`:
18 Commits, 70 Dateien, +8611/-8380.

## Zahlen

- Fork-Commits: 26 (ein Merge-Commit faellt beim Rebase weg, also 25 gepickt).
- Halte mit Konflikt: **14 von 25 Commits**. Ohne Halt liefen vor allem Doku-, Docker- und nginx-Commits.
- Konflikte: 51 Vorkommen in **24 Dateien**:

| Datei | Halte |
|---|---|
| src/pages/SettingsPage.vue | 6 |
| src/api/union.ts | 6 |
| src/pages/HomePage.vue | 5 |
| yarn.lock, package-lock.json (modify/delete), package.json | je 3 |
| src/utils/settingForm.ts (modify/delete, add/add, Inhalt) | 3 |
| src/api/types.ts, src/i18n/locales/en.json, src/i18n/locales/zh-cn.json, src/pages/SettingsPage.css (modify/delete), tsconfig.json | je 2 |
| src/utils/constant.ts, src/utils/settingPreset.ts, README.md, README_cn.md, CHANGELOG.md (modify/delete), .vscode/settings.json, src/utils/wordTools.ts, wordgpt.bat (modify/delete), src/utils/wordTools/{index,structure-tools,text-tools,types}.ts (modify/delete) | je 1 |

- Reine Werkzeugzeit fuer die Probe: etwa 8 Minuten. Das Limit von 2 h wurde nicht erreicht.

## Aufloesung, kurz

- SettingsPage.vue: Upstream hat die Seite auf Tailwind und eigene Komponenten umgebaut. Die Fork-Teile (OWUI-Refresh,
  JWT-Hinweis, URL-Resolver, Mistral/OWUI in der Plattformliste) mussten **neu ins Template portiert** werden. Ein Merge
  war nicht moeglich.
- union.ts, HomePage.vue, types.ts: Mistral und OpenWebUI wurden von Hand in die Upstream-Struktur eingesetzt
  (Provider-Union, Checkpoints). OWUI-Chats laufen weiter per direktem `fetch`, ohne die Upstream-Checkpoints.
- wordTools: Die Upstream-Datei wurde behalten (sie enthaelt die neue Rechte-Logik), die Modul-Zerlegung des Forks wurde
  verworfen. Das war nur ein Refactor.
- Lockfiles: Upstream nutzt pnpm, `yarn.lock` und `package-lock.json` entfallen.

## Build und Tests nach Aufloesung

- Install (pnpm, frozen lockfile): gruen. Upstream verlangt exakt Node 24.21.0 (`engines` plus `preinstall`-Pruefung).
  Unter Node 22 ging es nur mit `--config.engine-strict=false --ignore-scripts`.
- Typecheck (`vue-tsc`): direkt nach dem Rebase rot (etwa 45 Fehler), nach Nacharbeit gruen.
- Build (`vite build`): **gruen**.
- Lint: **rot**, 23 eslint-Fehler, alle in Fork-Code (19 davon `no-explicit-any`). Dazu 19 stylelint-Fehler in
  `OpenWebUIRagSettings.vue`, die per Autofix behebbar sind.
- Tests: **keine**. Upstream hat kein Test-Skript. Die vitest-Infrastruktur und die Tests aus diesem Paket gab es auf
  `dev_2.0.1` zum Zeitpunkt der Probe noch nicht.

## Restaufwand (Schaetzung)

**Etwa 8 bis 12 h**, bis der Stand funktional gleichwertig ist:

- Lint-Altlasten beheben oder toten Fork-Code entfernen: 1 bis 2 h.
- RAG-Panel und Agent-Panel bewusst verdrahten oder streichen (beide sind auch heute nirgends eingebunden): 1 bis 3 h.
- OWUI-Direktfetch an Upstream-Checkpoints und Diagnostik anbinden: 1 bis 2 h.
- Node-24/pnpm-Toolchain in Dockerfile und Dev-Umgebung: 1 bis 2 h.
- Manuelle Word-Tests (Mistral, OWUI, Chat/Agent, Einfuegen, Einstellungen, Docker-Manifest): 3 bis 4 h.
- Zusaetzlich: die Commits dieses Haertungspakets einmal nachziehen. Mehrere davon (Werkzeugrechte, Logging, #126,
  #146, #128) entsprechen Upstream-Commits und fallen dabei weg oder werden kleiner.

## Empfehlung: **rebase**

- Upstream hat UI, Settings, wordTools und Checkpoints umgebaut. Die Fork-Dateien (SettingsPage, HomePage, union)
  kollidieren 5 bis 6 Mal und mussten teils neu geschrieben werden. Jeder einzelne Cherry-Pick in diese Dateien
  hat dieselben Konflikte und trifft auf Kontext, den es im Fork nicht gibt.
- Der Fork-Anteil ist klein und klar abgegrenzt: zwei Provider, OWUI-URL- und Modell-Logik, Doku und Docker. Den grossen
  Konfliktpreis zahlt man einmal, danach werden Nachzuege auf kleine Upstream-Schritte billig.
- Cherry-Pick lohnt nur fuer einzelne isolierte Fixes ohne UI-Bezug. So ist dieses Paket vorgegangen (Punkt 3 und 4).
  Auf Dauer driftet der Fork damit aber weiter ab (Node, pnpm, Dependencies).
- Vor einem Rebase sind zu klaeren: die Funktionsluecken (RAG-Panel, OWUI ohne Checkpoints), die Pflicht zu Node 24 in
  Dockerfile und Build. Ausserdem ist die Fork-History vor jedem Push auf Geheimnisse zu pruefen: Fruehere Commits
  enthielten `console.log` mit API-Key und `.claude/settings.local.json`.
