#!/usr/bin/env bash
# VideoCopy - instalador (Debian 11 / Google Chrome)
# Verifica dependencias, cria a pasta temporaria e registra o auxiliar local
# no Chrome (Native Messaging). A extensao em si e carregada pelo Chrome (ver README).
set -euo pipefail

RAIZ="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
NOME_HOST="com.videocopy.host"
PASTA_CACHE="$HOME/.cache/videocopy"

echo "== VideoCopy: instalando =="

# 1) Dependencias
falta=0
precisa() {
  if ! command -v "$1" >/dev/null 2>&1; then
    echo "FALTA: $1   ->   $2"
    falta=1
  fi
}
precisa python3 "sudo apt install python3"
precisa xclip "sudo apt install xclip"
if ! command -v yt-dlp >/dev/null 2>&1 && [[ ! -x "$HOME/.local/bin/yt-dlp" ]]; then
  echo "FALTA: yt-dlp   ->   https://github.com/yt-dlp/yt-dlp#installation"
  falta=1
fi
if ! command -v ffmpeg >/dev/null 2>&1; then
  echo "AVISO: ffmpeg nao encontrado (necessario para juntar video e audio em alguns sites)   ->   sudo apt install ffmpeg"
fi
if (( falta )); then
  echo "Instale o que falta e rode o instalador de novo."
  exit 1
fi

# 2) Pasta temporaria exclusiva
mkdir -p "$PASTA_CACHE"
chmod 700 "$PASTA_CACHE"

# 3) Auxiliar local executavel
chmod +x "$RAIZ/native/main.py"

# 4) Registro do Native Messaging (o ID da extensao e derivado da chave do manifest.json)
instalados=0
ext_id=""
for navegador in google-chrome chromium; do
  # Chrome: sempre registra; Chromium: so se existir
  if [[ "$navegador" == "google-chrome" || -d "$HOME/.config/$navegador" ]]; then
    destino_dir="$HOME/.config/$navegador/NativeMessagingHosts"
    mkdir -p "$destino_dir"
    ext_id="$(python3 - "$RAIZ" "$destino_dir/$NOME_HOST.json" "$NOME_HOST" <<'PY'
import base64, hashlib, json, pathlib, sys
raiz, destino, nome = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2]), sys.argv[3]
chave = json.loads((raiz / "manifest.json").read_text(encoding="utf-8"))["key"]
digest = hashlib.sha256(base64.b64decode(chave)).hexdigest()[:32]
ext_id = "".join(chr(ord("a") + int(c, 16)) for c in digest)
dados = {
    "name": nome,
    "description": "VideoCopy - auxiliar local",
    "path": str(raiz / "native" / "main.py"),
    "type": "stdio",
    "allowed_origins": [f"chrome-extension://{ext_id}/"],
}
destino.write_text(json.dumps(dados, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
print(ext_id)
PY
)"
    echo "Auxiliar registrado para $navegador"
    instalados=$((instalados + 1))
  fi
done

echo
echo "Pronto (ID da extensao: $ext_id)."
echo
echo "Falta so carregar a extensao no Chrome:"
echo "  1. Abra chrome://extensions"
echo "  2. Ative o 'Modo do desenvolvedor' (canto superior direito)"
echo "  3. Clique em 'Carregar sem compactacao' e escolha a pasta:"
echo "       $RAIZ"
echo "  4. Se o Chrome ja estava aberto, feche e abra de novo."
