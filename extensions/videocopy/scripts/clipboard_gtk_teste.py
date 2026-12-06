#!/usr/bin/env python3
"""VideoCopy - Etapa 1: teste de copia de ARQUIVO para a area de transferencia (GTK3).

Oferece varios formatos ao mesmo tempo (gnome-copied-files, uri-list, texto),
porque cada aplicativo escolhe o formato que entende.
O processo fica vivo segurando a area de transferencia (necessario no X11)
e encerra sozinho quando outro programa copiar algo ou apos o tempo limite.

Uso: clipboard_gtk_teste.py /caminho/arquivo.mp4 [segundos_limite]
"""
import pathlib
import sys

import gi

gi.require_version("Gtk", "3.0")
gi.require_version("Gdk", "3.0")
from gi.repository import Gdk, GLib, Gtk  # noqa: E402


def main() -> int:
    if len(sys.argv) < 2:
        print("Uso: clipboard_gtk_teste.py ARQUIVO [SEGUNDOS]", file=sys.stderr)
        return 2
    arquivo = pathlib.Path(sys.argv[1]).resolve()
    if not arquivo.is_file():
        print(f"Arquivo nao encontrado: {arquivo}", file=sys.stderr)
        return 2
    limite = int(sys.argv[2]) if len(sys.argv) > 2 else 600

    uri = arquivo.as_uri()
    dados = {
        "x-special/gnome-copied-files": f"copy\n{uri}".encode(),
        "text/uri-list": f"{uri}\r\n".encode(),
        "text/plain;charset=utf-8": uri.encode(),
    }
    alvos = [
        Gtk.TargetEntry.new(nome, 0, indice) for indice, nome in enumerate(dados)
    ]
    nomes = list(dados)

    def fornecer(_clip, selecao, indice, _dados):
        nome = nomes[indice]
        selecao.set(Gdk.Atom.intern(nome, False), 8, dados[nome])

    def perdeu_posse(_clip, _dados):
        Gtk.main_quit()

    clip = Gtk.Clipboard.get(Gdk.SELECTION_CLIPBOARD)
    if not clip.set_with_data(alvos, fornecer, perdeu_posse, None):
        print("Falha ao assumir a area de transferencia.", file=sys.stderr)
        return 1
    print(f"OK: copiado como arquivo -> {uri}", flush=True)
    GLib.timeout_add_seconds(limite, Gtk.main_quit)
    Gtk.main()
    return 0


if __name__ == "__main__":
    sys.exit(main())
