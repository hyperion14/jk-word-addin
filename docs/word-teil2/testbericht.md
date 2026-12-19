getestet=3254de2994a267ba9ea06d7412c4d56bfbaa7b85
suite=src bestanden=98 fehlgeschlagen=0 uebersprungen=0 lauf=offline
t2_schnell=nicht_noetig

# Testbericht word-teil2-fix

- Suite: `npx vitest run` offline (`docker run --network none`, opencode-jk:latest) auf `git archive 3254de2994a267ba9ea06d7412c4d56bfbaa7b85`:
  15 Testdateien, 98 Tests bestanden, 0 fehlgeschlagen, 0 uebersprungen.
- Neu: 3 Tests in `src/utils/trackChanges.test.ts` (TrackAll vor dem ersten Schreibaufruf synchronisiert; nur Zurueckstellen scheitert -> Ergebnis erfolgreich, Diagnose, Hinweis einmal; Schreibfehler bleibt massgeblich),
  4 Tests in `src/utils/wordTools/schreibwege.test.ts` an den echten Aufrufstellen (`insertFormattedResult` replace/append/newLine schreibt genau einmal ohne Rueckfall; Agent-Werkzeug `insertText` meldet Erfolg statt "Error");
  bestehender Schreibtest aller Werkzeuge prueft jetzt zusaetzlich den mit Word synchronisierten Modus.
- Rot-Nachweis: dieselben Tests vor dem Fix (Arbeitsbaum auf 5e75a92 + neue Tests): 23 rot.
- Lint (`npm run lint`) gruen, Build (`npm run build`) gruen, `tsc --ignoreDeprecations 5.0`: 22 Fehler, identisch mit der Basis.
