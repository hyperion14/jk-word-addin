getestet=9bbb4b73448a22b249016f2d4478c1ea05b1da2b
suite=src bestanden=339 fehlgeschlagen=0 uebersprungen=7 lauf=offline
suite=installer/tests/windows.test.ps1 bestanden=17 fehlgeschlagen=0 uebersprungen=0 lauf=offline
t2_schnell=nicht_noetig

# Testbericht word-installer (30.12.2026)

Alle Laeufe auf `git archive 9bbb4b73448a22b249016f2d4478c1ea05b1da2b`, Container mit `--network none`.

- **`src` im Image `opencode-jk:latest`** (node 20, root, wie bei developer): 22 Testdateien, 339 bestanden, 7 uebersprungen,
  alle in `src/installer.test.ts`: 4 Pakettests (kein `zip`), Zertifikatstest (kein `openssl`), gewoehnlicher Rechtefehler
  (root), PowerShell (kein `pwsh`). Basis `origin/main` (45a6ea9): 21 Dateien, 307 Tests.
- **Dieselbe Suite im Wegwerf-Image** (node 22 alpine, `/bin/bash` aus `bash:3.2`, dazu `zip`, `unzip`, `curl`, `openssl`; nicht
  root): 345 bestanden, 1 uebersprungen (`pwsh`). Damit liefen die Pakettests, der Rechtefehler und der Zertifikatstest: echtes
  curl lehnt ein selbst signiertes Zertifikat trotz `insecure` in `~/.curlrc` ab; mit vertrauter Stelle kommt die Anfrage an.
- **PowerShell-Skript** in `mcr.microsoft.com/powershell` (pwsh 7.4.2): 17 bestanden. Das ausgelieferte Skript laeuft unveraendert,
  ersetzt sind Registry, Prozessliste und Netz auf Cmdlet-Ebene. Aufruf:
  `docker run --rm --network none -v "$PWD":/repo:ro mcr.microsoft.com/powershell pwsh -NoProfile -File /repo/installer/tests/windows.test.ps1`
- PSScriptAnalyzer 1.22.0 (Syntax 5.1, Cmdlets `desktop-5.1`), gelaufen auf dem Stand vor b783090: keine Fehler, nur
  Stilwarnungen (`Write-Host`, Plural im Funktionsnamen). `shellcheck` auf dem Endstand ohne Meldung.
- `npm run lint` und `npm run build` gruen (auf dem Eltern-Commit davor, danach nur `ledger.md` geaendert).
- Rot-Nachweis: vor dem Code 31 vitest-Tests und 17 PowerShell-Tests rot; vor den Behebungen L1-L4 und L6 7 und 1 rot.
- Security-Review: `docs/word-installer/security-review.md` (0 hoch, 0 mittel, 6 niedrig, behoben).

Nicht geprueft, nur am Geraet moeglich (`docs/word-installer/geraetetest.md`): `cmd.exe` (die Starter sind nur statisch geprueft),
Windows PowerShell 5.1, echte Registry, Word, SmartScreen, intelligente App-Steuerung, Gatekeeper, die macOS-Abfrage "Daten
anderer Apps" und die BSD-Werkzeuge von macOS. Offen ist besonders, ob der Button nach dem Neustart von Word von selbst
erscheint.
