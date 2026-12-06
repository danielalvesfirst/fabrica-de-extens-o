#!/usr/bin/env python3
"""VideoCopy - auxiliar local (Chrome Native Messaging).

Sem interface propria. A extensao abre uma conexao (connectNative) por download
e recebe mensagens de estado. Cada conexao e um processo: downloads simultaneos
sao independentes.

Mensagem da extensao:  {"acao": "baixar", "url": "...", "cookies": "chrome" | null, "id": "..."}
                       {"acao": "ping"}
Respostas:             {"tipo": "estado", "estado": "preparando|baixando|copiando|pronto|erro",
                        "progresso": 0-100, "mensagem": "...", "id": "..."}

Modo de teste manual (fora do Chrome):
    python3 main.py --testar ARQUIVO_OU_URL [--cookies]
    python3 main.py --limpar
"""
import json
import shutil
import struct
import sys
import time
from pathlib import Path

import cleanup
import clipboard
import downloader

VERSAO = "0.2.0"


def ler_mensagem():
    cabecalho = sys.stdin.buffer.read(4)
    if len(cabecalho) < 4:
        return None
    tamanho = struct.unpack("=I", cabecalho)[0]
    return json.loads(sys.stdin.buffer.read(tamanho).decode("utf-8"))


def enviar_chrome(obj) -> None:
    dados = json.dumps(obj, ensure_ascii=False).encode("utf-8")
    sys.stdout.buffer.write(struct.pack("=I", len(dados)) + dados)
    sys.stdout.buffer.flush()


def tratar(msg: dict, enviar) -> None:
    id_ = msg.get("id")

    def estado(nome, **extra):
        enviar({"tipo": "estado", "estado": nome, "id": id_, **extra})

    acao = msg.get("acao")
    if acao == "ping":
        enviar({"tipo": "pong", "versao": VERSAO, "id": id_})
        return
    if acao != "baixar":
        estado("erro", mensagem="Ação desconhecida.")
        return

    pasta = cleanup.pasta_padrao()
    try:
        estado("preparando")
        pasta.mkdir(parents=True, exist_ok=True)
        cleanup.limpar(pasta)
        arquivo = downloader.baixar(
            msg.get("url"), pasta, msg.get("cookies"),
            ao_progresso=lambda p: estado("baixando", progresso=p),
        )
        estado("copiando", progresso=100)
        clipboard.copiar_arquivo(arquivo, pasta)
        estado("pronto", arquivo=arquivo.name, expira_em=cleanup.PRAZO_SEGUNDOS)
    except (downloader.ErroDownload, clipboard.ErroAreaTransferencia) as erro:
        estado("erro", mensagem=str(erro), detalhe=getattr(erro, "detalhe", None))
    except Exception as erro:  # nunca derruba o host sem avisar a extensao
        estado("erro", mensagem=f"Erro inesperado: {erro}")


def modo_chrome() -> int:
    while True:
        msg = ler_mensagem()
        if msg is None:
            return 0
        tratar(msg, enviar_chrome)


def modo_teste(alvo: str, cookies: str = None) -> int:
    def mostrar(obj):
        extra = {k: v for k, v in obj.items() if k not in ("tipo", "estado", "id")}
        print(f"[{obj.get('estado', obj.get('tipo'))}] {extra if extra else ''}", flush=True)

    caminho = Path(alvo).expanduser()
    if not caminho.is_file() and not alvo.startswith(("http://", "https://")):
        mostrar({"estado": "erro", "mensagem": f"Arquivo não encontrado: {alvo}"})
        return 1
    if caminho.is_file():  # testa so a area de transferencia, sem internet
        pasta = cleanup.pasta_padrao()
        pasta.mkdir(parents=True, exist_ok=True)
        copia = pasta / f"vc-teste-{int(time.time())}-{caminho.name}"
        shutil.copy(caminho, copia)
        try:
            mostrar({"estado": "copiando"})
            clipboard.copiar_arquivo(copia, pasta)
            mostrar({"estado": "pronto", "arquivo": copia.name, "expira_em": cleanup.PRAZO_SEGUNDOS})
            return 0
        except clipboard.ErroAreaTransferencia as erro:
            mostrar({"estado": "erro", "mensagem": str(erro)})
            return 1
    ultimo = {}
    def captura(obj):
        ultimo.update(obj)
        mostrar(obj)
    tratar({"acao": "baixar", "url": alvo, "cookies": cookies}, captura)
    return 0 if ultimo.get("estado") == "pronto" else 1


if __name__ == "__main__":
    if len(sys.argv) >= 3 and sys.argv[1] == "--testar":
        sys.exit(modo_teste(sys.argv[2], "chrome" if "--cookies" in sys.argv[3:] else None))
    if len(sys.argv) >= 2 and sys.argv[1] == "--limpar":
        print("Removidos:", cleanup.limpar(cleanup.pasta_padrao()))
        sys.exit(0)
    sys.exit(modo_chrome())
