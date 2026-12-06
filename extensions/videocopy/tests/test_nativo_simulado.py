"""Testa o protocolo Native Messaging e o fluxo do auxiliar com yt-dlp e xclip FALSOS.
Valida a logica (estados, progresso, erros, limpeza de incompletos, uri copiada).
NAO valida download real nem colagem real: isso depende do seu computador."""
import json
import os
import stat
import struct
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
MAIN = RAIZ / "native" / "main.py"

FALSO_YTDLP = r'''#!/usr/bin/env python3
import sys, os
a = sys.argv[1:]
url = a[-1]
modelo = a[a.index("-o") + 1]
if "falha-auth" in url:
    print("ERROR: [twitter] 123: Error(s) while querying API: Could not authenticate you; please report this issue on https://github.com/yt-dlp/yt-dlp/issues?q= , filling out the appropriate issue template.", file=sys.stderr)
    sys.exit(1)
if "falha-login" in url:
    open(modelo.replace("%(ext)s", "mp4.part"), "w").write("parcial")
    print("ERROR: [twitter] 1: Login required. Use --cookies-from-browser", file=sys.stderr)
    sys.exit(1)
arq = modelo.replace("%(ext)s", "mp4")
print("VC_PROGRESSO 100 1000 NA")
print("VC_PROGRESSO 500 NA 1000")
print("VC_PROGRESSO 1000 1000 NA")
open(arq, "w").write("video")
print("VC_ARQUIVO " + arq)
'''

FALSO_XCLIP = r'''#!/usr/bin/env bash
if [[ " $* " == *" -o "* ]]; then printf 'TARGETS\ntext/uri-list\n'; exit 0; fi
cat > "$FAKE_XCLIP_OUT"
'''


def msg(obj):
    d = json.dumps(obj).encode()
    return struct.pack("=I", len(d)) + d


def ler_todas(dados: bytes):
    saidas, i = [], 0
    while i < len(dados):
        n = struct.unpack("=I", dados[i:i + 4])[0]
        saidas.append(json.loads(dados[i + 4:i + 4 + n]))
        i += 4 + n
    return saidas


class TesteNativo(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        base = Path(self.tmp.name)
        self.bin = base / "bin"
        self.bin.mkdir()
        for nome, conteudo in (("yt-dlp", FALSO_YTDLP), ("xclip", FALSO_XCLIP)):
            p = self.bin / nome
            p.write_text(conteudo)
            p.chmod(p.stat().st_mode | stat.S_IEXEC)
        self.pasta = base / "videocopy"
        self.saida_xclip = base / "xclip.out"
        self.env = dict(os.environ, VIDEOCOPY_DIR=str(self.pasta),
                        FAKE_XCLIP_OUT=str(self.saida_xclip),
                        PATH=str(self.bin) + os.pathsep + os.environ["PATH"])

    def tearDown(self):
        self.tmp.cleanup()

    def rodar(self, *mensagens):
        entrada = b"".join(msg(m) for m in mensagens)
        r = subprocess.run([sys.executable, str(MAIN)], input=entrada,
                           capture_output=True, env=self.env, timeout=30)
        self.assertEqual(r.returncode, 0, r.stderr.decode())
        return ler_todas(r.stdout)

    def test_ping(self):
        saidas = self.rodar({"acao": "ping", "id": "p"})
        self.assertEqual(saidas[0]["tipo"], "pong")

    def test_fluxo_completo(self):
        saidas = self.rodar({"acao": "baixar", "url": "https://x.com/a/status/1", "id": "j1"})
        estados = [s["estado"] for s in saidas]
        self.assertEqual(estados[0], "preparando")
        self.assertIn("baixando", estados)
        self.assertEqual(estados[-2:], ["copiando", "pronto"])
        self.assertTrue(all(s["id"] == "j1" for s in saidas))
        progressos = [s["progresso"] for s in saidas if s["estado"] == "baixando"]
        self.assertEqual(progressos, [10, 50, 100])
        arquivos = [p for p in self.pasta.iterdir() if p.suffix == ".mp4"]
        self.assertEqual(len(arquivos), 1)
        copiado = self.saida_xclip.read_bytes()
        self.assertEqual(copiado, (arquivos[0].resolve().as_uri() + "\r\n").encode())

    def test_site_nao_compativel(self):
        saidas = self.rodar({"acao": "baixar", "url": "https://exemplo.com/v"})
        self.assertEqual(saidas[-1]["estado"], "erro")
        self.assertIn("não é compatível", saidas[-1]["mensagem"])

    def test_url_com_opcao_maliciosa(self):
        saidas = self.rodar({"acao": "baixar", "url": "--exec rm -rf ~"})
        self.assertEqual(saidas[-1]["estado"], "erro")

    def test_login_exigido_e_limpeza_do_incompleto(self):
        saidas = self.rodar({"acao": "baixar", "url": "https://x.com/falha-login"})
        self.assertEqual(saidas[-1]["estado"], "erro")
        self.assertIn("login", saidas[-1]["mensagem"].lower())
        restos = [p for p in self.pasta.iterdir() if not p.name.startswith(".")]
        self.assertEqual(restos, [])

    def test_erro_de_autenticacao_do_x_tem_mensagem_curta_em_portugues(self):
        saidas = self.rodar({"acao": "baixar", "url": "https://x.com/falha-auth"})
        ultimo = saidas[-1]
        self.assertEqual(ultimo["estado"], "erro")
        self.assertIn("cookies", ultimo["mensagem"])
        self.assertLess(len(ultimo["mensagem"]), 120)
        self.assertNotIn("yt-dlp", ultimo["mensagem"])
        self.assertIn("Could not authenticate you", ultimo["detalhe"])

    def test_cookies_so_sao_passados_quando_pedidos(self):
        saidas = self.rodar({"acao": "baixar", "url": "https://x.com/a/status/1", "cookies": "navegador-invalido"})
        self.assertEqual(saidas[-1]["estado"], "erro")
        self.assertIn("inválido", saidas[-1]["mensagem"])

    def test_dois_downloads_nomes_diferentes(self):
        self.rodar({"acao": "baixar", "url": "https://x.com/a/status/1"},
                   {"acao": "baixar", "url": "https://x.com/a/status/2"})
        arquivos = [p for p in self.pasta.iterdir() if p.suffix == ".mp4"]
        self.assertEqual(len(arquivos), 2)


if __name__ == "__main__":
    unittest.main()
