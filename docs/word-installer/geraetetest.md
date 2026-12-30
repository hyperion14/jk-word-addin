# Geraetetest word-installer

Was die Tests nicht zeigen koennen: echte Registry, Word, SmartScreen, Gatekeeper. Pakete mit `installer/paket-bauen.sh`
bauen und **per Browser herunterladen** (nur dann greifen die Herkunftssperren). Ergebnis je Zeile eintragen.

## Windows 11 (einmal x64, einmal ARM64)

| Nr. | Schritt | Erwartet | x64 | ARM64 |
|---|---|---|---|---|
| 1 | `Installieren.cmd` direkt aus der ungeoeffneten ZIP-Datei starten | Hinweis "ZIP-Datei erst entpacken" | | |
| 2 | Entpacken in einen Ordner mit Leerzeichen, Umlaut, `&`, `'`, `!`, dann doppelt anklicken | Windows-Warnung laesst sich wie im LIESMICH bestaetigen; "Installiert." mit richtigen Umlauten; keine Administrator-Abfrage | | |
| 3 | `reg query HKCU\SOFTWARE\Microsoft\Office\16.0\Wef\Developer` | genau ein Wert mit der Add-in-Id, `REG_SZ`, voller Pfad; andere Werte unveraendert | | |
| 4 | Word neu starten | Button "OI & Mistral" im Reiter Start? Von selbst oder erst ueber Start > Add-Ins? **notieren** | | |
| 5 | Anmelden mit `https://chat.hekanet.de` | Seitenbereich laedt, Anmeldung geht | | |
| 6 | Erneut installieren, einmal mit offenem Word | "Aktualisiert.", Hinweis auf Neustart, Word bleibt offen, ein Eintrag | | |
| 7 | Ohne Netz installieren | Warnung, trotzdem installiert | | |
| 8 | `Entfernen.cmd`, Word neu starten | Wert und `%LOCALAPPDATA%\jk-word-addin` weg, Button weg | | |
| 9 | Vorher von Hand hochgeladenes Add-in, dann installieren und entfernen | doppelter Button? **notieren** | | |
| 10 | `installer/tests/windows.test.ps1` aus dem Repo mit `powershell.exe -ExecutionPolicy Bypass -File` (Windows PowerShell 5.1) | `fehlgeschlagen=0` | | |
| 11 | "Mein Add-In hochladen" in Word suchen | gibt es den Weg in dieser Word-Version? **notieren** | | |
| 12 | Rechner, auf dem `release/instant-use/manifest.xml` (Ursprungsprojekt, andere Id und anderer Server) von Hand hochgeladen ist | zwei getrennte Buttons, unserer laedt `wordai.hekanet.de` | | |
| 13 | Falls vorhanden: Geraet mit Gruppenrichtlinie fuer Skripte bzw. intelligenter App-Steuerung | verstaendliche Meldung, Upload von Hand geht | | |

## macOS (aktuelle Version, Apple Silicon)

| Nr. | Schritt | Erwartet | Ergebnis |
|---|---|---|---|
| 1 | ZIP per Doppelklick entpacken, `Installieren.command` doppelt anklicken | Gatekeeper blockiert; "Dennoch oeffnen" fuehrt weiter; das Skript ist ausfuehrbar | |
| 2 | Abfrage "Daten anderer Apps": einmal ablehnen | Meldung mit dem Weg; "Operation not permitted" richtig erkannt, stimmt der genannte Ort in den Systemeinstellungen? **notieren** | |
| 3 | Abfrage erlauben | "Installiert.", Umlaute richtig, Fenster wartet auf Tastendruck | |
| 4 | Word neu starten | Button im Reiter Start? Von selbst oder erst ueber Start > Add-Ins? **notieren** | |
| 5 | Erneut installieren, einmal mit offenem Word | "Aktualisiert.", Hinweis auf Neustart, Word bleibt offen | |
| 6 | Zweites Manifest in `wef`, dann `Entfernen.command` | nur die eigene Datei weg, Warnung erscheint; laedt das andere Add-in noch? **notieren** | |
| 7 | Mac bzw. Benutzer ohne gestartetes Word | "Bitte Word einmal starten", kein Container angelegt | |
| 8 | Paket in "Downloads", Frage nach diesem Ordner ablehnen | Hinweis auf den Zugriff, nicht "ZIP neu herunterladen" | |
| 9 | Nach `Entfernen.command` Word neu starten | Button weg? **notieren** | |
| 10 | Benutzer ohne Administratorrechte: "Dennoch oeffnen" | verlangt macOS ein Administrator-Passwort? **notieren** | |
| 11 | "Mein Add-In hochladen" in Word suchen | gibt es den Weg in dieser Word-Version? **notieren** | |
