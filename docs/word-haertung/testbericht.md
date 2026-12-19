getestet=b28511115bc7aed57c85d0e2a280bd4c948775af
suite=src bestanden=28 fehlgeschlagen=0 uebersprungen=0 lauf=offline
t2_schnell=nicht_noetig

# Testbericht word-haertung-1-fix (Korrekturrunde, 19.12.2026)

Getestet wurde der Eltern-Commit `b285111` auf Branch `word-haertung-1-fix` (von `word-haertung-1`, `a0b887d`).
Er enthaelt die drei Fixes M1 (`12061d8`), M2 (`ae03e81`), M3 (`f3d9ce2`) und den Ledger-Commit.

## Befehle

- Suite offline: `git archive b28511115bc7aed57c85d0e2a280bd4c948775af` in ein eigenes Verzeichnis, `node_modules` dazukopiert, dann
  `docker run --rm --network none ... opencode-jk:latest npx vitest run` (vitest 5.1.2, Skript
  `~/laeufe/word-haertung-1-fix/suite.sh`). Ergebnis: 12 Testdateien, 28 Tests bestanden, 0 fehlgeschlagen,
  0 uebersprungen (Projekte `node` und `client`).
- `npm run lint` (eslint .): Exit 0.
- `npm run build` (vite build): Exit 0, nur die bekannte Chunk-Groessen-Warnung.
- `npm test`: 12 Dateien, 28 Tests bestanden.
- `nginx -t` mit `nginx.conf` im Wegwerf-Container (`nginx:alpine`, ohne Netz): Syntax ok. Header live per `wget -S`:
  `Content-Security-Policy-Report-Only` mit unveraendertem Inhalt, `X-Content-Type-Options: nosniff`,
  `Referrer-Policy: no-referrer`; keine erzwingende CSP.

## Neue bzw. geaenderte Tests (je zuerst rot)

- M1 `src/composables/useOpenWebUIInstance.test.ts`: `resolveBaseURL('https://chat.hekanet.de', ...)` ergibt
  `<plugin>/bhk-api`. Vor dem Fix rot (Ergebnis war `https://chat.hekanet.de`, also cross-origin).
- M2 `src/pages/HomePage.keepAlive.client.test.ts`: mountet die echte HomePage unter `<KeepAlive>`, wechselt in eine
  Platzhalter-Einstellungsseite, aendert `openwebuiFetchedModels`/`openwebuiCustomModels` in localStorage und
  aktiviert wieder. Geprueft werden dieselbe Instanz und die gerenderten `<option>`s der Modell-Auswahl. Vor dem Fix
  rot (Liste blieb `['alt-modell']`). Dafuer ein zweites Vitest-Projekt `client` (`vite.config.js`,
  `src/test/clientEnvironment.ts`): im Environment `node` kompiliert Vite die SFC als SSR (kein `render`, kein
  `onActivated`). Kein jsdom: ein kleiner Objekt-Renderer im Test.
- M3 `src/nginx.test.ts`: verlangt `Content-Security-Policy-Report-Only` mit gleichem Inhalt und keine erzwingende
  `Content-Security-Policy`. Vor dem Fix rot.

## Warum T2 nicht noetig ist

Die Korrekturrunde aendert nur Frontend (Proxy-Zuordnung, Modell-Liste), nginx-Header und Doku. Kein OWUI-, DB- oder
Server-Code. Die Wirkung der CSP zeigt sich nur im echten Office-Host (Rauchtest SR-3, danach auf erzwingend umstellen).
