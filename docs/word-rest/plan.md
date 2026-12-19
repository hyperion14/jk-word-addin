# Entwicklungsplan word-rest

Auftrag: `~/auftraege/word-rest-a/grundauftrag.md`, Punkte 1 bis 20 (Funde-Details `review-developer.md`). Branch
`word-rest` von `origin/main` (`9af0e57`). Lauf A: Bau (TDD je Punkt an der echten Aufrufstelle) und `/simplify`.
Security-Review, Testbericht und Uebergabe folgen in Lauf B.

Grundsatz: einfachste stabile Loesung, kein Overengineering. Bau-Agents `model: sonnet`, zwei parallel mit
disjunkten Dateien: L = Login/Proxy (Punkte 1-13, 20), W = Word-Werkzeuge und Verlauf (Punkte 14-19).

| Nr. | Punkt | Gruppe | Status | Commit | Tests |
|---|---|---|---|---|---|
| 1 | Proxy: Browser-Header `Origin`, `Referer`, `Sec-Fetch-*` Richtung OWUI leeren (alle drei OWUI-locations) | L | erledigt | `03951fd`, `6bd5913` | `src/nginx.test.ts` (je location sechs Header leer); `nginx -t` im echten `nginx:alpine` ohne `default.conf` ok |
| 2 | Direkt: Code `keinToken` -> Meldung "API-Key unter Erweitert" (de/en/zh-cn), Doku Versionen/Ursache/Auswege | L | erledigt | `9e6a085`, `ec06838` | `src/i18n/locales.test.ts` (Paritaet); Doku `ARCHITECTURE_anmeldung.md` |
| 3 | Nur 401 verwirft das Token; 403 = "keine Berechtigung", Token bleibt | L | erledigt | `9e6a085`, `6bd5913` | `openwebuiAuth.test.ts` "403: keine Berechtigung, Token bleibt" (Modelle, Wissen, queryKnowledge, Chat) |
| 4 | `OwuiAnmeldeFehler('url')` an Chat- und Einstellungs-Aufrufstellen -> i18n `owuiUrlNotAllowed` | L | erledigt | `9e6a085`, `6bd5913` | `openwebuiAuth.test.ts` (Chat mit `http://`-LAN: eine Meldung, kein fetch, errorIssue false; Modelle-Weg) |
| 5 | Modelle-Fehlertext bei abgelaufener Sitzung: kein hart kodiertes Deutsch, keine Doppelmeldung | L | erledigt | `9e6a085`, `6bd5913` | `openwebuiAuth.test.ts` `istGemeldet`; SettingsPage ruft `istGemeldet` (nicht gemountet getestet) |
| 6 | signin 429: eigener Code + Meldung "Zu viele Versuche, bitte warten" | L | erledigt | `9e6a085` | `openwebuiAuth.test.ts` "Status 429 ... Code zuViele" |
| 7 | `OpenWebUILogin.vue`: Enter mit leerer E-Mail/Passwort sendet nichts | L | erledigt | `ed5b159` | `openwebuiAuth.test.ts` (4 Faelle), `OpenWebUILogin.client.test.ts` (Enter) |
| 8 | `resolveBaseURL`: nur eigene Schluessel (gemeinsame Hilfsfunktion mit `istProxyURL`, ohne `Object.hasOwn`); `wordai.hekanet.de` raus | L | erledigt | `0880f9f` | `useOpenWebUIInstance.test.ts` (`constructor`, `toString`, `__proto__`, `hasOwnProperty`; Map ohne wordai) |
| 9 | `useSettingForm`: kein neuer `watch` je Aufruf (keep-alive-Leck) | L | erledigt | `a6e7f4f` | `HomePage.keepAlive.client.test.ts` (Effekte nach 4 Aktivierungen konstant, vorher 10 statt 6; Abmelden leert Token der Kopie) |
| 10 | Abmelden entfernt auch `openwebuiJWTToken` und v2-`jwtToken` | L | erledigt | `be3b0b5`, `6bd5913` | `openwebuiAuth.test.ts` (Altschluessel weg, v2-jwtToken leer, Rest bleibt; ohne v2-Objekt keins angelegt) |
| 11 | Manueller Token ohne Anmeldung: "Zugang manuell eingetragen" + "Entfernen" | L | erledigt | `ed5b159` | `OpenWebUILogin.client.test.ts` |
| 12 | Dockerfile: `rm -f /etc/nginx/conf.d/default.conf` | L | erledigt | `03951fd` | `src/nginx.test.ts` (Dockerfile-Text); Container-Probe (Image-Build) fuer den Testbericht in Lauf B |
| 13 | Komponententests `OpenWebUILogin.vue` (URL-Watch, Enter, Abmelden, manueller Token) | L | erledigt | `ed5b159` | `src/components/OpenWebUILogin.client.test.ts` (11 Tests) |
| 14 | `wordSchreiben`: Zeitgrenze je Auftrag (60 s), Fehler an den Aufrufer, Kette laeuft weiter | W | erledigt | `c0a8147`, `2d1e81e` | `trackChanges.test.ts` "Zeitgrenze" (Fake-Timer, 3 Tests); `common.test.ts` (kein Klartext-Fallback nach Zeitueberschreitung) |
| 15 | `readComments`: nicht alle Kommentare laden (> 50) | W | erledigt | `f55965e` | `comment-tools.test.ts` (Laden mit `$top: 51` und nur 3 Eigenschaften; 3/50/60 Kommentare, `more`) |
| 16 | `addComment`: `searchText` > 255 Zeichen ablehnen | W | erledigt | `f55965e` | `comment-tools.test.ts` (256 abgelehnt ohne Word.run, 255 ok) |
| 17 | Fehler beim Einfuegen aus dem Chat dem Nutzer anzeigen | W | erledigt | `d5e1947`, `2d1e81e` | `src/api/common.test.ts` (5 Tests) |
| 18 | Mitautoren-Fenster waehrend TrackAll dokumentieren | W | erledigt | `853361f` | entfaellt (Doku `ARCHITECTURE_word-werkzeuge.md`) |
| 19 | Verlauf begrenzen (Nachrichten/Zeichen, aelteste zuerst) | W | erledigt | `e823b35` | `src/utils/chatMessages.test.ts` (7 Tests) |
| 20 | OWUI-Antworten ueber den Proxy: `X-Content-Type-Options nosniff`, `Referrer-Policy no-referrer` | L | erledigt | `03951fd` | `src/nginx.test.ts` (je location, Upstream-Header ausgeblendet) |
| - | `/simplify` ueber den Paket-Diff | - | erledigt | `6bd5913` | Suite unveraendert gruen |

