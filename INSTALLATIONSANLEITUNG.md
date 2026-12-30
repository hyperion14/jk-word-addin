# Installationsanleitung - Word GPT Plus v2.0.1

## Voraussetzungen

| Was wird benoetigt | Details |
|-------------------|---------|
| **Microsoft Word** | Word 2016 oder neuer, Microsoft 365 oder Word Online |
| **Internetzugang** | Zugriff auf `https://wordai.hekanet.de` |
| **Zugang zu Open WebUI** | E-Mail und Passwort fuer https://chat.hekanet.de (alternativ ein API-Key) |

---

## Installation (Schritt fuer Schritt)

Fuer Word auf dem Rechner gibt es ein Installationspaket (Weg 1). Es braucht keine Administratorrechte und gilt nur fuer
den angemeldeten Benutzer. Geht das nicht, laedst du das Manifest von Hand hoch (Weg 2).

### Weg 1: Installationspaket

Du bekommst die ZIP-Datei von deiner IT (gebaut mit `installer/paket-bauen.sh`). Die Skripte sind nicht signiert: Starte
sie nur, wenn die Datei wirklich von dort kommt. Im Zweifel erfragst du die Pruefsumme (aus `SHA256SUMS`) bei der IT, nicht
aus derselben Mail oder Ablage wie die ZIP-Datei, und vergleichst sie: Windows `Get-FileHash <ZIP-Datei>` in PowerShell,
macOS `shasum -a 256 <ZIP-Datei>` im Terminal.

#### Windows 11 (x64 und ARM)

1. Rechtsklick auf `jk-word-addin-windows.zip` > **Alle extrahieren**. Nicht direkt aus der ZIP-Datei starten.
2. Im entpackten Ordner doppelt auf **Installieren** (`Installieren.cmd`) klicken, nicht "Als Administrator ausfuehren"
3. Meldet Windows "Der Computer wurde durch Windows geschuetzt": **Weitere Informationen** > **Trotzdem ausfuehren**.
   Blockiert die intelligente App-Steuerung oder eine Richtlinie den Start, nichts abschalten, sondern Weg 2 nehmen
4. **Word neu starten**, weiter mit "Plugin starten"

#### macOS

1. Word mindestens einmal gestartet haben, dann beenden
2. `jk-word-addin-macos.zip` doppelt anklicken, im entpackten Ordner doppelt auf `Installieren.command` klicken
3. Beim ersten Mal blockiert macOS das Skript. Meldung mit **Fertig** schliessen, dann **Systemeinstellungen** >
   **Datenschutz & Sicherheit** > bei `Installieren.command` auf **Dennoch oeffnen**
4. Fragt macOS, ob "Terminal" auf Daten anderer Apps zugreifen darf: **Erlauben** (das Manifest liegt im Ordner von Word).
   Ebenso bei der Frage nach "Downloads", wenn das Paket dort liegt
5. **Word neu starten**, weiter mit "Plugin starten"

#### Aktualisieren und Entfernen

- Aktualisieren: neue ZIP-Datei entpacken und erneut **Installieren** starten. Es entsteht kein doppelter Eintrag
- Entfernen: **Entfernen** (`Entfernen.cmd` bzw. `Entfernen.command`) starten, danach Word neu starten
- Hast du das Add-In frueher von Hand hochgeladen (Weg 2), entferne es vorher in Word unter **Meine Add-Ins**. Das
  Installationspaket kennt nur seinen eigenen Eintrag

> **Hinweis:** Microsoft nennt diesen Weg "Sideloading" und sieht ihn zum Testen vor. Fuer alle Benutzer einer Organisation
> ist das Microsoft 365 Admin Center der vorgesehene Weg (siehe unten).

### Weg 2: Manifest von Hand hochladen

Die Datei heisst im Installationspaket `manifest.xml`, im Repo `manifest-docker-3100.xml`.

#### Windows - Word Desktop

1. Oeffne **Microsoft Word**
2. Klicke oben im Menue auf den Reiter **Einfuegen**
3. Klicke auf **Meine Add-Ins** (oder **Add-Ins abrufen**; neuere Versionen: **Start** > **Add-Ins** > **Weitere Add-Ins**)
4. Klicke oben rechts auf **Mein Add-In hochladen**
5. Waehle die Manifest-Datei aus
6. Klicke auf **Hochladen**

> **Hinweis:** Falls Word eine Sicherheitswarnung anzeigt, liegt es daran, dass das Add-In von einer externen Quelle geladen wird. Das ist normal und kann bestaetigt werden.

#### Mac - Word Desktop

1. Oeffne **Word**
2. Gehe zu **Einfuegen** > **Add-Ins** > **Meine Add-Ins**
3. Klicke auf den Dropdown-Pfeil und waehle **Mein Add-In hochladen**
4. Waehle die Manifest-Datei und klicke auf **Hochladen**

### Plugin starten

1. Wechsle zum Reiter **Start** (Home)
2. Suche rechts in der Menueleiste die Gruppe **OI** mit dem Button **OI & Mistral**
3. Fehlt der Button: **Start** > **Add-Ins** und dort **OI & Mistral** waehlen
4. Der Seitenbereich oeffnet sich rechts

