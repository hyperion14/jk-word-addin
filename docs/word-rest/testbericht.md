getestet=4c6f1098b1e8583b4b38d312e92391b26f5e041b
suite=src bestanden=307 fehlgeschlagen=0 uebersprungen=0 lauf=offline
t2_schnell=nicht_noetig

# Testbericht word-rest (Lauf B, 19.12.2026)

- Suite: `git archive 4c6f1098b1e8583b4b38d312e92391b26f5e041b` + kopiertes `node_modules`, `npx vitest run` im Container `opencode-jk:latest`
  (node 20, `--network none`): 21 Testdateien, 307 Tests bestanden. Der erste Lauf auf diesem Commit hatte den bekannten
  Last-Timeout in `keep-alive in App.vue trifft den kompilierten Namen der HomePage` (5014 ms bei 5-s-Grenze, SFC-Kompilierung);
  die Wiederholung ohne Aenderung war komplett gruen. Basis `origin/main` (9af0e57): 18 Dateien / 241 Tests.
- `npm run lint` gruen, `npm run build` gruen (nur Chunk-Groessen-Warnung).
- Rot-Nachweis der Lauf-B-Fixes auf `git archive ad0bb3f` mit den neuen Testdateien: M1 3 rot, M2 8 rot.
- Container-Probe Punkt 12 (nginx-Stufe des Dockerfiles, Platzhalter-`dist`): `/etc/nginx/conf.d` im Image leer;
  normaler Start rendert das Template (server-Block mit CSP-Report-Only, `nginx -t` ok); Start ohne Entrypoint
  (`--entrypoint nginx`): kein server-Block, Port 80 "Connection refused"; `--read-only`: das envsh kann
  `owui-direkt.json` nicht schreiben, Exit 1, nginx startet nicht.
- Security-Review: `docs/word-rest/security-review.md` (0 hoch, M1/M2 behoben, L1-L6 notiert).
- Nicht geprueft: Anmeldung gegen eine laufende OWUI >= 0.14.2 (Rauchtest vor dem OWUI-Update), Word-Rauchtest
  (`readComments` `$top`, Zeitgrenze) in Word Web/Desktop.
