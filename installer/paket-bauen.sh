#!/usr/bin/env bash
# Baut die Installationspakete: jk-word-addin-windows.zip, jk-word-addin-macos.zip und SHA256SUMS.
#   installer/paket-bauen.sh [Zielordner]     (Standard: dist-installer/ im Repo)
# Das Manifest kommt immer frisch aus manifest-docker-3100.xml. Doku: docs/ARCHITECTURE_installer.md
set -euo pipefail
unset CDPATH

command -v zip >/dev/null || { echo 'paket-bauen: "zip" fehlt (apt install zip)' >&2; exit 1; }
repo=$(cd "$(dirname "$0")/.." && pwd)
ziel=${1:-$repo/dist-installer}
mkdir -p "$ziel"
ziel=$(cd "$ziel" && pwd)

# Ausgeliefert wird nur, was committet ist (ausserhalb eines Git-Checkouts entfaellt die Pruefung).
if stand=$(git -C "$repo" rev-parse HEAD 2>/dev/null); then
  if [[ -n $(git -C "$repo" status --porcelain -- installer manifest-docker-3100.xml) ]]; then
    echo 'paket-bauen: nicht committete Aenderungen an installer/ oder am Manifest' >&2
    exit 1
  fi
  echo "Stand: $stand"
fi

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

# Feste Dateiliste: Reste im Quellordner (Editor-Sicherungen, Verweise) duerfen nicht zu den Anwendern gelangen.
paket() { # <windows|macos> <LIESMICH-Datei> <Skript>...
  local ordner=$tmp/$1 zip=$ziel/jk-word-addin-$1.zip
  local quelle=$repo/installer/$1 liesmich=$2 datei
  mkdir "$ordner"
  for datei in "${@:3}"; do cp "$quelle/$datei" "$ordner/"; done
  cp "$repo/installer/$liesmich" "$ordner/"
  cp "$repo/manifest-docker-3100.xml" "$ordner/manifest.xml"
  chmod 644 "$ordner"/*
  [[ $1 != macos ]] || chmod 755 "$ordner"/*.command
  rm -f "$zip" # sonst ergaenzt zip das alte Archiv
  (cd "$ordner" && zip -q -X "$zip" ./*)
}

paket windows LIESMICH-Windows.txt Installieren.cmd Entfernen.cmd jk-word-addin.ps1
paket macos LIESMICH-macOS.txt Installieren.command Entfernen.command jk-word-addin.sh
(cd "$ziel" && sha256sum jk-word-addin-windows.zip jk-word-addin-macos.zip | tee SHA256SUMS)
