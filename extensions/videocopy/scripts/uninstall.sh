#!/usr/bin/env bash
# VideoCopy - desinstalador do auxiliar local.
# Remove o registro do Native Messaging e a pasta temporaria ~/.cache/videocopy.
# A extensao em si se remove em chrome://extensions.
set -euo pipefail

NOME_HOST="com.videocopy.host"

for navegador in google-chrome chromium; do
  arquivo="$HOME/.config/$navegador/NativeMessagingHosts/$NOME_HOST.json"
  if [[ -f "$arquivo" ]]; then
    rm -f -- "$arquivo"
    echo "Registro removido ($navegador)"
  fi
done

# Apaga so a pasta exclusiva do VideoCopy.
if [[ -d "$HOME/.cache/videocopy" ]]; then
  rm -rf -- "$HOME/.cache/videocopy"
  echo "Pasta temporaria removida"
fi

echo "Pronto. Para tirar a extensao: chrome://extensions -> Remover."
