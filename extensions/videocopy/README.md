# VideoCopy

Extensão Chrome (Manifest V3) para copiar vídeos de redes sociais direto para a área de transferência do Linux e colar com `Ctrl + V` no WhatsApp Web.

**Status: Etapa 2 de 5 concluída no código (auxiliar local). A extensão em si (Etapa 3) ainda não existe.**

## Resultado da Etapa 1 (validação técnica)

Ambiente testado: Debian 11, Cinnamon em X11, Chrome 150, yt-dlp 2025.10.14.

| Método | Resultado |
|--------|-----------|
| `xclip` + `text/uri-list` | **Funcionou** (vídeo colado como anexo no WhatsApp Web) |
| `xclip` + `x-special/gnome-copied-files` (sozinho) | Não funcionou |
| Python GTK3 `set_with_data` | Indisponível (o PyGObject não expõe esse método) |
| `wl-copy` | Não se aplica (sessão X11) |

Escolhido: **`xclip` com `text/uri-list`**.

## Etapa 2 - o que existe

```
native/
├── main.py         # Native Messaging + modo de teste manual
├── downloader.py   # yt-dlp (MP4 com áudio, progresso, erros em português)
├── clipboard.py    # xclip + text/uri-list, com trava contra downloads simultâneos
└── cleanup.py      # apaga arquivos com mais de 10 min em ~/.cache/videocopy/
tests/              # 12 testes automáticos (python3 -m unittest discover -s tests)
```

Regras já implementadas: só sites compatíveis (X, Reddit, Instagram, Facebook, TikTok, Threads); cada vídeo tem prazo próprio de 10 min contado da conclusão; download incompleto é apagado; nada fora de `~/.cache/videocopy/` é tocado; cookies do navegador só se a extensão pedir (nunca contornamos login).

### Como testar a Etapa 2 no seu computador

Requer `xclip` instalado. Em `extensions/videocopy/native/`:

```bash
# Teste 1 - só a área de transferência, sem internet (usa qualquer .mp4 seu):
python3 main.py --testar /caminho/qualquer-video.mp4
# Depois: Ctrl+V no WhatsApp Web. Cole DUAS vezes seguidas (confere se o xclip continua servindo).

# Teste 2 - fluxo real, com um link de vídeo do X:
python3 main.py --testar "https://x.com/usuario/status/123..."
# Depois: Ctrl+V no WhatsApp Web.

# Limpeza manual (a automática com timer entra na Etapa 5):
python3 main.py --limpar
```

### Testes automáticos: o que provam e o que não provam

- Provam: protocolo Native Messaging, estados e progresso, erros de login, limpeza de incompletos, prazos individuais, segurança de caminhos.
- **Não provam:** download real (usam um yt-dlp falso) nem colagem real (usam um xclip falso). Isso só o Teste 1 e o Teste 2 acima confirmam.

## Limitações conhecidas (até agora)

- Só X11. Em Wayland seria preciso `wl-copy`.
- A limpeza automática com o Chrome fechado (timer do systemd) será instalada na Etapa 5. Hoje a limpeza roda a cada novo download ou manualmente.
- Alguns sites podem entregar vídeo em formato que o WhatsApp não aceite; isso será avaliado na Etapa 4.

## Próximas etapas

3. Extensão (botão flutuante, menu de contexto, progresso)
4. Teste nas plataformas
5. Instalação, desinstalação, timer de limpeza e documentação
