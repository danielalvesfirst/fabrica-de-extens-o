# VideoCopy

Extensão Chrome (Manifest V3) que copia vídeos de redes sociais para a área de transferência do Linux. Depois é só `Ctrl + V` no WhatsApp Web.

**Status: Etapas 1, 2 e 3 escritas. No Chrome real o botão aparece e dispara o download; o primeiro teste no X (vídeo dentro de uma citação) falhou com erro de autenticação do X (ver abaixo).**

## Instalação (Debian 11 + Google Chrome)

```bash
sudo apt install xclip ffmpeg      # yt-dlp você já tem
cd extensions/videocopy
./scripts/install.sh
```

O instalador verifica as dependências, cria `~/.cache/videocopy/` e registra o auxiliar local no Chrome. Depois:

1. Abra `chrome://extensions` e ative o **Modo do desenvolvedor**.
2. **Carregar sem compactação** e escolha a pasta `extensions/videocopy`.
3. Feche e abra o Chrome. Clique no ícone do VideoCopy: deve aparecer "Auxiliar local conectado".

Desinstalar: `./scripts/uninstall.sh` e remover a extensão em `chrome://extensions`.

## Uso

1. Passe o mouse sobre um vídeo e clique em **Copiar vídeo** (ou clique com o botão direito e escolha **Copiar vídeo com VideoCopy**).
2. O botão mostra: Preparando → Baixando N% → Copiando → **Pronto para colar (Ctrl+V)**. Também aparece uma notificação.
3. No WhatsApp Web, `Ctrl + V`.

Opção no popup: usar os cookies do Chrome para vídeos que exigem login (o yt-dlp lê os cookies localmente; nada sai do computador).

## O que foi validado

| Etapa | Item | Situação |
|-------|------|----------|
| 1 | `xclip` + `text/uri-list` cola como anexo no WhatsApp Web (Cinnamon/X11) | **Validado por você** |
| 2 | Download real de vídeo do X + cópia + `Ctrl + V` | **Validado por você** |
| 2 | Colar duas vezes seguidas com o mesmo vídeo | Não confirmado |
| 2 | 14 testes automáticos do auxiliar (yt-dlp e xclip simulados) | Passam |
| 3 | 10 testes automáticos da extensão (Chrome e página simulados) | Passam |
| 3 | Botão flutuante, menu de contexto, notificação e popup no Chrome real | **Falta testar** |
| 3 | Instalador (registro do Native Messaging) | Testado só com HOME falso; falta rodar no seu PC |

Rodar os testes: `python3 -m unittest discover -s tests` e `node --test tests/test_extensao.test.js`.

## Conferir a limpeza automática (10 minutos)

O `install.sh` cria um timer do systemd (do seu usuário) que roda a cada minuto, mesmo com o Chrome fechado. Cada vídeo é apagado entre 10 e 11 minutos depois de baixado.

```bash
systemctl --user list-timers | grep videocopy      # o timer está ativo?
watch -n 5 'ls -l --time-style=+%H:%M:%S ~/.cache/videocopy'   # acompanhe a pasta (Ctrl+C sai)
python3 native/main.py --limpar                    # limpa na hora o que já passou de 10 min
```

Depois que o vídeo é apagado, o `Ctrl + V` não cola mais aquele arquivo. É o esperado.

## Solução de problemas

**"Este vídeo exige login" / "Could not authenticate you" (X):** clique no ícone do VideoCopy e ative **Usar os cookies do Chrome** (você precisa estar logado no X no Chrome). Para testar fora do Chrome, na pasta `native/`:

```bash
python3 main.py --testar "https://x.com/usuario/status/123"             # sem cookies
python3 main.py --testar "https://x.com/usuario/status/123" --cookies   # com os cookies do Chrome
```

Passe o mouse sobre o botão de erro para ver o texto original do yt-dlp e o endereço que foi enviado.

**Vídeo dentro de uma citação:** a postagem de cima só cita a outra. O botão usa o endereço da postagem em que você está; se o vídeo for da postagem citada, abra a postagem original do vídeo e tente lá.

## Limitações e pontos incertos

- **Só X11.** Em Wayland seria preciso `wl-copy`.
- **Endereço da publicação:** o botão descobre o link da postagem por heurísticas de cada site (a estrutura das páginas muda). Se não achar, usa o endereço da página. Os ajustes por site são a Etapa 4.
- **Menu de contexto:** só aparece quando há vídeo sob o cursor; o Chrome pode mostrar o menu antes da extensão atualizá-lo. Nesse caso use o botão sobre o vídeo.
- **Vídeos dentro de iframes** não são detectados.
- **Cookies do Chrome:** opção ainda não testada; em alguns sistemas o yt-dlp precisa de pacotes extras para ler o cofre de senhas.
- **"Vídeo mais recente na área de transferência":** vale o último download a *terminar*.

## Estrutura

```
manifest.json
background/service-worker.js   # conexão com o auxiliar, menu, notificações
content/content.js|css         # botão sobre o vídeo
popup/                         # status do auxiliar e opção de cookies
icons/
native/                        # auxiliar local (Python 3): main, downloader, clipboard, cleanup
scripts/                       # install.sh, uninstall.sh, etapa1-validacao.sh
tests/
```

## Próximas etapas

4. Teste e ajuste por plataforma (X, Reddit, Instagram, Facebook, TikTok, Threads)
5. Timer de limpeza, teste de instalação/desinstalação e documentação final
