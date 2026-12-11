#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p .local/tessdata
fetch() {
  if ! echo "$3  $2" | sha256sum -c --status; then
    curl --fail --location --retry 3 "$1" -o "$2"
    echo "$3  $2" | sha256sum -c -
  fi
}
if [[ ! -x .local/opt/audiveris/bin/Audiveris && -z "${AUDIVERIS_BIN:-}" ]]; then
  if [[ "$(uname -sm)" != "Linux x86_64" ]]; then
    echo 'Install Audiveris and set AUDIVERIS_BIN to its executable path first.'
    exit 1
  fi
  fetch https://github.com/Audiveris/audiveris/releases/download/5.11.0/Audiveris-5.11.0-ubuntu22.04-x86_64.deb .local/audiveris.deb ae714594f40e54b1a4951fc3f914f08ae38fe5d07b7f2283b1a904fdb6e0a318
  dpkg-deb -x .local/audiveris.deb .local
  rm .local/audiveris.deb
fi
fetch https://raw.githubusercontent.com/tesseract-ocr/tessdata/main/eng.traineddata .local/tessdata/eng.traineddata daa0c97d651c19fba3b25e81317cd697e9908c8208090c94c3905381c23fc047
