#!/usr/bin/env python3
"""VideoCopy - limpeza da pasta temporaria.

Regra: apaga arquivos da pasta ~/.cache/videocopy/ cuja ultima modificacao
tem mais de 10 minutos. O downloader marca a hora de conclusao com os.utime,
entao cada video tem o seu proprio prazo. Downloads incompletos (.part etc.)
deixam de ser modificados e tambem expiram.

Seguranca: so olha arquivos regulares diretamente dentro da pasta; ignora
subpastas, links simbolicos e nomes que comecam com ponto (ex.: trava).
"""
import os
import sys
import time
from pathlib import Path

PRAZO_SEGUNDOS = 600


def pasta_padrao() -> Path:
    # VIDEOCOPY_DIR existe apenas para testes automatizados.
    return Path(os.environ.get("VIDEOCOPY_DIR") or Path.home() / ".cache" / "videocopy")


def limpar(pasta: Path, prazo: int = PRAZO_SEGUNDOS, agora: float = None) -> list:
    agora = time.time() if agora is None else agora
    removidos = []
    if pasta.is_symlink() or not pasta.is_dir():
        return removidos
    with os.scandir(pasta) as itens:
        for item in itens:
            if item.name.startswith("."):
                continue
            try:
                if not item.is_file(follow_symlinks=False):
                    continue
                if agora - item.stat(follow_symlinks=False).st_mtime < prazo:
                    continue
                os.unlink(item.path)
                removidos.append(item.name)
            except OSError:
                continue
    return removidos


if __name__ == "__main__":
    apagados = limpar(pasta_padrao())
    print(f"Removidos: {len(apagados)}", file=sys.stderr)