---

### Word Online (Office 365 im Browser)

1. Oeffne Word Online unter https://www.office.com
2. Oeffne ein beliebiges Dokument
3. Gehe zu **Einfuegen** > **Office-Add-Ins**
4. Klicke oben rechts auf **Mein Add-In hochladen**
5. Lade die `manifest-docker-3100.xml` hoch

---

### Organisation (fuer alle Benutzer gleichzeitig)

Ein Administrator kann das Plugin fuer alle Benutzer zentral bereitstellen:

1. Gehe zum Microsoft 365 Admin Center: https://admin.microsoft.com
2. Navigiere zu **Einstellungen** > **Integrierte Apps** > **Benutzerdefinierte Apps hochladen**
3. Waehle **Office-Add-In**
4. Lade die `manifest-docker-3100.xml` hoch
5. Weise das Add-In bestimmten Benutzern oder der gesamten Organisation zu
6. Die Benutzer sehen **OI & Mistral** automatisch in ihrer Word-Menueleiste

---

## Ersteinrichtung nach der Installation

### Schritt 1: Einstellungen oeffnen

1. Klicke auf **OI & Mistral** im Start-Reiter, um das Plugin zu oeffnen
2. Klicke auf das **Zahnrad-Symbol** (oben rechts im Plugin-Fenster)

### Schritt 2: Provider konfigurieren

1. Gehe zum Tab **Provider**
2. Waehle im Dropdown **API Provider** den Eintrag **openwebui**
3. Trage folgende Werte ein:

| Feld | Wert |
|------|------|
| **Open-WebUI URL** | `https://chat.hekanet.de` |
| **Plugin URL** | `https://wordai.hekanet.de` |

4. Die **Base URL** wird automatisch berechnet

### Schritt 3: Anmelden

1. Trage unter der Base URL deine **E-Mail** und dein **Passwort** fuer Open WebUI ein
2. Klicke auf **Anmelden**
3. Bei Erfolg steht dort **Angemeldet als <Name> (<E-Mail>)**, das Passwort-Feld ist wieder leer

Das Passwort wird nicht gespeichert. Das Plugin merkt sich nur das Anmelde-Token, das Open WebUI ausgibt. Laeuft es
ab, meldet das Plugin **"Sitzung abgelaufen, bitte neu anmelden"**; dann einfach erneut anmelden. **Abmelden** loescht
das Token im Plugin.

Erlaubt sind nur Adressen mit `https://` (fuer Entwickler zusaetzlich `http://localhost` und `http://127.0.0.1`).

#### Ausweg: API-Key unter "Erweitert"

