import os
import sys
import tempfile
import time
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "native"))
import cleanup  # noqa: E402


class TesteLimpeza(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.pasta = Path(self.tmp.name) / "videocopy"
        self.pasta.mkdir()
        self.fora = Path(self.tmp.name) / "fora.mp4"
        self.fora.write_text("nao tocar")

    def tearDown(self):
        self.tmp.cleanup()

    def criar(self, nome, idade_s):
        arq = self.pasta / nome
        arq.write_text("x")
        t = time.time() - idade_s
        os.utime(arq, (t, t))
        return arq

    def test_prazo_individual(self):
        velho = self.criar("velho.mp4", 601)
        novo = self.criar("novo.mp4", 30)
        removidos = cleanup.limpar(self.pasta)
        self.assertEqual(removidos, ["velho.mp4"])
        self.assertFalse(velho.exists())
        self.assertTrue(novo.exists())

    def test_incompleto_expirado_e_removido(self):
        parcial = self.criar("vc-1.mp4.part", 700)
        cleanup.limpar(self.pasta)
        self.assertFalse(parcial.exists())

    def test_incompleto_em_andamento_fica(self):
        parcial = self.criar("vc-2.mp4.part", 5)
        cleanup.limpar(self.pasta)
        self.assertTrue(parcial.exists())

    def test_ignora_trava_subpasta_e_link(self):
        trava = self.criar(".videocopy.lock", 9999)
        sub = self.pasta / "sub"
        sub.mkdir()
        link = self.pasta / "link.mp4"
        link.symlink_to(self.fora)
        os.utime(link, (1, 1), follow_symlinks=False)
        cleanup.limpar(self.pasta)
        self.assertTrue(trava.exists())
        self.assertTrue(sub.exists())
        self.assertTrue(link.is_symlink())
        self.assertTrue(self.fora.exists())

    def test_nao_apaga_fora_da_pasta(self):
        t = time.time() - 99999
        os.utime(self.fora, (t, t))
        cleanup.limpar(self.pasta)
        self.assertTrue(self.fora.exists())

    def test_pasta_inexistente(self):
        self.assertEqual(cleanup.limpar(Path(self.tmp.name) / "nada"), [])


if __name__ == "__main__":
    unittest.main()