Merge der Gruppe W: `bf0cb3a` (Branch `word-rest-w`, Worktree `~/laeufe/word-rest-a/wt-w`).

Rot-Nachweis (selbst, neue/geaenderte Testdateien auf `git archive 7e09039`): Gruppe L 33 rot, Gruppe W 12 rot.

Stand Ende Lauf A: lint gruen, build gruen, vitest offline 21 Dateien / 297 Tests gruen (Basis 18 / 241).

## Entscheidungen

- Proxy (1, 20): Die sechs Browser-Header werden in allen drei OWUI-locations geleert; damit ist der Proxy fuer OWUI
  ein API-Client und signin liefert auch ab 0.14.2 ein Token. Upstream-`X-Content-Type-Options`/`Referrer-Policy`
  per `proxy_hide_header` ausgeblendet (keine Doppel-Header). Die Wiederholung der Proxy-Bloecke (vorbestehend) ist
  geblieben; ein `include`-Snippet waere eine neue Datei im Image (in `/simplify` bewusst nicht gemacht). Nicht gegen
  eine laufende OWUI >= 0.14.2 geprueft: Rauchtest vor dem OWUI-Update (Doku).
- Schon gemeldete Fehler (3-5): eine Basisklasse `OwuiGemeldetError` (abgelaufen, 403, `OwuiZielAbgelehntError` fuer
  url/freigabe aus `pruefeOwuiZiel`); Aufrufstellen pruefen nur `istGemeldet`. `anmelden` wirft weiter
  `OwuiAnmeldeFehler` mit Code fuer die Maske.
- 401 verwirft weiterhin jedes Token, auch einen manuellen `sk-`-Key (Auftrag: "nur 401 = Sitzung abgelaufen").
- Manueller Token (11): Hinweis + "Entfernen" oben, Formular bleibt darunter (Anmeldung ersetzt das Token). Neue Prop
  `token` (= `settingForm.openwebuiAPIKey`), weil Eintippen unter "Erweitert" den Sitzungszaehler nicht erhoeht.
