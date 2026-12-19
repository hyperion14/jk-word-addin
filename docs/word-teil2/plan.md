# Entwicklungsplan word-teil2

Auftrag: `~/auftraege/word-teil2-a/grundauftrag.md`, Punkte 1 bis 3. Branch `word-teil2` von `origin/main` (`89e34c9`,
Teil 1 gemergt). Lauf A: Bau (TDD je Punkt) und `/simplify`. Security-Review, Testbericht und Uebergabe folgen in Lauf B.

Grundsatz: einfachste stabile Loesung. Der Anwalt nimmt Aenderungen in Words Ueberpruefen-Leiste an oder ab; das Modell
bekommt keine Macht ueber die Aenderungsverfolgung.

| Nr. | Punkt | Status | Commit | Tests |
|---|---|---|---|---|
| 3 | CSP connect-src nur `'self' https://api.mistral.ai` (bleibt Report-Only), engines `node >=22.12` | erledigt | `5481cf3` | `src/nginx.test.ts`, `src/lockfile.test.ts` |
| 1 | Aenderungsverfolgung um jede KI-Schreiboperation (`src/utils/trackChanges.ts`), Einstellung Standard AN | in Arbeit | | |
| 2 | Kommentare: `readComments`, `addComment` (WordApi 1.4) | erledigt | `cc7aaf9`, `006d303` | `src/utils/wordTools/comment-tools.test.ts` (Felder, 50er-Grenze, Kuerzung, Datenmarke, Ausgabegrenze, addComment, Feature-Erkennung), `schreibwege.test.ts` (addComment unter TrackAll) |
| - | ARCH-Doku `docs/ARCHITECTURE_word-werkzeuge.md`, CSP-Abschnitt in `ARCHITECTURE_sicherheit.md` | erledigt | dieser Commit | entfaellt |
| - | `/simplify` ueber den Paket-Diff | erledigt | `061a329` | `schreibwege.test.ts` (Einfuegeorte `insertResult` festgeschrieben) |

## Entscheidungen

- i18n: Das Add-in hat nur die Locales `en` und `zh-cn` (`localLanguage` kennt kein `de`). Ein deutsches Locale waere ein
  Ausbau der ganzen Oberflaeche; neue Texte kommen deshalb nach `en.json` und `zh-cn.json`. Ein Teil-Locale `de` faellt
  auf `zh-cn` zurueck (fallbackLocale) und waere schlechter als Englisch.
- Einstellung "KI-Aenderungen als Ueberarbeitung markieren" liegt im Schema `src/settings/` (`trackAiChanges`,
  `z.boolean().default(true)`): fehlend im Altbestand = an.
- Werkzeugfreigaben: Neue Werkzeuge sind nur im Standard (keine gespeicherte Auswahl) frei. Wer schon eine eigene Auswahl
  gespeichert hat, bekommt `readComments`/`addComment` erst, wenn er sie anhakt (Freigabe bleibt explizit).
- Eigene Durchsicht P2: Die Entschaerfung der Datenmarken ersetzte `>>>` nur einmal, `COMMENTS_DATA>>>>` wurde dadurch
  wieder zur Endmarke. Behoben in `006d303` (Folgen ab drei Zeichen auf zwei kuerzen), Test zuerst rot.

## /simplify: Ergebnis

Vier Pruefer (Reuse, Vereinfachung, Effizienz, Altitude) haben den Diff `89e34c9..HEAD` ohne Lockfile und `docs/`
angesehen.

Umgesetzt (`061a329`):

- `WordFormatter.insertPlainResult` war toter Code (kein Aufrufer) und eine Kopie von `insertResult`: entfernt.
- `insertResult` in `src/api/common.ts` hat statt drei fast gleicher `wordSchreiben`-Bloecke einen; die Hilfsfunktion
  `schreibenMitWarnung` entfaellt. Vorher wurden Reihenfolge und Einfuegeorte aller drei Arten per Test festgeschrieben
  (gruen auf altem und neuem Code).
- Kommentar in `trackChanges.ts`, warum Hinweistext und Meldung per `import()` geladen werden.

Bewusst nicht umgesetzt:

- `addComment` ohne Aenderungsverfolgung (Kommentare sind keine Ueberarbeitung): Der Auftrag stellt alle Schreibwege
  unter die Hilfsfunktion und `addComment` gilt als schreibend. Kosten: zwei `sync` je Aufruf.
- Struktur-Test (`Word.run`-Zaehlung je Datei) durch Lint-Regel ersetzen oder lockern: Der Auftrag verlangt den Test; die
  Zaehlung je Datei faengt auch ein zweites `Word.run` in einer schon erlaubten Datei.
- Statische Imports fuer i18n/Meldung: `@/i18n` liest beim Import `localStorage`, das bricht Node-Tests, die
  Word-Werkzeuge laden.
- `resetHinweisFuerTests` durch `vi.resetModules()` ersetzen: kleiner Gewinn, mehr Testaufwand.
- `readComments`: Groessen-Schleife (baut JSON bis zu 50-mal neu, < 10 ms) und Laden aller Suchtreffer in `addComment`
  (wie in `selectText`): vernachlaessigbar, Umbau auf `getFirstOrNullObject` haette die Tests verkompliziert.
- Feature-Filter `name in commentTools` in `createWordTools` verallgemeinern (`minApi`-Feld): YAGNI bei zwei Werkzeugen.
- Doppelte Absicherung `trackAiChanges` in `storage.ts`: noetig. Ein Nicht-Boolean liesse sonst das ganze Schema
  scheitern, und die Teil-Wiederherstellung wuerde ein gespeichertes `false` verlieren.
- engines-Test in `lockfile.test.ts`: bleibt als Abnahme des Teil-1-Fundes.
