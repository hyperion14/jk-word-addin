#!/bin/bash
# Installiert oder entfernt das Word-Add-in fuer den angemeldeten Benutzer (ohne Administratorrechte).
# Aufruf ueber Installieren.command / Entfernen.command. Muss unter bash 3.2 mit den BSD-Werkzeugen von macOS laufen.
# Doku: docs/ARCHITECTURE_installer.md. Exitcodes: 0 = fertig, 2 = Fehler.
set -u

manifest=$(dirname "$0")/manifest.xml
container=$HOME/Library/Containers/com.microsoft.Word
dokumente=$container/Data/Documents
wef=$dokumente/wef

fehler() {
  printf '\nFEHLER: %s\n' "$1"
  exit 2
}

# $1 = Meldung des gescheiterten Befehls (LC_ALL=C). Sperrt macOS den Ordner ("Daten anderer Apps"), lautet sie
# "Operation not permitted"; "Permission denied" sind dagegen gewoehnliche Dateirechte, da hilft der Rat nicht.
gescheitert() {
  case $1 in
    *'Operation not permitted'*) ;;
    *) fehler "Das hat nicht geklappt. Bitte diese Meldung an die IT geben:
$1" ;;
  esac
  fehler 'macOS verweigert den Zugriff auf den Ordner von Word.
Bitte erneut starten und die Frage, ob "Terminal" auf Daten anderer Apps zugreifen darf, mit "Erlauben" beantworten.
Kommt keine Frage: Systemeinstellungen > Datenschutz & Sicherheit > "Dateien und Ordner" > Terminal.
Hilft das nicht: Manifest von Hand in Word hochladen, siehe LIESMICH-macOS.txt.'
}

# Prueft den Word-Ordner: 0 = nutzbar, 1 = fehlt. Bei verweigertem Zugriff Abbruch. "test -d" allein reicht nicht: ohne
# Zugriffsrecht meldet es ebenfalls "gibt es nicht".
word_ordner() {
  [ -d "$container" ] || return 1
  local meldung
  meldung=$(LC_ALL=C ls "$dokumente" 2>&1 >/dev/null) && return 0
  case $meldung in *'No such file'*) return 1 ;; esac
  gescheitert "$meldung"
}

word_hinweis() {
  if pgrep -x 'Microsoft Word' >/dev/null 2>&1; then
    printf '\nWord ist gerade geöffnet. Bitte Dokumente speichern, Word ganz beenden (Cmd+Q) und neu starten.\n'
  fi
}

# -q: ~/.curlrc nicht lesen, dort koennte die Zertifikatspruefung abgeschaltet sein.
server_erreichbar() {
  local muster='^https://[A-Za-z0-9.:-]+/'
  [[ $1 =~ $muster ]] || return 1
  curl -q --silent --fail --head --connect-timeout 5 --max-time 10 --proto '=https' \
    --user-agent jk-word-addin-installer --output /dev/null "$1" 2>/dev/null
}

installieren() {
  word_ordner || fehler 'Der Ordner von Word fehlt. Bitte Word einmal starten, wieder beenden und dann erneut installieren.'
  local ergebnis='Installiert.' meldung adresse
  [ -e "$ziel" ] && ergebnis='Aktualisiert.'
  # Erst loeschen: cp schriebe sonst durch einen Verweis hindurch (Entwickler-Werkzeuge verlinken dort ihre Arbeitskopie).
  meldung=$({ LC_ALL=C mkdir -p "$wef" && LC_ALL=C rm -f "$ziel" && LC_ALL=C cp "$manifest" "$ziel"; } 2>&1) || gescheitert "$meldung"
  echo "$ergebnis"

  adresse=$(sed -n 's/.*<SourceLocation DefaultValue="\([^"]*\)".*/\1/p' "$manifest")
  echo 'Prüfe die Verbindung zum Server des Add-ins ...'
  if ! server_erreichbar "$adresse"; then
    printf '\nWARNUNG: Der Server des Add-ins antwortet nicht: %s\n' "$adresse"
    echo 'Das Add-in ist eingetragen, funktioniert aber erst mit Verbindung dorthin.'
  fi
  word_hinweis
  cat <<'ENDE'

So geht es weiter:
  1. Word neu starten und ein Dokument öffnen.
  2. Im Reiter "Start" rechts auf "OI & Mistral" klicken.
     Fehlt der Button: Start > Add-Ins, dort "OI & Mistral" wählen.
  3. Im Add-in auf das Zahnrad klicken, dann auf den Tab "API". Anbieter "Open WebUI" wählen,
     als Open-WebUI-URL https://chat.hekanet.de eintragen und mit E-Mail und Passwort anmelden.
  4. Im selben Tab ein Modell wählen.
ENDE
}

entfernen() {
  if ! word_ordner || { [ ! -e "$ziel" ] && [ ! -L "$ziel" ]; }; then
    echo 'Das Add-in ist nicht installiert, es gibt nichts zu entfernen.'
    return
  fi
  local meldung datei andere=''
  meldung=$(LC_ALL=C rm -f "$ziel" 2>&1) || gescheitert "$meldung"
  echo 'Entfernt.'
  echo 'Bitte Word neu starten. Ist der Button dann noch da: LIESMICH-macOS.txt, Abschnitt ENTFERNEN.'

  for datei in "$wef"/*.xml; do
    [ -e "$datei" ] || continue
    datei=${datei##*/}
    andere="$andere  ${datei//[[:cntrl:]]/?}"$'\n' # Steuerzeichen im Namen nicht ans Terminal geben
  done
  if [ -n "$andere" ]; then
    printf '\nHINWEIS: Es liegen weitere Add-ins in diesem Ordner, sie bleiben unverändert:\n%s' "$andere"
    cat <<'ENDE'
Microsoft warnt: Werden einzelne Manifeste gelöscht, können alle Add-ins aufhören zu laden. Passiert das, den Ordner
~/Library/Containers/com.microsoft.Word/Data/Documents/wef ganz leeren und die übrigen Add-ins neu installieren.
ENDE
  fi
  word_hinweis
}

[ -f "$manifest" ] || fehler 'Neben dem Skript fehlt manifest.xml. Bitte die ZIP-Datei erst entpacken (Doppelklick), dann erneut starten.'
id=$(sed -n 's/.*<Id>\(.*\)<\/Id>.*/\1/p' "$manifest")
guid='^[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$'
[[ $id =~ $guid ]] || fehler 'Das Manifest enthält keine gültige Add-in-Id. Bitte die ZIP-Datei neu herunterladen und entpacken.'
ziel=$wef/$id.manifest.xml

case ${1:-} in
  Installieren) installieren ;;
  Entfernen) entfernen ;;
  *) fehler 'Aufruf: jk-word-addin.sh Installieren|Entfernen' ;;
esac
