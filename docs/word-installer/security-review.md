# Security Review word-installer

- Umfang: `git diff origin/main..b783090` (Installationsskripte Windows und macOS, Paketbau, Anleitungen, Tests). Die danach
  geaenderten Zeilen (Aufraeumen und die Behebungen unten) wurden vom Bau selbst gegengelesen und getestet, nicht erneut
  unabhaengig geprueft.
- Methode: Security-Subagent (opus), Code gelesen, Proben unter `bash:3.2`, `pwsh` 7.4 und im Node-Container mit curl/openssl
  ohne Netz.
- Nicht ausgefuehrt: echtes `cmd.exe`, Windows PowerShell 5.1, echte Registry, macOS mit BSD-Werkzeugen. Aussagen dazu
  beruhen auf Lesen; offen in `geraetetest.md`.

## Zusammenfassung

| Stufe | Anzahl | IDs |
|---|---|---|
| hoch | 0 | - |
| mittel | 0 | - |
| niedrig | 6 | L1-L6, alle behoben |

## Funde

| ID | Fund | Behebung |
|---|---|---|
| L1 | Bei gewoehnlichen Rechtefehlern riet das macOS-Skript bis zum Festplattenvollzugriff fuer Terminal (hilft dort nicht, oeffnet dauerhaft zu viel) | Rat nur bei "Operation not permitted"; Festplattenvollzugriff gestrichen, Ausweg ist der Upload von Hand |
| L2 | `paket-bauen.sh` nahm alles aus dem Quellordner mit (Editor-Sicherung, Inhalt eines Symlinks) | feste Dateiliste je Paket |
| L3 | `SHA256SUMS` listete auch fremde alte ZIPs; ein exportiertes `CDPATH` brach den Bau | beide Namen ausgeschrieben, `unset CDPATH` |
| L4 | Steuerzeichen aus fremden Dateinamen in `wef` gingen roh ins Terminal | durch `?` ersetzt |
| L5 | Anleitungen sagten nicht, wie man die Herkunft der ZIP-Datei prueft | Pruefsumme auf getrenntem Weg, Befehle zum Vergleichen |
| L6 | `Invoke-WebRequest` folgt Umleitungen, "nur https" galt nur fuer die erste Anfrage (vermutet) | `-MaximumRedirection 0`; curl folgt ohne `-L` ohnehin nicht |

L1-L4 und L6 haben Regressionstests, die vor der Behebung rot waren.

## Geprueft ohne Befund

- **Einschleusung ueber Ordnernamen:** bash und `pwsh -File` mit `$(...)`, Backticks, Anfuehrungszeichen, `;`, `&`, `|`, `!`,
  `%PATH%`: kein Befehl lief. cmd nur gelesen: alle Pfade in Anfuehrungszeichen, verzoegerte Expansion aus.
- **Untergeschobene Programme:** `powershell.exe` mit vollem Pfad, `-NoProfile`; Modul im Skriptordner wird nicht geladen.
- **Id aus dem Manifest:** nur ein GUID wird Dateiname, Wertname und Schluesselname.
- **Loeschen:** nur eigene Datei, eigener Wert, eigener Unterschluessel; der Ordner nur, wenn er leer ist.
- **Registry:** `New-Item -Force` nur, wenn der Schluessel fehlt; fremde Werte bleiben.
- **Zertifikat und Daten:** selbst signiertes Zertifikat fuehrt trotz `insecure` in `~/.curlrc` zur Warnung, der Server sieht
  keine Anfrage. Uebertragen werden nur HEAD, Host und feste Kennung.
- **Schutzfunktionen:** `Bypass` nur je Prozess, Gruppenrichtlinie geht vor; kein `xattr`, `spctl`, `Unblock-File`, `sudo`.

Restrisiko: Die Skripte sind nicht signiert. Wer die ZIP-Datei auf dem Weg zum Anwender austauscht, fuehrt eigenen Code aus;
dagegen hilft nur ein vertrauenswuerdiger Verteilweg oder das Microsoft 365 Admin Center.
