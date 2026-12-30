# Installiert oder entfernt das Word-Add-in fuer den angemeldeten Benutzer (ohne Administratorrechte).
# Aufruf ueber Installieren.cmd / Entfernen.cmd. Muss unter Windows PowerShell 5.1 laufen. Doku: docs/ARCHITECTURE_installer.md
# Exitcodes: 0 = fertig, 2 = Fehler (hier schon erklaert). 1 bleibt frei: das meldet PowerShell selbst, wenn es das Skript
# nicht ausfuehren darf; die Starter erklaeren dann die Gruppenrichtlinie.
param(
    [Parameter(Mandatory = $true)][ValidateSet('Installieren', 'Entfernen')][string]$Aktion
)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

# Dort traegt auch Microsofts office-addin-dev-settings (registerAddIn) Add-ins ein: Name = Add-in-Id, Daten = Manifestpfad.
$schluessel = 'HKCU:\SOFTWARE\Microsoft\Office\16.0\Wef\Developer'

function Read-Manifest([string]$Pfad) {
    if (-not (Test-Path -LiteralPath $Pfad)) {
        throw 'Neben dem Skript fehlt manifest.xml. Bitte die ZIP-Datei erst entpacken (Rechtsklick, "Alle extrahieren").'
    }
    $text = Get-Content -LiteralPath $Pfad -Raw -Encoding UTF8 # Lesefehler im Wortlaut, nicht als "beschädigt"
    try {
        $xml = New-Object System.Xml.XmlDocument
        $xml.XmlResolver = $null
        $xml.LoadXml($text)
    }
    catch { throw 'Das Manifest ist beschädigt. Bitte die ZIP-Datei neu herunterladen und entpacken.' }
    # [string]: mehrere Id-Elemente werden zu einem Text mit Leerzeichen und fallen durch das Muster.
    $id = [string]$xml.OfficeApp.Id
    if ($id -notmatch '\A[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}\z') {
        throw 'Das Manifest enthält keine gültige Add-in-Id. Bitte die ZIP-Datei neu herunterladen und entpacken.'
    }
    return @{ Id = $id; Adresse = [string]$xml.OfficeApp.DefaultSettings.SourceLocation.DefaultValue }
}

function Test-Eintrag([string]$Id) {
    return $null -ne (Get-ItemProperty -LiteralPath $schluessel -Name $Id -ErrorAction SilentlyContinue)
}

function Test-Server([string]$Adresse) {
    if ($Adresse -notmatch '\Ahttps://[A-Za-z0-9.:-]+/') { return $false }
    try {
        $anfrage = @{ Uri = $Adresse; Method = 'Head'; TimeoutSec = 10; UserAgent = 'jk-word-addin-installer' }
        Invoke-WebRequest @anfrage -MaximumRedirection 0 -UseBasicParsing | Out-Null
        return $true
    }
    catch { return $false }
}

function Write-WordHinweis {
    if (Get-Process -Name WINWORD -ErrorAction SilentlyContinue) {
        Write-Host ''
        Write-Host 'Word ist gerade geöffnet. Bitte Dokumente speichern, Word ganz schließen und neu starten.' -ForegroundColor Yellow
    }
}

function Install-AddIn($Manifest) {
    $schonDa = Test-Eintrag $Manifest.Id
    if (-not (Test-Path -LiteralPath $ordner)) { New-Item -Path $ordner -ItemType Directory -Force | Out-Null }
    Copy-Item -LiteralPath $quelle -Destination $ziel -Force
    # Nur anlegen, wenn der Schluessel fehlt: New-Item -Force wuerde die Werte anderer Add-ins loeschen.
    if (-not (Test-Path -LiteralPath $schluessel)) { New-Item -Path $schluessel -Force | Out-Null }
    New-ItemProperty -LiteralPath $schluessel -Name $Manifest.Id -Value $ziel -PropertyType String -Force | Out-Null

    Write-Host $(if ($schonDa) { 'Aktualisiert.' } else { 'Installiert.' }) -ForegroundColor Green
    Write-Host 'Prüfe die Verbindung zum Server des Add-ins ...'
    if (-not (Test-Server $Manifest.Adresse)) {
        Write-Host ''
        Write-Host "WARNUNG: Der Server des Add-ins antwortet nicht: $($Manifest.Adresse)" -ForegroundColor Yellow
        Write-Host 'Das Add-in ist eingetragen, funktioniert aber erst mit Verbindung dorthin.' -ForegroundColor Yellow
    }
    Write-WordHinweis
    Write-Host ''
    Write-Host 'So geht es weiter:'
    Write-Host '  1. Word neu starten und ein Dokument öffnen.'
    Write-Host '  2. Im Reiter "Start" rechts auf "OI & Mistral" klicken.'
    Write-Host '     Fehlt der Button: Start > Add-Ins, dort "OI & Mistral" wählen.'
    Write-Host '  3. Im Add-in auf das Zahnrad klicken, dann auf den Tab "API". Anbieter "Open WebUI" wählen,'
    Write-Host '     als Open-WebUI-URL https://chat.hekanet.de eintragen und mit E-Mail und Passwort anmelden.'
    Write-Host '  4. Im selben Tab ein Modell wählen.'
}

function Uninstall-AddIn($Manifest) {
    $unterschluessel = "$schluessel\$($Manifest.Id)"
    $eintrag = Test-Eintrag $Manifest.Id
    if (-not ($eintrag -or (Test-Path -LiteralPath $unterschluessel) -or (Test-Path -LiteralPath $ordner))) {
        Write-Host 'Das Add-in ist nicht installiert, es gibt nichts zu entfernen.'
        return
    }
    if ($eintrag) { Remove-ItemProperty -LiteralPath $schluessel -Name $Manifest.Id }
    if (Test-Path -LiteralPath $unterschluessel) { Remove-Item -LiteralPath $unterschluessel -Recurse }
    if (Test-Path -LiteralPath $ziel) { Remove-Item -LiteralPath $ziel -Force }
    if (Test-Path -LiteralPath $ordner) {
        if (Get-ChildItem -LiteralPath $ordner -Force) { Write-Host "Im Ordner liegen fremde Dateien, er bleibt stehen: $ordner" }
        else { Remove-Item -LiteralPath $ordner -Force }
    }
    Write-Host 'Entfernt.' -ForegroundColor Green
    Write-Host 'Bitte Word neu starten. Ist der Button dann noch da: LIESMICH-Windows.txt, Abschnitt ENTFERNEN.'
    Write-WordHinweis
}

try {
    if (-not $env:LOCALAPPDATA) { throw 'Der Benutzerordner (LOCALAPPDATA) ist nicht bekannt.' }
    $quelle = Join-Path $PSScriptRoot 'manifest.xml'
    $ordner = Join-Path $env:LOCALAPPDATA 'jk-word-addin'
    $ziel = Join-Path $ordner 'manifest.xml'
    $manifest = Read-Manifest $quelle
    if ($Aktion -eq 'Installieren') { Install-AddIn $manifest } else { Uninstall-AddIn $manifest }
    exit 0
}
catch {
    Write-Host ''
    Write-Host "FEHLER: $($_.Exception.Message)" -ForegroundColor Red
    exit 2
}
