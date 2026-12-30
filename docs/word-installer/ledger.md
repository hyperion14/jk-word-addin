# Ledger word-installer

- 2026-12-30 Branch word-installer von origin/main 45a6ea9. Basis: 21 Testdateien / 307 Tests gruen.
- Vorab gelesen: Microsoft Learn (Sideload Mac, Cache leeren), office-addin-dev-settings `dev-settings-windows.ts`.
- Rot-Nachweis vor dem Code: `src/installer.test.ts` 31 rot (1 uebersprungen), `installer/tests/windows.test.ps1` 17 rot.
- Bau b783090 (direkt, ohne Bau-Agents): Windows cmd + ps1, macOS command + sh, paket-bauen.sh, Anleitungen, ARCH-Doku.
- 127.0.0.1 ist auf dem Host fuer jkdev gesperrt: der Zertifikatstest ueberspringt sich dort und laeuft im Container.
- /simplify (4 Agents, sonnet): Tests gestrafft, Wartezeile vor der Serverpruefung, Button-Name im Test aus dem Manifest.
- Security-Review (opus) auf b783090: 0 hoch / 0 mittel / 6 niedrig, alle behoben (42539fb, davor 8 neue Pruefungen rot).
- Gesamtlauf auf 42539fb8f3cbe76881bbbc50459686c241e825e5: lint gruen, build gruen, offline 22 Testdateien / 339 gruen, 7 uebersprungen (Image wie developer) und
  345 gruen, 1 uebersprungen (bash 3.2, zip, openssl); PowerShell-Tests 17 gruen. origin/main unveraendert 45a6ea9.
FERTIG 42539fb8f3cbe76881bbbc50459686c241e825e5
