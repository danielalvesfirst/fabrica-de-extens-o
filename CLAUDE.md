# Chrome Extension Builder

Este repositório é um **ambiente de desenvolvimento de extensões Chrome** com Manifest V3, assistido pelo Claude Code.

## Como funciona este projeto

O ponto de partida são apenas dois arquivos:

1. **`CLAUDE.md`** — este arquivo, que define as regras do projeto
2. **A skill `chrome-extension-builder`** — instalada no Claude Code, que transforma o Claude em especialista em extensões Chrome

A partir disso, **o Claude cria tudo automaticamente**: a pasta `extensions/`, o catálogo `EXTENSIONS.md`, e cada extensão solicitada.

## Inicialização automática

Quando o projeto ainda não tem a pasta `extensions/` ou o arquivo `EXTENSIONS.md`, o Claude deve criá-los antes de qualquer outra coisa:

- Criar a pasta `extensions/` (vazia, pronta para receber extensões)
- Criar o arquivo `EXTENSIONS.md` com o cabeçalho padrão abaixo:

```markdown
# Catálogo de Extensões

| Extensão | Descrição | Permissões | Tecnologias |
|----------|-----------|------------|-------------|
```

## Estrutura do repositório

```
<nome-do-repositorio>/
├── CLAUDE.md           # Instruções do projeto (este arquivo)
├── EXTENSIONS.md       # Catálogo de todas as extensões criadas
└── extensions/
    ├── <extensao-1>/
    ├── <extensao-2>/
    └── <extensao-n>/
```

## Estrutura padrão de uma extensão

Cada extensão fica em sua própria subpasta dentro de `extensions/` e é completamente independente:

```
extensions/<nome-kebab-case>/
├── manifest.json               # Manifest V3 — ponto de entrada obrigatório
├── background/
│   └── service-worker.js       # Lógica de background (MV3 exige Service Worker)
├── content/
│   ├── content.js              # Script injetado nas páginas
│   └── content.css             # Estilos injetados
├── popup/
│   ├── popup.html              # Interface do botão da extensão
│   ├── popup.js                # Lógica do popup
│   └── popup.css               # Estilos do popup
└── icons/
    ├── icon16.png
    ├── icon48.png
    └── icon128.png
```

Nem toda extensão precisa de todos esses arquivos — inclua apenas o que for necessário para a funcionalidade pedida.

## O que a skill `chrome-extension-builder` cobre

A skill instrui o Claude a agir como especialista em extensões Chrome e cobre:

- **Arquitetura MV3** — separação clara entre background, content scripts e popup
- **Chrome APIs** — uso correto de `chrome.storage`, `chrome.tabs`, `chrome.alarms`, `chrome.runtime`
- **Segurança** — CSP, prevenção de XSS, `web_accessible_resources`, mensagens seguras entre componentes
- **Performance** — evitar memory leaks, otimizar Service Workers, caching eficiente
- **UI/UX** — design funcional e acessível (ARIA, contraste, navegação por teclado)
- **i18n** — estrutura `_locales`, `chrome.i18n` API

## Princípios de desenvolvimento

- Manifest V3 obrigatório — sem exceções
- Permissões mínimas necessárias (principle of least privilege)
- JavaScript moderno (ES2020+); TypeScript aceito
- Cada extensão é autossuficiente — sem dependências entre pastas
- Preferir funções puras; evitar classes desnecessárias

## Ao criar uma nova extensão, o Claude deve

1. Criar a pasta `extensions/<nome-kebab-case>/` com todos os arquivos necessários
2. Garantir que `"manifest_version": 3` está declarado no `manifest.json`
3. Adicionar uma linha de resumo da extensão no `EXTENSIONS.md`

## Ao atualizar uma extensão existente, o Claude deve

1. Consultar `EXTENSIONS.md` para entender o que já existe
2. Editar apenas os arquivos relevantes dentro da pasta da extensão
3. Atualizar a linha correspondente no `EXTENSIONS.md` se necessário
