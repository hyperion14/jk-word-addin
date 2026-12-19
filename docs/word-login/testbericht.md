getestet=97f22c8ffb03913ccabdc2fea9758c39f80632c4
suite=src bestanden=241 fehlgeschlagen=0 uebersprungen=0 lauf=offline
t2_schnell=nicht_noetig

# Testbericht word-login-fix

- Lauf: `~/laeufe/word-login-fix/suite.sh 97f22c8ffb03913ccabdc2fea9758c39f80632c4` (git archive, vitest im Container `opencode-jk:latest`, `--network none`)
- Ergebnis: 18 Testdateien, 241 Tests bestanden, 0 fehlgeschlagen, 0 uebersprungen
- Neu: `src/api/owuiDirekt.test.ts` (Userinfo, Positivliste an signin und allen Aufrufstellen, fehlende/kaputte Liste),
  `src/nginx.test.ts` (envsh schreibt `owui-direkt.json`: leer, zwei Eintraege, kein Einschleusen, nicht schreibbar)
- Rot-Nachweis: die neuen Tests auf dem Stand vor dem Fix -> 31 rot
- Lint (`npm run lint`) gruen, Build (`npm run build`) gruen, `tsc` unveraendert 22 vorbestehende Fehler
- Zusatzprobe: `15-csp-connect-src.envsh` im Image `nginx:alpine` (leer und zwei Eintraege), `nginx -t` ok
- T2 nicht noetig: reines Frontend/nginx-Start-Skript, keine Backend-Aenderung
