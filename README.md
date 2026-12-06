# VideoCopy

**Copie vídeos de redes sociais com um clique e cole direto no WhatsApp Web com `Ctrl + V`.**

VideoCopy é uma extensão para Google Chrome (Manifest V3) que baixa o vídeo com o [yt-dlp](https://github.com/yt-dlp/yt-dlp), copia o **arquivo** (não o link) para a área de transferência do Linux e apaga tudo sozinha 10 minutos depois.

```
Vídeo na rede social → clique em "Copiar vídeo" → Ctrl + V no WhatsApp Web → anexo pronto para enviar
```

Sem terminal, sem procurar arquivos, sem pasta Downloads cheia.

## Como funciona

1. Você passa o mouse sobre um vídeo e clica em **Copiar vídeo** (ou usa o botão direito → **Copiar vídeo com VideoCopy**).
2. A extensão descobre o endereço da publicação e pede ao auxiliar local (Python, via Chrome Native Messaging) que baixe o vídeo com o yt-dlp.
3. O vídeo é salvo em `~/.cache/videocopy/` e copiado para a área de transferência como arquivo (`xclip`, formato `text/uri-list`).
4. O botão mostra o andamento (Preparando → Baixando → Copiando → **Pronto para colar**) e o Chrome exibe uma notificação.
5. No WhatsApp Web, `Ctrl + V` cola o vídeo como anexo.
6. Um timer do systemd apaga cada vídeo entre 10 e 11 minutos depois de baixado, mesmo com o Chrome fechado.

## Status dos testes

Testado em: **Debian 11, Cinnamon (X11), Google Chrome 150, yt-dlp 2025.10.14.**

| Item | Situação |
|------|----------|
| X (Twitter): download, cópia e colagem no WhatsApp Web | **Funciona** (vídeos que exigem login precisam da opção de cookies) |
| Reddit, Instagram, Facebook, TikTok, Threads | Previstos; **ainda não testados** |
| Botão flutuante, menu de contexto, notificação, popup | Funcionam no Chrome (menu de contexto pode falhar em alguns casos; veja Limitações) |
| Limpeza automática (timer systemd) | Testada com simulação; falta confirmar no uso real |
| Colar o mesmo vídeo duas vezes seguidas | Não confirmado |
| Wayland | Não suportado |

## Requisitos

- Linux com **X11** (testado no Debian 11)
- Google Chrome 105 ou superior
- `python3`, `xclip`, `ffmpeg` e `yt-dlp`

```bash
sudo apt install python3 xclip ffmpeg
# yt-dlp: https://github.com/yt-dlp/yt-dlp#installation
```

## Instalação

```bash
cd extensions/videocopy
./scripts/install.sh
```

O instalador verifica as dependências, cria `~/.cache/videocopy/`, registra o auxiliar local no Chrome e ativa o timer de limpeza. Depois:

1. Abra `chrome://extensions` e ative o **Modo do desenvolvedor**.
2. Clique em **Carregar sem compactação** e escolha a pasta `extensions/videocopy`.
3. Feche e abra o Chrome. Clique no ícone do VideoCopy: deve aparecer **"Auxiliar local conectado"**.

## Uso

Passe o mouse sobre um vídeo e clique em **Copiar vídeo**. Quando aparecer **Pronto para colar (Ctrl+V)**, vá ao WhatsApp Web e cole.

O popup da extensão tem a opção **Usar os cookies do Chrome em vídeos que exigem login**. Ative-a se o botão pedir login (por exemplo, "Could not authenticate you" no X). Você precisa estar logado na rede social no Chrome.

## Privacidade

- Tudo roda no seu computador. Nenhum vídeo, cookie ou dado vai para servidores externos.
- Sem contas, sem histórico permanente, sem coleta de dados pessoais.
- Os cookies, quando você ativa a opção, são lidos apenas pelo yt-dlp, localmente.
- A extensão pede só quatro permissões: `nativeMessaging`, `contextMenus`, `notifications` e `storage`.

## Armazenamento temporário

- Pasta única: `~/.cache/videocopy/` (oculta; no gerenciador de arquivos use `Ctrl + L` e digite o caminho).
- Cada vídeo tem seu próprio prazo de **10 minutos**, contado da conclusão do download. Um novo download não reinicia o prazo dos anteriores.
- Downloads incompletos são removidos.
- Nada fora dessa pasta é tocado. Cópias que você fizer para outro lugar não são apagadas.
- Depois que o vídeo é apagado, o `Ctrl + V` não cola mais aquele arquivo.

Para conferir a limpeza:

```bash
systemctl --user list-timers | grep videocopy
watch -n 5 'ls -l --time-style=+%H:%M:%S ~/.cache/videocopy'
python3 native/main.py --limpar    # limpa na hora o que já passou de 10 min
```

## Limitações

- **Somente X11.** No Wayland seria necessário usar `wl-copy`.
- **Endereço da publicação:** o botão descobre o link da postagem por regras próprias de cada site, que podem falhar quando o site muda. Se não achar, usa o endereço da página.
- **Vídeo dentro de citação (X):** o botão envia o endereço da postagem em que você está. Se o vídeo for da postagem citada, abra a original.
- **Menu de contexto:** só aparece quando há vídeo sob o cursor, e o Chrome às vezes o exibe antes da extensão atualizá-lo. Use o botão sobre o vídeo nesse caso.
- **Vídeos em iframes** não são detectados.
- **"Vídeo mais recente na área de transferência":** vale o último download a *terminar*.
- **Cookies do Chrome:** em alguns sistemas o yt-dlp precisa de pacotes extras para ler o cofre de senhas.

## Solução de problemas

| Sintoma | O que fazer |
|---------|-------------|
| Botão não aparece | Atualize a aba (F5) depois de carregar a extensão |
| Popup diz "Auxiliar local não encontrado" | Rode `./scripts/install.sh` e reinicie o Chrome |
| "Este vídeo exige login" | Ative **Usar os cookies do Chrome** no popup |
| "Esta publicação não contém vídeo" | O vídeo pode estar numa postagem citada; abra a original |
| Colou só o link | Você usou o "Copiar link" do site ou do Chrome, não o botão do VideoCopy |

Passe o mouse sobre o botão de erro para ver o texto original do yt-dlp e o endereço enviado. Para testar fora do Chrome, na pasta `native/`:

```bash
python3 main.py --testar "https://x.com/usuario/status/123"             # sem cookies
python3 main.py --testar "https://x.com/usuario/status/123" --cookies   # com cookies do Chrome
python3 main.py --testar /caminho/real/video.mp4                        # só a área de transferência
```

## Desinstalar

```bash
./scripts/uninstall.sh
```

Remove o registro do auxiliar, o timer e a pasta `~/.cache/videocopy/`. Depois, remova a extensão em `chrome://extensions`.

## Desenvolvimento

```
manifest.json
background/service-worker.js   # conexão com o auxiliar, menu de contexto, notificações
content/content.js|css         # botão sobre o vídeo
popup/                         # status do auxiliar e opção de cookies
icons/
native/                        # auxiliar local (Python 3): main, downloader, clipboard, cleanup
scripts/                       # install.sh, uninstall.sh, etapa1-validacao.sh
tests/
```

```bash
python3 -m unittest discover -s tests     # 14 testes do auxiliar
node --test tests/test_extensao.test.js   # 10 testes da extensão
```

Os testes automáticos usam yt-dlp, xclip e Chrome simulados: provam a lógica, **não** o download nem a colagem reais. Esses pontos só se confirmam no uso real.

## Aviso

Use apenas com conteúdo que você tem direito de copiar e respeitando os termos de uso de cada plataforma. O VideoCopy não contorna login, restrições de acesso nem proteções das plataformas.

## Próximos passos

- Testar e ajustar Reddit, Instagram, Facebook, TikTok e Threads
- Confirmar a limpeza automática e a colagem repetida no uso real
