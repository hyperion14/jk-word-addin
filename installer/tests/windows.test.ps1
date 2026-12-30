# Tests fuer installer/windows/jk-word-addin.ps1. Laeuft unter pwsh auch ohne Windows, zum Beispiel:
#   docker run --rm --network none -v "$PWD":/repo:ro mcr.microsoft.com/powershell pwsh -NoProfile -File /repo/installer/tests/windows.test.ps1
# Das ausgelieferte Skript laeuft unveraendert. Ersetzt sind nur die Cmdlets, die Registry, Prozesse oder Netz beruehren:
# Funktionen gehen in PowerShell den Cmdlets vor. Alles ausserhalb von HKCU: reichen sie an das echte Cmdlet weiter.
$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$manifestText = Get-Content -LiteralPath (Join-Path $repo 'manifest-docker-3100.xml') -Raw -Encoding UTF8
$id = [regex]::Match($manifestText, '<Id>([^<]+)</Id>').Groups[1].Value
$schluessel = 'HKCU:\SOFTWARE\Microsoft\Office\16.0\Wef\Developer'

# --- Attrappen -------------------------------------------------------------------------------------------------------
# $global:Registry: Schluesselpfad -> Hashtable Name -> @{ Typ; Daten }
function global:IstRegistry($Pfad) { "$Pfad" -like 'HKCU:*' }
function global:Test-Path {
    [CmdletBinding()] param([Parameter(Position = 0)][string]$Path, [string]$LiteralPath, [string]$PathType = 'Any')
    $p = if ($LiteralPath) { $LiteralPath } else { $Path }
    if (IstRegistry $p) { return $global:Registry.ContainsKey($p) }
    if ($LiteralPath) { Microsoft.PowerShell.Management\Test-Path -LiteralPath $LiteralPath -PathType $PathType }
    else { Microsoft.PowerShell.Management\Test-Path -Path $Path -PathType $PathType }
}
function global:New-Item {
    [CmdletBinding()] param([Parameter(Position = 0)][string]$Path, [string]$ItemType, [switch]$Force)
    if (-not (IstRegistry $Path)) { return Microsoft.PowerShell.Management\New-Item @PSBoundParameters }
    if ($global:RegistryGesperrt) { throw 'Der angeforderte Registrierungszugriff ist unzulaessig.' }
    # Wie in echt: -Force auf einem vorhandenen Schluessel leert ihn.
    $global:Registry[$Path] = @{}
}
function global:New-ItemProperty {
    [CmdletBinding()] param([string]$LiteralPath, [string]$Name, $Value, [string]$PropertyType, [switch]$Force)
    if (-not $global:Registry.ContainsKey($LiteralPath)) { throw "Schluessel fehlt: $LiteralPath" }
    if ($global:Registry[$LiteralPath].ContainsKey($Name) -and -not $Force) { throw "Wert existiert: $Name" }
    $global:Registry[$LiteralPath][$Name] = @{ Typ = $PropertyType; Daten = $Value }
}
function global:Get-ItemProperty {
    [CmdletBinding()] param([string]$LiteralPath, [string]$Name)
    if ($global:Registry.ContainsKey($LiteralPath) -and $global:Registry[$LiteralPath].ContainsKey($Name)) {
        return [pscustomobject]@{ $Name = $global:Registry[$LiteralPath][$Name].Daten }
    }
    Write-Error "Eigenschaft $Name fehlt"
}
function global:Remove-ItemProperty {
    [CmdletBinding()] param([string]$LiteralPath, [string]$Name)
    if (-not $global:Registry[$LiteralPath].ContainsKey($Name)) { throw "Eigenschaft $Name fehlt" }
    $global:Registry[$LiteralPath].Remove($Name)
}
function global:Remove-Item {
    [CmdletBinding()] param([string]$LiteralPath, [switch]$Recurse, [switch]$Force)
    if (-not (IstRegistry $LiteralPath)) { return Microsoft.PowerShell.Management\Remove-Item @PSBoundParameters }
    foreach ($k in @($global:Registry.Keys)) {
        if ($k -eq $LiteralPath -or $k.StartsWith("$LiteralPath\")) { $global:Registry.Remove($k) }
    }
}
function global:Get-Process {
    [CmdletBinding()] param([string]$Name)
    if ($Name -eq 'WINWORD' -and $global:WordLaeuft) { return [pscustomobject]@{ Name = 'WINWORD' } }
    Write-Error "Prozess $Name fehlt"
}
function global:Invoke-WebRequest {
    [CmdletBinding()] param([string]$Uri, [string]$Method, [int]$TimeoutSec, [string]$UserAgent, [int]$MaximumRedirection = 5, [switch]$UseBasicParsing)
    $global:Anfragen += , $PSBoundParameters
    if ($global:ServerFehler) { throw 'Es konnte keine Vertrauensstellung fuer den sicheren SSL/TLS-Kanal hergestellt werden.' }
}
function global:Write-Host { param([Parameter(Position = 0)]$Object, $ForegroundColor) $global:Ausgabe += "$Object`n" }

# --- Testgeruest -----------------------------------------------------------------------------------------------------
$script:ok = 0; $script:rot = 0
$tmp = Join-Path ([IO.Path]::GetTempPath()) "installer-$([guid]::NewGuid())"

function Vorbereiten {
    # Sonderzeichen in beiden Pfaden; [x] waere ohne -LiteralPath ein Platzhalter.
    $script:lauf = Join-Path $tmp ([guid]::NewGuid())
    $script:paket = Join-Path $lauf "Müller & Söhne's (neu)! [x] `$env"
    $env:LOCALAPPDATA = Join-Path $lauf "Jörg & Co's! [y]"
    [void][IO.Directory]::CreateDirectory($paket)
    [void][IO.Directory]::CreateDirectory($env:LOCALAPPDATA)
    [IO.File]::Copy((Join-Path $repo 'installer/windows/jk-word-addin.ps1'), (Join-Path $paket 'jk-word-addin.ps1'))
    ManifestSetzen $manifestText
    $script:ordner = Join-Path $env:LOCALAPPDATA 'jk-word-addin'
    $script:ziel = Join-Path $ordner 'manifest.xml'
    $global:Registry = @{}; $global:Anfragen = @()
    $global:RegistryGesperrt = $false; $global:WordLaeuft = $false; $global:ServerFehler = $false
}
function ManifestSetzen($text) { [IO.File]::WriteAllText((Join-Path $paket 'manifest.xml'), $text) }
function Starten($aktion) {
    $global:Ausgabe = ''; $global:LASTEXITCODE = -1
    & (Join-Path $paket 'jk-word-addin.ps1') -Aktion $aktion
    $script:rc = $LASTEXITCODE
}
function Gleich($ist, $soll, $was) { if ("$ist" -cne "$soll") { throw "${was}: '$ist' statt '$soll'" } }
function Wahr($bedingung, $was) { if (-not $bedingung) { throw "$was`n--- Ausgabe:`n$global:Ausgabe" } }
function Test($name, [scriptblock]$block) {
    try { Vorbereiten; & $block; $script:ok++; [Console]::WriteLine("ok    $name") }
    catch { $script:rot++; [Console]::WriteLine("ROT   $name`n      $_") }
}

# --- Tests -----------------------------------------------------------------------------------------------------------
Test 'Installieren kopiert das Manifest und traegt es als Zeichenfolge ein' {
    Starten 'Installieren'
    Gleich $rc 0 'Exitcode'
    Gleich ([IO.File]::ReadAllText($ziel)) $manifestText 'Manifest'
    Gleich ($Registry.Keys -join ',') $schluessel 'Schluessel'
    Gleich ($Registry[$schluessel].Keys -join ',') $id 'Wertname'
    Gleich $Registry[$schluessel][$id].Daten $ziel 'Daten'
    Gleich $Registry[$schluessel][$id].Typ 'String' 'Typ'
    Wahr ($Ausgabe -match 'Installiert\.') 'Erfolgsmeldung fehlt'
    Wahr ($Ausgabe.Contains('Start > Add-Ins') -and $Ausgabe.Contains('https://chat.hekanet.de') -and $Ausgabe.Contains('Tab "API"')) 'Naechste Schritte fehlen'
    Wahr ($Ausgabe -match 'Prüfe die Verbindung') 'Wartezeile fehlt'
    Wahr ($Ausgabe -notmatch 'WARNUNG|Word ist gerade') 'unerwarteter Hinweis'
}
Test 'Erneutes Installieren aktualisiert; fremde Werte und Schluessel bleiben' {
    $Registry[$schluessel] = @{ 'fremd' = @{ Typ = 'String'; Daten = 'C:\fremd.xml' } }
    $Registry["$schluessel\fremd"] = @{ 'UseDirectDebugger' = @{ Typ = 'DWord'; Daten = 1 } }
    Starten 'Installieren'
    ManifestSetzen $manifestText.Replace('<Version>2.0.1.0<', '<Version>2.0.2.0<')
    Starten 'Installieren'
    Gleich $rc 0 'Exitcode'
    Wahr ($Ausgabe -match 'Aktualisiert\.') 'Meldung Aktualisiert fehlt'
    Wahr ([IO.File]::ReadAllText($ziel).Contains('<Version>2.0.2.0<')) 'Manifest nicht aktualisiert'
    Gleich (($Registry[$schluessel].Keys | Sort-Object) -join ',') "$id,fremd" 'Werte'
    Gleich $Registry[$schluessel]['fremd'].Daten 'C:\fremd.xml' 'fremder Wert'
    Wahr $Registry.ContainsKey("$schluessel\fremd") 'fremder Unterschluessel weg'
}
Test 'Entfernen loescht nur den eigenen Wert, Unterschluessel und Ordner' {
    Starten 'Installieren'
    $Registry[$schluessel]['fremd'] = @{ Typ = 'String'; Daten = 'C:\fremd.xml' }
    $Registry["$schluessel\$id"] = @{}
    $Registry["$schluessel\$id\tiefer"] = @{}
    $Registry["$schluessel\fremd"] = @{}
    Starten 'Entfernen'
    Gleich $rc 0 'Exitcode'
    Wahr ($Ausgabe -match 'Entfernt\.') 'Meldung Entfernt fehlt'
    Gleich (($Registry.Keys | Sort-Object) -join ',') "$schluessel,$schluessel\fremd" 'Schluessel'
    Gleich ($Registry[$schluessel].Keys -join ',') 'fremd' 'Werte'
    Wahr (-not [IO.Directory]::Exists($ordner)) 'eigener Ordner noch da'
    Wahr ([IO.Directory]::Exists($env:LOCALAPPDATA)) 'LOCALAPPDATA weg'
}
Test 'Entfernen laesst fremde Dateien im eigenen Ordner stehen' {
    Starten 'Installieren'
    [IO.File]::WriteAllText((Join-Path $ordner 'notiz.txt'), 'x')
    Starten 'Entfernen'
    Gleich $rc 0 'Exitcode'
    Wahr (-not [IO.File]::Exists($ziel)) 'Manifest noch da'
    Wahr ([IO.File]::Exists((Join-Path $ordner 'notiz.txt'))) 'fremde Datei geloescht'
}
Test 'Entfernen ohne Installation ist kein Fehler' {
    Starten 'Entfernen'
    Gleich $rc 0 'Exitcode'
    Wahr ($Ausgabe -match 'nicht installiert') 'Meldung fehlt'
    Gleich $Registry.Count 0 'Registry'
}
Test 'Entfernen raeumt einen halben Stand auf (nur Registry-Wert)' {
    $Registry[$schluessel] = @{ $id = @{ Typ = 'String'; Daten = 'C:\weg.xml' } }
    Starten 'Entfernen'
    Gleich $rc 0 'Exitcode'
    Gleich $Registry[$schluessel].Count 0 'Werte'
    Wahr ($Ausgabe -match 'Entfernt\.') 'Meldung Entfernt fehlt'
}
Test 'Manifest fehlt: "ZIP-Datei erst entpacken"' {
    [IO.File]::Delete((Join-Path $paket 'manifest.xml'))
    foreach ($aktion in 'Installieren', 'Entfernen') {
        Starten $aktion
        Gleich $rc 2 'Exitcode'
        Wahr ($Ausgabe -match 'ZIP-Datei erst entpacken') 'Hinweis fehlt'
    }
    Gleich $Registry.Count 0 'Registry'
}
foreach ($fall in @(
        @('keine GUID', $manifestText.Replace($id, '..\..\boese')),
        @('GUID mit Zeilenumbruch', $manifestText.Replace($id, "$id`n")),
        @('ohne Id', ($manifestText -replace '<Id>.*</Id>', '')),
        @('zwei Ids', ($manifestText -replace '(<Id>.*</Id>)', '$1$1')),
        @('kein XML', 'kaputt'))) {
    Test "Ungueltiges Manifest ($($fall[0])): Abbruch, nichts wird geschrieben" {
        ManifestSetzen $fall[1]
        foreach ($aktion in 'Installieren', 'Entfernen') {
            Starten $aktion
            Gleich $rc 2 'Exitcode'
            Wahr ($Ausgabe -match 'Manifest') 'Meldung fehlt'
        }
        Gleich $Registry.Count 0 'Registry'
        Wahr (-not [IO.Directory]::Exists($ordner)) 'Ordner angelegt'
    }
}
Test 'Server wird aus dem Manifest gelesen, mit Zeitgrenze und neutraler Kennung' {
    Starten 'Installieren'
    Gleich $Anfragen.Count 1 'Anfragen'
    Gleich $Anfragen[0].Uri 'https://wordai.hekanet.de/index.html' 'Adresse'
    Gleich $Anfragen[0].Method 'Head' 'Methode'
    Wahr ($Anfragen[0].TimeoutSec -gt 0 -and $Anfragen[0].TimeoutSec -le 15) 'Zeitgrenze'
    Gleich $Anfragen[0].MaximumRedirection 0 'Umleitungen'
    Gleich $Anfragen[0].UserAgent 'jk-word-addin-installer' 'Kennung'
    Wahr $Anfragen[0].ContainsKey('UseBasicParsing') 'UseBasicParsing fehlt (5.1 braucht sonst den Internet Explorer)'
}
Test 'Server nicht erreichbar: nur Warnung' {
    $global:ServerFehler = $true
    Starten 'Installieren'
    Gleich $rc 0 'Exitcode'
    Wahr ($Ausgabe -match 'WARNUNG' -and $Ausgabe.Contains('https://wordai.hekanet.de')) 'Warnung fehlt'
    Wahr $Registry[$schluessel].ContainsKey($id) 'nicht installiert'
}
Test 'Adresse ohne https wird nicht angefragt' {
    ManifestSetzen $manifestText.Replace('https://wordai.hekanet.de/index.html', 'http://wordai.hekanet.de/index.html')
    Starten 'Installieren'
    Gleich $Anfragen.Count 0 'Anfragen'
    Wahr ($Ausgabe -match 'WARNUNG') 'Warnung fehlt'
}
Test 'Word laeuft: Hinweis auf Neustart' {
    $global:WordLaeuft = $true
    foreach ($aktion in 'Installieren', 'Entfernen') {
        Starten $aktion
        Gleich $rc 0 'Exitcode'
        Wahr ($Ausgabe -match 'Word ist gerade geöffnet') 'Hinweis fehlt'
    }
}
Test 'Registry gesperrt: verstaendliche Meldung, Exitcode 2' {
    $global:RegistryGesperrt = $true
    Starten 'Installieren'
    Gleich $rc 2 'Exitcode'
    Wahr ($Ausgabe -match 'FEHLER' -and $Ausgabe -match 'unzulaessig') 'Meldung fehlt'
}

if ([IO.Directory]::Exists($tmp)) { [IO.Directory]::Delete($tmp, $true) }
[Console]::WriteLine("windows.test.ps1 bestanden=$ok fehlgeschlagen=$rot")
exit [int]($rot -gt 0)
