#!/usr/bin/env bash
# VideoCopy - Etapa 1: validacao tecnica (Debian 11)
# Testa 4 metodos de copiar um ARQUIVO de video para a area de transferencia
# e pergunta se o WhatsApp Web aceitou o Ctrl+V como anexo.
#
# Uso:
#   ./etapa1-validacao.sh                 # gera um video de teste (precisa de ffmpeg)
#   ./etapa1-validacao.sh /caminho/v.mp4  # usa um arquivo seu
#   ./etapa1-validacao.sh https://x.com/... # baixa com yt-dlp para ~/.cache/videocopy/
set -u

PASTA="$HOME/.cache/videocopy"
DIR_SCRIPT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
RELATORIO="$PASTA/etapa1-relatorio.txt"
ARQ=""
CRIADO_AQUI=0
declare -A RESULTADO

tem() { command -v "$1" >/dev/null 2>&1; }
linha() { printf '%s\n' "------------------------------------------------------------"; }

mkdir -p "$PASTA"
chmod 700 "$PASTA"

diagnostico() {
  linha; echo "1) DIAGNOSTICO DO AMBIENTE"; linha
  echo "Sistema ........: $(. /etc/os-release 2>/dev/null && echo "$PRETTY_NAME")"
  echo "Sessao grafica .: ${XDG_SESSION_TYPE:-desconhecida}  (DISPLAY=${DISPLAY:-} WAYLAND_DISPLAY=${WAYLAND_DISPLAY:-})"
  echo "Desktop ........: ${XDG_CURRENT_DESKTOP:-desconhecido}"
  for c in google-chrome google-chrome-stable; do
    if tem "$c"; then echo "Chrome .........: $($c --version 2>/dev/null)"; break; fi
  done
  tem yt-dlp   && echo "yt-dlp .........: $(yt-dlp --version)" || echo "yt-dlp .........: NAO ENCONTRADO"
  tem python3  && echo "python3 ........: $(python3 --version 2>&1)" || echo "python3 ........: NAO ENCONTRADO"
  tem ffmpeg   && echo "ffmpeg .........: ok" || echo "ffmpeg .........: nao encontrado (opcional)"
  tem xclip    && echo "xclip ..........: ok" || echo "xclip ..........: nao encontrado (sudo apt install xclip)"
  tem wl-copy  && echo "wl-copy ........: ok" || echo "wl-copy ........: nao encontrado (so necessario no Wayland: sudo apt install wl-clipboard)"
  if python3 -c "import gi; gi.require_version('Gtk','3.0'); from gi.repository import Gtk" 2>/dev/null; then
    echo "python3-gi/GTK3 : ok"
  else
    echo "python3-gi/GTK3 : NAO ENCONTRADO (sudo apt install python3-gi gir1.2-gtk-3.0)"
  fi
}

