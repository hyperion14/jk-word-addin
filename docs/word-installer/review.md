# Review developer, 30.12.2026

- Breiter Review (`jk-pruefer`): 0 high, 2 medium, 8 low. Medium behoben: Erstanmeldung unvollstaendig beschrieben;
  gesperrter Paketordner (Downloads) auf macOS als kaputtes Paket gemeldet.
- Security-Review (opus): 0 high, 0 medium, 5 low. Behoben: Abmelden vor Entfernen, Pruefbefehl macOS, Bau nur aus
  committetem Stand, Terminal-Zugriff.
- Offen: gemeinsame Add-in-Id mit dem Ursprungsprojekt (Owner-Entscheidung vor der Verteilung); ZIP-Bau nicht
  bitgleich wiederholbar; alte Button-Namen in `INSTALLING.md` und `MANUAL.md`; Geraetetest (`geraetetest.md`).
- Tests: vitest 347 gruen, 2 uebersprungen; `windows.test.ps1` 17 gruen unter pwsh/Linux mit nachgebildeter Registry.