Wenn die Anmeldung nicht geht (z. B. Zwei-Faktor-Anmeldung, nur SSO, Meldung "Die Instanz hat kein Token
ausgegeben"), klappe **Erweitert** auf und trage dort einen API-Key ein:

1. Oeffne https://chat.hekanet.de im Browser und melde dich an
2. Klicke unten links auf deinen **Avatar** > **Einstellungen**
3. Gehe zum Tab **Konto** (Account)
4. Scrolle zu **API-Schluessel** (API Keys)
5. Klicke auf **Neuen geheimen Schluessel erstellen**
6. Kopiere den Schluessel (beginnt mit `sk-...`)
7. Fuege ihn im Plugin unter **Erweitert** > **JWT Token** ein

### Variante 2: eigene Instanz (Direkt)

Das Plugin spricht bekannte Instanzen (z. B. `chat.hekanet.de`) ueber den eigenen Server an (Variante 1 "Proxy").
Eine andere Open-WebUI-Adresse ruft es direkt aus Word heraus auf, aber **nur, wenn der Betreiber des
Plugin-Servers sie in `CSP_CONNECT_SRC_EXTRA` eingetragen hat** (Schritt 1). Diese Variable ist zugleich die
Positivliste des Plugins: Ist eine Adresse dort nicht eingetragen, schickt das Plugin nichts dorthin (weder E-Mail und
Passwort noch Token oder Dokumenttext) und meldet **"Diese Open-WebUI-Instanz ist für die Direktverbindung nicht
freigegeben"**. Das gilt schon jetzt, obwohl die CSP noch Report-Only laeuft. Adressen mit Zugangsdaten
(`https://name@host`) lehnt das Plugin ab. Blockt die Open-WebUI-Seite per CORS, meldet das Plugin **"Instanz nicht
erreichbar oder nicht freigegeben (CSP/CORS)"**.

1. **Betreiber des Plugin-Servers:** Den Container mit der Umgebungsvariable `CSP_CONNECT_SRC_EXTRA` starten, z. B.
   `CSP_CONNECT_SRC_EXTRA="https://owui.example.org"` (mehrere Adressen mit Leerzeichen getrennt). Erlaubt sind nur
   einzelne `https://`-Adressen ohne `*` und ohne Pfad; bei einem ungueltigen Wert startet der Container nicht.
   Beim Start schreibt der Container daraus die Positivliste `/owui-direkt.json`, die das Plugin liest. Ohne die
   Variable (Standard) ist die Liste leer: nur die bekannten Instanzen ueber den eigenen Server (Variante 1).
2. **Betreiber der Open-WebUI-Instanz:** `CORS_ALLOW_ORIGIN` auf die Adresse des Plugins setzen, z. B.
   `CORS_ALLOW_ORIGIN=https://wordai.hekanet.de` (mehrere mit `;` getrennt, kein `*`), und die Anmeldung mit Passwort erlaubt
   lassen (`ENABLE_PASSWORD_AUTH`, Standard an).

Nur Instanzen freigeben, denen du vertraust: Alles, was an die Instanz geht, sieht deren Betreiber, und jede
freigegebene Adresse ist ein moeglicher Weg, auf dem Dokumenttext das Haus verlassen kann. Hinweis: Ab Open WebUI
0.14.2 gibt die Instanz bei der Anmeldung aus dem Browser kein Token mehr aus; dort bleibt nur der API-Key unter
**Erweitert**. Details: `docs/ARCHITECTURE_anmeldung.md`.

### Schritt 4: Modell auswaehlen

1. Gehe zurueck zu den Provider-Einstellungen
2. Klicke auf den **Aktualisieren**-Button neben dem Modell-Dropdown
3. Die verfuegbaren Modelle werden geladen
4. Waehle ein Modell aus, z.B.:
   - `mistral-large-latest` - Grosses Modell, beste Qualitaet
   - `mistral-small-latest` - Kleines Modell, schnell
   - `aktenknecht` - BHK-eigenes Modell mit Dateisuche und Websuche

### Schritt 5: Verbindung testen

1. Gehe zurueck zur Startseite (Pfeil zurueck)
2. Tippe eine Testnachricht ein, z.B.: *"Hallo, was ist ein Werkvertrag?"*
3. Klicke auf **Senden**
4. Du solltest eine Antwort erhalten, die in Echtzeit eingeblendet wird

---

## Fehlerbehebung bei der Installation

### Word zeigt "Dieses Add-In kann nicht geoeffnet werden"

- Stelle sicher, dass du Internetzugang zu `https://wordai.hekanet.de` hast
- Oeffne die URL im Browser - du solltest die Plugin-Oberflaeche sehen
- Starte Word neu und versuche es erneut

### Der "OI & Mistral" Button erscheint nicht

- Word ganz schliessen und neu starten, dann unter **Start** > **Add-Ins** nachsehen
- Pruefe ob das Add-In korrekt geladen wurde: **Einfuegen** > **Meine Add-Ins**
- Falls es dort aufgelistet ist, klicke darauf, um es erneut zu aktivieren
- Versuche den Add-In-Cache zu loeschen:
  - **Windows:** Loesche den Inhalt von `%LOCALAPPDATA%\Microsoft\Office\16.0\Wef\`
  - **Mac:** Leere `~/Library/Containers/com.microsoft.Word/Data/Documents/wef/` ganz (nicht nur einzelne Dateien). Dort
    liegen auch die Manifeste des Installationspakets: danach **Installieren** erneut starten
- Starte Word neu

### "Kein API-Schluessel" Fehler beim Senden

- Gehe in die Einstellungen > Provider
- Stelle sicher, dass **openwebui** als Provider ausgewaehlt ist
- Pruefe, ob dort **Angemeldet als ...** steht; sonst neu anmelden (Schritt 3)
- Mit API-Key: pruefe das Feld unter **Erweitert**

### Modelle werden nicht geladen

1. Klicke auf den **Aktualisieren**-Button neben dem Modell-Dropdown
2. Pruefe, ob die Base URL korrekt gesetzt ist
3. Pruefe die Open-WebUI URL (`https://chat.hekanet.de`)
4. Meldet das Plugin "Sitzung abgelaufen", melde dich neu an

### Plugin-Fenster bleibt weiss/leer

- Oeffne `https://wordai.hekanet.de` direkt im Browser, um zu pruefen, ob der Server erreichbar ist
- Falls nicht erreichbar: wende dich an den Administrator
- Falls erreichbar: loesche den Add-In-Cache (siehe oben) und starte Word neu

---

## Wie funktioniert das Plugin technisch?

```
Dein PC (Word)                         Server
+------------------+                 +------------------------+
|  Word Dokument   |                 |  wordai.hekanet.de     |
|                  |  laedt UI       |  (Plugin-Oberflaeche)  |
|  [OI & Mistral] -+---------------->|  HTML, CSS, JavaScript |
|  Seitenbereich   |                 +------------------------+
|                  |
|  Plugin-Code ----+----- API ------>  chat.hekanet.de
|                  |  (Nachrichten,   (Open WebUI + Mistral AI)
+------------------+   Modelle)
```

- **wordai.hekanet.de** liefert die Plugin-Oberflaeche (das, was du in Word siehst)
- **chat.hekanet.de** ist das KI-Backend, das die Nachrichten verarbeitet (gleiche Plattform wie der Chat im Browser)
- Deine Einstellungen werden lokal in Word gespeichert, nicht auf dem Server
