#!/usr/bin/env python3
"""VideoCopy - copia um ARQUIVO para a area de transferencia (X11).

Metodo validado na Etapa 1 (Debian 11 + Cinnamon + WhatsApp Web):
xclip com o formato text/uri-list.
"""
import fcntl
import shutil
import subprocess
from pathlib import Path


class ErroAreaTransferencia(Exception):
    pass


def copiar_arquivo(arquivo: Path, pasta: Path) -> None:
    xclip = shutil.which("xclip")
    if not xclip:
        raise ErroAreaTransferencia("xclip não encontrado. Instale com: sudo apt install xclip")
    uri = Path(arquivo).resolve().as_uri()

    # Trava: dois downloads terminando juntos nao brigam pela area de
    # transferencia. Vence o que terminar por ultimo (o mais recente).
    with open(Path(pasta) / ".videocopy.lock", "a") as trava:
        fcntl.flock(trava, fcntl.LOCK_EX)
        processo = subprocess.Popen(
            [xclip, "-selection", "clipboard", "-t", "text/uri-list", "-i"],
            stdin=subprocess.PIPE,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            start_new_session=True,
        )
        processo.stdin.write((uri + "\r\n").encode())
        processo.stdin.close()
        try:
            codigo = processo.wait(timeout=5)
        except subprocess.TimeoutExpired:
            raise ErroAreaTransferencia("O xclip não respondeu a tempo.")
        if codigo != 0:
            raise ErroAreaTransferencia("Não foi possível copiar para a área de transferência.")

        try:
            alvos = subprocess.run(
                [xclip, "-selection", "clipboard", "-t", "TARGETS", "-o"],
                capture_output=True, text=True, timeout=5,
            ).stdout
        except subprocess.TimeoutExpired:
            alvos = ""
        if "text/uri-list" not in alvos:
            raise ErroAreaTransferencia("A cópia não foi confirmada na área de transferência.")