- Abmelden (10): `SettingsStorage.clearJwtToken()` ueber load/save (Schema), schreibt nur bei vorhandenem v2-Objekt mit
  Token.
- Zeitgrenze (14): 60 s ab Start des Auftrags (`WordSchreibZeitueberschreitung`). Der haengende `Word.run` kann
  weiterlaufen (Office.js hat keinen Abbruch). Darum faellt `insertFormattedResult` nach einer Zeitueberschreitung
  nicht auf Klartext zurueck (sonst Doppel-Einfuegung); bei Agent-Werkzeugen kann ein Wiederholen durch das Modell
  denselben Fall ausloesen (selten, dokumentiert).
- readComments (15): Begrenzen geht per `$top: 51`; `total` ist jetzt die Zahl der gelesenen Kommentare (max. 50),
  `more: true` zeigt weitere an.
- Verlauf (19): 40 Nachrichten / 60 000 Zeichen in `buildChatMessages` (einzige Stelle fuer Chat und Agent); neueste
  Nachricht bleibt immer, nach dem Kuerzen beginnt der Verlauf mit `human`. UI-Anzeige unveraendert.
- `/simplify` uebersprungen (notiert): gemeinsamer Fake-DOM-Helfer fuer die beiden Client-Tests, `withTimeout` aus
  `errorRecovery.ts` (raeumt seinen Timer nicht auf), URL-Normalisierungs-Helfer (vorbestehend), 255-Zeichen-Grenze
  auch in den anderen Suchwerkzeugen (ausserhalb des Auftrags).

## Fuer Lauf B

- Security-Review ueber `origin/main..word-rest`, Testbericht (inkl. Container-Probe Punkt 12: Image ohne
  `default.conf`, nicht gerendertes Template startet ohne Server-Block), `jk-uebergabe ablegen word-rest`.
- Die `keepAlive`-Client-Tests laufen unter Last (parallele Container) gelegentlich in den 5-s-Timeout; einzeln gruen.

## Lauf B (19.12.2026)

- Security-Review (opus, unabhaengig) ueber `origin/main..word-rest` (`ad0bb3f`): `docs/word-rest/security-review.md`,
  0 hoch, 2 mittel, 6 niedrig.
- M1 behoben `bb91ddf`: `SettingsStorage.save` schreibt `openwebui.jwtToken` immer als `''` (das `useSettings`-Singleton
  schrieb das alte Token nach dem Abmelden zurueck). Tests `storage.test.ts` (2), `openwebuiAuth.test.ts` (1, echter
  `useSettings` + `abmelden` + Fake-Timer); Rot-Nachweis auf `git archive ad0bb3f`: 3 rot.
- M2 behoben `2b860d1`: `wordSchreiben` gibt die Kette erst nach dem echten Ende des `Word.run` frei; nach
  Zeitueberschreitung werden neue und wartende Auftraege mit `WordSchreibenBlockiert` abgelehnt; Meldungen
  `insertUnclear`/`wordWriteBusy` (de/en/zh-cn), kein Klartext-Fallback. Tests `trackChanges.test.ts` (4 neu, 1 neu
  gefasst), `common.test.ts` (3 neu, 1 angepasst); Rot-Nachweis auf `git archive ad0bb3f`: 8 rot.
- Niedrig nur notiert (ARCH-Doku): L1 Altschluessel `word-gpt-plus-settings-v2`, L2 eigener Ursprung fuer jeden Pfad
  freigegeben, L3 Direkt ab 0.14.2 403 statt `keinToken`, L4 URL-Eingabe nicht entprellt (Toasts), L5 `readComments`
  laedt Antworten/Ankertext voll, L6 keine CSP an den OWUI-locations.
- Container-Probe Punkt 12 (nginx-Stufe des Dockerfiles, Platzhalter-`dist`): `conf.d` leer; normaler Start rendert das
  Template (CSP, `nginx -t` ok); Start ohne Entrypoint: kein server-Block, Port 80 "Connection refused";
  `--read-only`: envsh Exit 1, nginx startet nicht.
- Kein zweiter Review-Durchgang (Auftrag).
