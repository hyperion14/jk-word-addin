#!/bin/bash
# Starter: Doppelklick im Finder. Die Arbeit macht jk-word-addin.sh.
ordner=$(dirname "$0")
if [ -f "$ordner/jk-word-addin.sh" ] && ! cat "$ordner/jk-word-addin.sh" "$ordner/manifest.xml" >/dev/null 2>&1 &&
  [ -f "$ordner/manifest.xml" ]; then
  # Liegt das Paket in Downloads, Schreibtisch oder Dokumente, fragt macOS auch dafuer nach dem Zugriff.
  echo 'FEHLER: Das Terminal kann den Ordner mit dem entpackten Paket nicht lesen.'
  echo 'Bitte den Ordner in den eigenen Benutzerordner verschieben und dort erneut starten.'
  echo 'Oder den Zugriff erlauben: Systemeinstellungen > Datenschutz & Sicherheit > "Dateien und Ordner" > Terminal.'
  rc=2
elif [ -f "$ordner/jk-word-addin.sh" ]; then
  /bin/bash "$ordner/jk-word-addin.sh" Installieren
  rc=$?
else
  echo 'FEHLER: Neben diesem Programm fehlen Dateien. Bitte die ZIP-Datei erst entpacken (Doppelklick), dann erneut starten.'
  rc=2
fi
echo
read -r -n 1 -s -p 'Zum Schließen eine Taste drücken.' || true
echo
exit "$rc"
