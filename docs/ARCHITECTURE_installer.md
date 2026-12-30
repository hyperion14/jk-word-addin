# ARCHITECTURE: Installationsprogramm (Windows und macOS)

IST-Stand Paket word-installer (30.12.2026). Verlauf: `docs/word-installer/ledger.md`, Security-Review
`docs/word-installer/security-review.md`, offene Pruefungen am Geraet `docs/word-installer/geraetetest.md`.

## Zweck

Das Add-in ist eine Web-App (`https://wordai.hekanet.de`). Installiert wird nur das Manifest, fuer den angemeldeten
Benutzer, ohne Administratorrechte. Darum Skripte statt Binaerdatei: nichts haengt an x64 oder ARM.

Microsoft nennt diesen Weg "Sideloading" und sieht ihn zum Testen vor. Fuer alle Benutzer einer Organisation ist das
Microsoft 365 Admin Center der vorgesehene Weg. Ob der Button nach dem Neustart von Word von selbst im Reiter Start
erscheint, ist am echten Geraet noch nicht geprueft; die Skripte nennen deshalb auch Start > Add-Ins.

## Aufbau

| Datei | Aufgabe |
|---|---|
| `installer/windows/Installieren.cmd`, `Entfernen.cmd` | duenne Starter (ASCII, CRLF), unterscheiden sich nur in `-Aktion` |
| `installer/windows/jk-word-addin.ps1` | Logik; Windows PowerShell 5.1, UTF-8 mit BOM |
| `installer/macos/Installieren.command`, `Entfernen.command` | duenne Starter, ausfuehrbar |
| `installer/macos/jk-word-addin.sh` | Logik; bash 3.2, BSD-Werkzeuge |
| `installer/LIESMICH-*.txt` | Kurzanleitung im Paket |
| `installer/paket-bauen.sh` | baut `dist-installer/jk-word-addin-{windows,macos}.zip` und `SHA256SUMS` (braucht `zip`) |

Einzige Quelle des Manifests ist `manifest-docker-3100.xml`; `paket-bauen.sh` legt es als `manifest.xml` in beide ZIPs.
Add-in-Id und Serveradresse lesen die Skripte daraus. Die Id muss ein GUID sein, denn sie wird Dateiname, Wertname und
Schluesselname. **Die Id darf sich nie aendern**, sonst findet "Entfernen" aeltere Installationen nicht mehr.
Seit 30.12.2026 ist es eine eigene Id (vor der ersten Verteilung der Pakete vergeben, Owner). Die Manifeste unter
`release/` gehoeren zum Ursprungsprojekt und tragen weiter dessen Id `6b20e038-...`. Wer unser Manifest vor dem 30.12.2026 von
Hand hochgeladen hat, entfernt es einmal in Word, sonst erscheint der Button doppelt.

## Wohin installiert wird

- **Windows:** Kopie nach `%LOCALAPPDATA%\jk-word-addin\manifest.xml`, dazu in
  `HKCU\SOFTWARE\Microsoft\Office\16.0\Wef\Developer` eine Zeichenfolge (Name = Id, Daten = Manifestpfad), wie
  `registerAddIn` in Microsofts `office-addin-dev-settings` 4.0.1. Entfernen loescht diesen Wert, den Unterschluessel
  `<Id>` (Debug-Einstellungen des Add-ins), die Kopie und den dann leeren Ordner.
  Falle: `New-Item -Force` auf einem vorhandenen Registry-Schluessel leert ihn, darum nur anlegen, wenn er fehlt.
- **macOS:** `~/Library/Containers/com.microsoft.Word/Data/Documents/wef/<Id>.manifest.xml`. Den Container legt nur Word
  selbst an; fehlt er, bricht die Installation ab. Entfernen loescht nur diese Datei. Microsoft warnt, dass nach dem
  Loeschen einzelner Manifeste alle Add-ins aufhoeren koennen zu laden, und empfiehlt, den Cache ganz zu leeren. Liegen
  weitere Manifeste im Ordner, bleiben sie stehen und das Skript gibt die Warnung aus.

## Verhalten

- Exitcodes: 0 = fertig, 2 = Fehler, den das Skript selbst erklaert hat. Unter Windows bedeutet jeder andere Wert, dass
  PowerShell das Skript nicht ausgefuehrt hat (Gruppenrichtlinie); das erklaert der Starter.
- Erneut installieren ueberschreibt Kopie und Eintrag. Entfernen ohne Installation ist kein Fehler.
- macOS: "Operation not permitted" heisst, macOS sperrt den Word-Ordner ("Daten anderer Apps"); nur dann nennt das Skript
  den Weg in die Systemeinstellungen. Alles andere, auch "Permission denied", kommt im Wortlaut.
- Word wird nie beendet, es gibt nur einen Hinweis.
- Die Serverpruefung ist eine HEAD-Anfrage an die `SourceLocation`, nur `https`, mit Zertifikatspruefung, 10 s Grenze und
  der Kennung `jk-word-addin-installer`, ohne Umleitungen zu folgen. Ein Fehler ist nur eine Warnung. curl liest `~/.curlrc` nicht (`-q`).

## Sicherheitsgrenzen

- `-ExecutionPolicy Bypass` gilt nur fuer den einen Prozess; eine Gruppenrichtlinie geht vor und wird nicht umgangen.
- Kein `xattr`, `spctl`, `Unblock-File`: Gatekeeper und SmartScreen bleiben in Kraft, die LIESMICH-Dateien erklaeren den
  Weg des Betriebssystems. Die Skripte sind nicht signiert; `SHA256SUMS` hilft nur, wenn es auf einem anderen Weg kommt.
- Ins Paket kommt eine feste Dateiliste, keine Reste aus dem Quellordner.
- Nichts wird nachgeladen. `src/installer.test.ts` verbietet die entsprechenden Befehle.

## Tests

- `src/installer.test.ts` (in `npm test`): fuehrt die macOS-Skripte mit `HOME` auf einem Wegwerf-Verzeichnis aus (curl und
  pgrep als Attrappen), baut und entpackt die ZIPs, prueft die Starter statisch. Ohne `zip`, `pwsh`, `openssl`, als root
  oder bei gesperrtem 127.0.0.1 ueberspringen sich die betroffenen Tests.
- `installer/tests/windows.test.ps1`: fuehrt das unveraenderte PowerShell-Skript aus, Registry, Prozessliste und Netz sind
  auf Cmdlet-Ebene ersetzt. Aufruf im Container steht im Dateikopf.
- Nur am Geraet pruefbar: `docs/word-installer/geraetetest.md`.
