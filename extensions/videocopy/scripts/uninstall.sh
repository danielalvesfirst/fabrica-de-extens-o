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

# Timer de limpeza
systemctl --user disable --now videocopy-limpeza.timer >/dev/null 2>&1 || true
rm -f -- "$HOME/.config/systemd/user/videocopy-limpeza.timer" "$HOME/.config/systemd/user/videocopy-limpeza.service"
systemctl --user daemon-reload >/dev/null 2>&1 || true
echo "Limpeza automatica removida"

# Apaga so a pasta exclusiva do VideoCopy.
if [[ -d "$HOME/.cache/videocopy" ]]; then
  rm -rf -- "$HOME/.cache/videocopy"
  echo "Pasta temporaria removida"
fi

echo "Pronto. Para tirar a extensao: chrome://extensions -> Remover."
