#!/usr/bin/env python3
"""VideoCopy - download com yt-dlp para a pasta temporaria."""
import os
import re
import shutil
import subprocess
import time
import uuid
from pathlib import Path
from urllib.parse import urlparse

DOMINIOS = (
    "x.com", "twitter.com", "reddit.com", "redd.it", "instagram.com",
    "facebook.com", "fb.watch", "tiktok.com", "threads.net", "threads.com",
)
NAVEGADORES_COOKIES = ("chrome", "chromium", "firefox", "brave", "edge")
# Prioridade: MP4 com audio (mais compativel com o WhatsApp).
FORMATO = "b[ext=mp4]/bv*[ext=mp4]+ba[ext=m4a]/b"

_ERROS = (
    (r"login required|sign in|log in|cookies|private|requires authentication|confirm your age|age-restricted|nsfw|not logged in|could not authenticate|authenticate you",
     "Este vídeo exige login. Clique no ícone do VideoCopy e ative “Usar os cookies do Chrome”."),
    (r"there is no video|no video could be found|no video formats",
     "Esta publicação não contém vídeo. Se ele estiver dentro de uma citação, abra a publicação original e tente lá."),
    (r"unsupported url",
     "Este link não é de uma publicação com vídeo compatível."),
    (r"unavailable|removed|deleted|does not exist|not exist|http error 404|been blocked",
     "O vídeo está indisponível (apagado, removido ou bloqueado)."),
    (r"http error 429|too many requests",
     "Muitas tentativas seguidas. Aguarde alguns minutos e tente de novo."),
    (r"unable to download|urlopen error|connection|resolve|timed out|network",
     "Falha de conexão. Verifique a internet e tente de novo."),
)


class ErroDownload(Exception):
    """`mensagem` e curta e em portugues; `detalhe` guarda o texto original do yt-dlp."""

    def __init__(self, mensagem, detalhe=None):
        super().__init__(mensagem)
        self.detalhe = detalhe


def validar_url(url: str) -> str:
    partes = urlparse(url or "")
    if partes.scheme not in ("http", "https") or not partes.hostname:
        raise ErroDownload("Endereço inválido.")
    host = partes.hostname.lower()
    if not any(host == d or host.endswith("." + d) for d in DOMINIOS):
        raise ErroDownload("Este site não é compatível com o VideoCopy.")
    return url


def achar_ytdlp() -> str:
    extras = os.pathsep.join([str(Path.home() / ".local" / "bin"), "/usr/local/bin", "/usr/bin"])
    caminho = shutil.which("yt-dlp", path=os.environ.get("PATH", "") + os.pathsep + extras)
    if not caminho:
        raise ErroDownload("yt-dlp não encontrado. Instale o yt-dlp e tente de novo.")
    return caminho


def traduzir_erro(texto: str):
    """Devolve (mensagem curta em portugues, detalhe original do yt-dlp)."""
    linhas = [l.strip() for l in texto.strip().splitlines() if l.strip()]
    erros = [l for l in linhas if l.startswith("ERROR")]
    ultima = (erros or linhas or [""])[-1]
    detalhe = ultima[:400] or None
    baixo = texto.lower()
    for padrao, mensagem in _ERROS:
        if re.search(padrao, baixo):
            return mensagem, detalhe
    return "Não foi possível baixar o vídeo.", detalhe


def _numero(texto: str):
    try:
        return float(texto)
    except ValueError:
        return None


def _remover_do_job(pasta: Path, job: str) -> None:
    for item in pasta.glob(job + "*"):
        if item.is_file() and not item.is_symlink():
            try:
                item.unlink()
            except OSError:
                pass


def baixar(url: str, pasta: Path, cookies_navegador: str = None, ao_progresso=None) -> Path:
    """Baixa o video e devolve o caminho do arquivo final (dentro de `pasta`)."""
    validar_url(url)
    ytdlp = achar_ytdlp()
    pasta = Path(pasta)
    pasta.mkdir(parents=True, exist_ok=True)
    os.chmod(pasta, 0o700)

    job = f"vc-{int(time.time())}-{uuid.uuid4().hex[:6]}"
    comando = [
        ytdlp, "--no-playlist", "--no-mtime", "--newline", "--progress",
        "--restrict-filenames", "-f", FORMATO, "--merge-output-format", "mp4",
        "--progress-template",
        "download:VC_PROGRESSO %(progress.downloaded_bytes)s %(progress.total_bytes)s %(progress.total_bytes_estimate)s",
        "--print", "after_move:VC_ARQUIVO %(filepath)s",
        "-o", str(pasta / (job + ".%(ext)s")),
    ]
    if cookies_navegador:
        if cookies_navegador not in NAVEGADORES_COOKIES:
            raise ErroDownload("Navegador de cookies inválido.")
        comando += ["--cookies-from-browser", cookies_navegador]
    comando += ["--", url]  # "--" impede que a URL seja lida como opcao

    arquivo = None
    registro = []
    ultimo = -1
    try:
        processo = subprocess.Popen(
            comando, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
            stdin=subprocess.DEVNULL, text=True, errors="replace",
        )
        for linha in processo.stdout:
            linha = linha.rstrip("\n")
            if linha.startswith("VC_PROGRESSO "):
                _, baixado, total, estimado = (linha.split(" ") + ["NA"] * 4)[:4]
                b = _numero(baixado)
                t = _numero(total) or _numero(estimado)
                if ao_progresso and b is not None and t:
                    pct = max(0, min(100, int(b * 100 / t)))
                    if pct != ultimo:
                        ultimo = pct
                        ao_progresso(pct)
            elif linha.startswith("VC_ARQUIVO "):
                arquivo = Path(linha[len("VC_ARQUIVO "):])
            else:
                registro.append(linha)
        codigo = processo.wait()
        if codigo != 0:
            mensagem, detalhe = traduzir_erro("\n".join(registro))
            raise ErroDownload(mensagem, detalhe)
        if arquivo is None or not arquivo.is_file() or arquivo.parent.resolve() != pasta.resolve():
            raise ErroDownload("O download terminou, mas o arquivo não foi encontrado.")
        os.utime(arquivo)  # o prazo de 10 min comeca agora, na conclusao
        return arquivo
    except BaseException:
        _remover_do_job(pasta, job)  # nao deixa download incompleto para tras
        raise
