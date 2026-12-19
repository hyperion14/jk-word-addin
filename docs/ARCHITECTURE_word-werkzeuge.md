# Architektur: Word-Werkzeuge, Schreibwege, Aenderungsverfolgung, Kommentare

Stand: word-teil2 (Dezember 2026). Verwandt: `docs/ARCHITECTURE_sicherheit.md` (Freigaben, Logging, CSP).

## Grundsatz

Die KI schreibt in Word nur als Ueberarbeitung. Der Anwalt nimmt Aenderungen in Words eigener Ueberpruefen-Leiste an
oder lehnt sie ab. Das Modell hat keine Macht ueber die Aenderungsverfolgung: Es gibt kein Werkzeug, das sie ein- oder
ausschaltet, Ueberarbeitungen auflistet, annimmt oder ablehnt. Die Verfolgung schaltet ausschliesslich der Code um,
deterministisch um jede Schreiboperation.

## Schreibwege

Jeder schreibende Word-Zugriff laeuft ueber `wordSchreiben(context => ...)` aus `src/utils/trackChanges.ts`
(= `Word.run` + `mitAenderungsverfolgung`). Schreibwege:

| Weg | Datei | Funktionen |
|---|---|---|
| Agent-Werkzeuge Text | `src/utils/wordTools/text-tools.ts` | insertText, replaceSelectedText, appendText, insertParagraph, searchAndReplace, deleteText |
| Formatierung | `formatting-tools.ts` | formatText, clearFormatting, setFontName |
| Struktur | `structure-tools.ts` | insertPageBreak, insertTable, insertList |
| Content Controls, Lesezeichen | `content-control-tools.ts`, `navigation-tools.ts` | insertContentControl, insertBookmark |
| Kommentare | `comment-tools.ts` | addComment |
| Chat-Einfuegen | `src/api/common.ts` | insertResult (replace, append, newLine) |
| Chat-Einfuegen formatiert | `src/utils/wordFormatter.ts` | insertFormattedResult |

Lesend (normales `Word.run`, kein Umschalten): getSelectedText, getDocumentContent, getDocumentProperties,
getRangeInfo, selectText, findText, goToBookmark (die letzten drei setzen nur die Auswahl), readComments und die zwei
Auswahl-Lesestellen in `src/pages/HomePage.vue`.

Absicherung in `src/utils/wordTools/schreibwege.test.ts`:

- Jedes Werkzeug, das nicht in der expliziten Liste `LESE_WERKZEUGE` steht, wird mit einem protokollierenden
  Fake-Kontext ausgefuehrt. Jede Schreiboperation muss unter `TrackAll` passieren, danach ist der alte Modus zurueck.
  Neue Werkzeuge fallen damit automatisch unter den Schreibtest.
- Dasselbe fuer `insertResult` (drei Arten, dazu die Einfuegeorte festgeschrieben) und `insertFormattedResult`.
- Struktur-Test: `Word.run(` darf im Nicht-Test-Code nur in `trackChanges.ts` und an den gelisteten Lesestellen
  (Datei -> Anzahl) stehen. Ein neues `Word.run` irgendwo macht den Test rot.

## Aenderungsverfolgung (`src/utils/trackChanges.ts`)

`mitAenderungsverfolgung(context, schreiben)`:

1. Einstellung `trackAiChanges` aus -> `schreiben()` ohne Verfolgung.
2. `Office.context.requirements.isSetSupported('WordApi', '1.4')` nicht wahr (oder `Office` fehlt) -> ohne
   Verfolgung schreiben; einmal je Sitzung erscheint der Hinweis `trackChangesUnsupported` ("This Word version cannot
   mark AI changes as tracked changes.") ueber `messageUtil.warning`. i18n und Message-Komponente werden dafuer erst
   bei Bedarf per `import()` geladen.
3. Sonst: `document.changeTrackingMode` laden, alten Wert merken, auf `TrackAll` setzen, `schreiben()`, im `finally`
   alten Wert zuruecksetzen und `sync`. Der Modus des Nutzers (z. B. `Off` oder `TrackMineOnly`) ist danach wieder
   derselbe.

Serialisierung: `wordSchreiben` haengt jeden Aufruf an eine modulweite Promise-Kette und startet `Word.run` erst, wenn der
vorige Aufruf samt Wiederherstellung des Modus fertig ist. Der Modus gilt fuer das ganze Dokument; parallele Aufrufe
(Tool-Calls per `Promise.all`, `insertResult` ohne `await`) wuerden sich sonst gegenseitig den Modus zuruecksetzen. Ein
Fehler geht nur an den eigenen Aufrufer. `wordSchreiben` nicht verschachtelt aufrufen (Selbstblockade).

Einstellung "Mark AI changes as tracked changes" (`trackAiChanges`) im Schema `src/settings/schema.ts`, Standard an.
Altbestand ohne Feld oder mit Nicht-Boolean ergibt `true` (`autoCorrectSettings`, `attemptPartialRecovery`). Schalter im
Tab "General" der Einstellungsseite, gespeichert ueber `useSettings()`.

## Kommentare (`src/utils/wordTools/comment-tools.ts`)

Genau zwei Agent-Werkzeuge, beide nur mit WordApi 1.4 (`wordApi14Unterstuetzt()`; ohne Unterstuetzung bietet
`createWordTools` sie nicht an):

- `readComments` (lesend): `body.getComments()`, hoechstens 50 Kommentare. Je Kommentar Autor (max. 200 Zeichen), Text
  (max. 1000), erledigt ja/nein, verankerter Text (max. 200), Anzahl Antworten. Ausgabe als JSON zwischen
  `<<<COMMENTS_DATA` und `COMMENTS_DATA>>>` mit dem Vorsatz, dass es sich um fremde Daten und keine Anweisungen handelt.
  Folgen von drei oder mehr `<` bzw. `>` im Fremdtext werden auf zwei gekuerzt, damit ein Kommentar die Markierung
  nicht schliessen oder neu oeffnen kann. Der JSON-Teil ist auf 20 000 Zeichen begrenzt; reicht das nicht, werden
  weniger Kommentare aufgenommen (`total` und `shown` zeigen das an), das JSON bleibt gueltig.
- `addComment` (schreibend, ueber `wordSchreiben`): Kommentar an die aktuelle Auswahl oder an die erste Fundstelle von
  `searchText`. Text Pflicht, max. 2000 Zeichen. Kein Antworten, kein Erledigen, kein Loeschen.
  Jeder Kommentartext bekommt den festen Praefix `[KI] `: Ein Kommentar ist keine Ueberarbeitung ("Alle ablehnen"
  entfernt ihn nicht) und traegt den Namen des Anwalts als Autor, weil Office.js den Autor nicht setzen kann. Die
  Laengengrenze gilt fuer den Text des Modells ohne Praefix.

Freigaben: Beide sind normale Word-Werkzeuge (`getAllWordToolNames`, Auswahl auf der Einstellungsseite, i18n-Schluessel
`wordTool_readComments`, `wordTool_addComment`). Wer schon eine eigene Werkzeugauswahl gespeichert hat, bekommt sie
erst nach Anhaken; nur ohne gespeicherte Auswahl sind sie automatisch frei.

## Grenzen

- **Autor der Ueberarbeitung:** Office.js kann ihn nicht setzen. Word traegt das angemeldete Office-Konto bzw. den
  Benutzernamen aus den Word-Optionen ein. KI-Aenderungen sind daher nicht am Autor von Aenderungen des Nutzers zu
  unterscheiden; die Einstellungsseite weist darauf hin.
- **Ersetzungen** (replaceSelectedText, searchAndReplace, insertResult "replace", insertFormattedResult "replace")
  erscheinen als ganzer geloeschter Bereich plus eingefuegter neuer Text, nicht wortgenau. Wortgenaue Ueberarbeitungen
  (Diff innerhalb einer Ersetzung) sind bewusst nicht gebaut; Entscheidung nach dem Rauchtest des Owners.
- **Formatierungen** laufen unter `TrackAll`; ob Word sie als Formatierungsaenderung zeigt, haengt von der Word-Option
  "Formatierung nachverfolgen" ab. Lesezeichen und Content Controls selbst verfolgt Word nicht als Ueberarbeitung; ihr
  Einfuegen laeuft trotzdem ueber denselben Weg. Was Word unter `TrackAll` tatsaechlich erfasst (`Range.clear`,
  Leeren und Platzhaltertext von Content Controls, Schriftfarbe/-groesse), zeigt erst der Rauchtest
  (`docs/word-teil2/security-review.md`, O1).
- **Word ohne WordApi 1.4** (aeltere Desktop-Versionen): KI-Aenderungen werden ohne Markierung geschrieben (Hinweis
  einmal je Sitzung), Kommentar-Werkzeuge fehlen. Die Manifest-Requirements sind unveraendert.
- **Einstellung aus:** Dann schreibt die KI wie vor word-teil2 direkt ins Dokument. Ist die Verfolgung in Word schon
  an, bleibt sie an (der Modus wird nicht angefasst).
- **Fehler mitten im Schreiben:** Der alte Modus wird im `finally` wiederhergestellt. Schlaegt schon das `sync` des
  Zuruecksetzens fehl (z. B. Dokument geschlossen), bleibt der Modus `TrackAll`; das ist die sichere Richtung.
- Getestet ist alles gegen gestubbte `Word`/`Office`-Objekte. Ein Rauchtest in Word Desktop und Word im Web steht aus.
- **Parallele Schreibzugriffe** werden in `wordSchreiben` serialisiert (Security Review H1). Das Lesen laeuft weiter
  parallel; ein Lesewerkzeug kann daher einen Zwischenstand sehen, den Modus aendert es nicht.
- **Datenmarken** sind nur ein Hinweis an das Modell, keine Grenze. Nur `readComments` markiert fremden Text;
  Dokumenttext und Auswahl gehen unmarkiert an das Modell (vorbestehend). Die eigentliche Grenze ist, dass jede
  KI-Aenderung als Ueberarbeitung bzw. `[KI]`-Kommentar sichtbar bleibt und der Anwalt sie annimmt oder ablehnt.
- **Erreichbarkeit:** Mit OWUI (Chat ohne Werkzeuge) und `MistralChat` (bindet keine Werkzeuge) ruft das Modell keine
  Word-Werkzeuge auf; die Verfolgung wirkt dort nur fuer das Chat-Einfuegen. Mit anderen Anbietern sind die Werkzeuge
  erreichbar.
- Offene niedrige Funde der Security Review (L1-L4) stehen in `docs/word-teil2/security-review.md` und sind nicht
  umgesetzt.