obter_video() {
  linha; echo "2) VIDEO DE TESTE"; linha
  local entrada="${1:-}"
  if [[ -z "$entrada" ]]; then
    if tem ffmpeg; then
      ARQ="$PASTA/teste-videocopy.mp4"
      ffmpeg -loglevel error -y -f lavfi -i testsrc=duration=3:size=320x240:rate=15 \
        -f lavfi -i sine=frequency=440:duration=3 -c:v libx264 -pix_fmt yuv420p -c:a aac -shortest "$ARQ" \
        || { echo "Falha ao gerar o video."; exit 1; }
      CRIADO_AQUI=1
    else
      echo "Sem ffmpeg. Passe um arquivo .mp4 ou uma URL como argumento."; exit 1
    fi
  elif [[ "$entrada" =~ ^https?:// ]]; then
    tem yt-dlp || { echo "yt-dlp ausente."; exit 1; }
    ARQ="$(yt-dlp --no-playlist -f 'b[ext=mp4]/bv*[ext=mp4]+ba[ext=m4a]/b' --merge-output-format mp4 \
      -o "$PASTA/%(id)s.%(ext)s" --print after_move:filepath "$entrada" | tail -n1)"
    [[ -f "$ARQ" ]] || { echo "Download falhou."; exit 1; }
    CRIADO_AQUI=1
  else
    # copia para a pasta exclusiva para nao mexer no arquivo original
    [[ -f "$entrada" ]] || { echo "Arquivo nao encontrado: $entrada"; exit 1; }
    ARQ="$PASTA/teste-$(basename "$entrada")"
    cp -- "$entrada" "$ARQ"; CRIADO_AQUI=1
  fi
  echo "Arquivo: $ARQ ($(du -h "$ARQ" | cut -f1))"
}

uri_do_arquivo() { python3 -c 'import pathlib,sys; print(pathlib.Path(sys.argv[1]).resolve().as_uri())' "$ARQ"; }

# Cada metodo retorna 0 se conseguiu assumir a area de transferencia.
metodo_A() { # xclip, formato do Nautilus/Nemo/Thunar/Caja
  tem xclip || return 1
  printf 'copy\n%s' "$(uri_do_arquivo)" | xclip -selection clipboard -t x-special/gnome-copied-files -i
}
metodo_B() { # xclip, uri-list padrao
  tem xclip || return 1
  printf '%s\r\n' "$(uri_do_arquivo)" | xclip -selection clipboard -t text/uri-list -i
}
metodo_C() { # GTK3: oferece varios formatos de uma vez
  python3 "$DIR_SCRIPT/clipboard_gtk_teste.py" "$ARQ" 600 >"$PASTA/gtk.log" 2>&1 &
  local pid=$!
  sleep 2
  if kill -0 "$pid" 2>/dev/null; then return 0; fi
  echo "--- erro do metodo C (conteudo de $PASTA/gtk.log) ---"
  cat "$PASTA/gtk.log"
  echo "-----------------------------------------------------"
  return 1
}
metodo_D() { # Wayland
  if [[ "${XDG_SESSION_TYPE:-}" != "wayland" ]]; then echo "Sessao nao e Wayland; metodo nao se aplica."; return 1; fi
  tem wl-copy || return 1
  printf '%s\r\n' "$(uri_do_arquivo)" | wl-copy --type text/uri-list
}

mostrar_alvos() {
  if tem xclip && [[ -n "${DISPLAY:-}" ]]; then
    echo "Formatos oferecidos agora na area de transferencia:"
    xclip -selection clipboard -t TARGETS -o 2>/dev/null | sed 's/^/   - /'
  fi
}

testar() {
  local id="$1" nome="$2"
  linha; echo "METODO $id - $nome"; linha
  if ! "metodo_$id"; then
    echo "Nao foi possivel executar este metodo (veja a mensagem acima, se houver)."
    RESULTADO[$id]="INDISPONIVEL"; return
  fi
  mostrar_alvos
  echo
  echo ">> Abra o WhatsApp Web, entre numa conversa, clique na caixa de mensagem e pressione Ctrl+V."
  read -r -p ">> O video apareceu como ANEXO (pronto para enviar)? [s/n/p=pular] " r
  case "$r" in
    s|S) RESULTADO[$id]="FUNCIONOU" ;;
    p|P) RESULTADO[$id]="PULADO" ;;
    *)   RESULTADO[$id]="NAO FUNCIONOU" ;;
  esac
}

limpar() {
  pkill -f clipboard_gtk_teste.py 2>/dev/null
  if [[ $CRIADO_AQUI -eq 1 && -n "$ARQ" && "$ARQ" == "$PASTA"/* ]]; then rm -f -- "$ARQ"; fi
}
trap limpar EXIT

diagnostico
if ! tem xclip; then
  echo
  echo "Instale o xclip e rode de novo:  sudo apt install xclip"
  echo "(sem ele os metodos A e B nao funcionam)"
fi
obter_video "${1:-}"

[[ "${XDG_SESSION_TYPE:-}" == "wayland" ]] && echo "AVISO: sessao Wayland. Prefira C e D; A e B (xclip) dependem do XWayland."

testar A "xclip + x-special/gnome-copied-files"
testar B "xclip + text/uri-list"
testar C "Python GTK3 (varios formatos)"
testar D "wl-copy + text/uri-list (Wayland)"

linha; echo "RESUMO"; linha
{
  echo "Data: $(date -Is)"
  echo "Sessao: ${XDG_SESSION_TYPE:-?} | Desktop: ${XDG_CURRENT_DESKTOP:-?}"
  for m in A B C D; do echo "Metodo $m: ${RESULTADO[$m]:-nao executado}"; done
} | tee "$RELATORIO"
echo
echo "Cole este resumo na conversa com o Claude."
