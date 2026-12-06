// Testes de fumaca da extensao com "chrome" e DOM simulados (node --test tests/).
// Provam a logica de mensagens e estados. NAO substituem o teste no Chrome real.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { webcrypto } = require("node:crypto");

const RAIZ = path.resolve(__dirname, "..");
const ler = (p) => fs.readFileSync(path.join(RAIZ, p), "utf8");
const esperar = () => new Promise((r) => setImmediate(r));
// objetos criados dentro do vm tem outro prototipo: compara via JSON
const igual = (a, b) => assert.deepEqual(JSON.parse(JSON.stringify(a)), b);

// ---------- manifest ----------
test("manifest: MV3, permissoes minimas e arquivos existentes", () => {
  const m = JSON.parse(ler("manifest.json"));
  assert.equal(m.manifest_version, 3);
  igual([...m.permissions].sort(), ["contextMenus", "nativeMessaging", "notifications", "storage"]);
  assert.equal(m.host_permissions, undefined);
  const arquivos = [
    m.background.service_worker,
    m.action.default_popup,
    ...m.content_scripts[0].js,
    ...m.content_scripts[0].css,
    ...Object.values(m.icons),
  ];
  for (const a of arquivos) assert.ok(fs.existsSync(path.join(RAIZ, a)), `faltando: ${a}`);
  assert.ok(typeof m.key === "string" && m.key.length > 100);
});

// ---------- service worker ----------
function criarServiceWorker() {
  const portas = [];
  const chamadas = { tabs: [], notificacoes: [], menu: [] };
  const ouvintes = {};
  const evento = (nome) => ({ addListener: (f) => (ouvintes[nome] = [...(ouvintes[nome] || []), f]) });
  const chrome = {
    runtime: {
      onInstalled: evento("instalado"),
      onMessage: evento("mensagem"),
      lastError: undefined,
      connectNative(nome) {
        const porta = {
          nome, enviados: [], desconectou: false, msgs: [], desc: [],
          onMessage: { addListener: (f) => porta.msgs.push(f) },
          onDisconnect: { addListener: (f) => porta.desc.push(f) },
          postMessage: (m) => porta.enviados.push(m),
          disconnect: () => (porta.desconectou = true),
        };
        portas.push(porta);
        return porta;
      },
    },
    contextMenus: {
      removeAll: (cb) => cb(),
      create: (o) => chamadas.menu.push(["create", o]),
      update: (id, o) => { chamadas.menu.push(["update", id, o]); return Promise.resolve(); },
      onClicked: evento("menuClick"),
    },
    notifications: { create: (id, o) => { chamadas.notificacoes.push(o.message); return Promise.resolve(); } },
    action: { setBadgeText: () => Promise.resolve(), setBadgeBackgroundColor: () => Promise.resolve() },
    tabs: { sendMessage: (tabId, msg, opc) => { chamadas.tabs.push({ tabId, msg, opc }); return Promise.resolve(null); } },
    storage: { local: { get: async (d) => ({ ...d }) } },
  };
  const ctx = vm.createContext({ chrome, crypto: webcrypto, URL, setTimeout: () => 0, console });
  vm.runInContext(ler("background/service-worker.js"), ctx);
  return { chrome, portas, chamadas, ouvintes };
}

test("service worker: fluxo completo de um download", async () => {
  const sw = criarServiceWorker();
  const url = "https://x.com/a/status/1";
  sw.ouvintes.mensagem[0]({ acao: "copiar", url }, { tab: { id: 7 }, frameId: 0 });
  await esperar();
  assert.equal(sw.portas.length, 1);
  assert.equal(sw.portas[0].nome, "com.videocopy.host");
  assert.equal(sw.portas[0].enviados[0].acao, "baixar");
  assert.equal(sw.portas[0].enviados[0].url, url);
  assert.equal(sw.portas[0].enviados[0].cookies, null);

  sw.portas[0].msgs[0]({ tipo: "estado", estado: "baixando", progresso: 10, id: "x" });
  const ultimo = sw.chamadas.tabs.at(-1);
  assert.equal(ultimo.tabId, 7);
  igual(ultimo.msg, { tipo: "estado", url, estado: "baixando", progresso: 10 });

  sw.portas[0].msgs[0]({ tipo: "estado", estado: "pronto", arquivo: "v.mp4", expira_em: 600 });
  assert.ok(sw.portas[0].desconectou);
  assert.match(sw.chamadas.notificacoes.at(-1), /Ctrl \+ V/);
});

test("service worker: clique duplo no mesmo video abre so uma conexao", async () => {
  const sw = criarServiceWorker();
  const msg = { acao: "copiar", url: "https://x.com/a/status/1" };
  sw.ouvintes.mensagem[0](msg, { tab: { id: 1 }, frameId: 0 });
  sw.ouvintes.mensagem[0](msg, { tab: { id: 1 }, frameId: 0 });
  await esperar();
  assert.equal(sw.portas.length, 1);
});

test("service worker: site nao compativel e mensagens sem aba sao recusados", async () => {
  const sw = criarServiceWorker();
  sw.ouvintes.mensagem[0]({ acao: "copiar", url: "https://exemplo.com/v" }, { tab: { id: 1 }, frameId: 0 });
  sw.ouvintes.mensagem[0]({ acao: "copiar", url: "https://x.com/a/status/1" }, {}); // sem sender.tab
  await esperar();
  assert.equal(sw.portas.length, 0);
  assert.equal(sw.chamadas.tabs.at(-1).msg.estado, "erro");
});

test("service worker: auxiliar nao instalado vira mensagem clara", async () => {
  const sw = criarServiceWorker();
  sw.ouvintes.mensagem[0]({ acao: "copiar", url: "https://x.com/a/status/9" }, { tab: { id: 2 }, frameId: 0 });
  await esperar();
  sw.chrome.runtime.lastError = { message: "Specified native messaging host not found." };
  sw.portas[0].desc[0]();
  const msg = sw.chamadas.tabs.at(-1).msg;
  assert.equal(msg.estado, "erro");
  assert.match(msg.mensagem, /install\.sh/);
});

test("service worker: menu de contexto comeca oculto e alterna visibilidade", async () => {
  const sw = criarServiceWorker();
  sw.ouvintes.instalado[0]();
  const criado = sw.chamadas.menu.find((c) => c[0] === "create")[1];
  assert.equal(criado.visible, false);
  assert.equal(criado.title, "Copiar vídeo com VideoCopy");
  sw.ouvintes.mensagem[0]({ acao: "menu-visivel", visivel: true }, { tab: { id: 1 } });
  igual(sw.chamadas.menu.at(-1), ["update", "videocopy-copiar", { visible: true }]);
});

// ---------- content script ----------
function criarPagina(urlPagina = "https://x.com/user/status/123") {
  const u = new URL(urlPagina);
  const criados = [];
  const novoEl = (tag) => {
    const el = {
      tag, dataset: {}, style: {}, ouvintes: {}, filhos: [], hidden: false, disabled: false,
      textContent: "", className: "", isConnected: true,
      append(...f) { this.filhos.push(...f); },
      appendChild(f) { this.filhos.push(f); return f; },
      addEventListener(t, f) { (this.ouvintes[t] ||= []).push(f); },
    };
    criados.push(el);
    return el;
  };
  class HTMLVideoElement {}
  const video = Object.assign(new HTMLVideoElement(), {
    isConnected: true, parentElement: null,
    getBoundingClientRect: () => ({ top: 100, left: 100, right: 500, bottom: 400, width: 400, height: 300 }),
    matches: () => false,
    getRootNode: () => ({ host: null }),
  });
  const document = {
    createElement: novoEl,
    documentElement: novoEl("html"),
    ouvintes: {},
    addEventListener(t, f) { (this.ouvintes[t] ||= []).push(f); },
    elementsFromPoint: () => [video],
  };
  const enviados = [];
  const msgOuvintes = [];
  const chrome = {
    runtime: {
      id: "abc",
      sendMessage: (m) => { enviados.push(m); return Promise.resolve(); },
      onMessage: { addListener: (f) => msgOuvintes.push(f) },
    },
  };
  const janela = {
    document, chrome, HTMLVideoElement, innerWidth: 1200, innerHeight: 800,
    location: { hostname: u.hostname, pathname: u.pathname, search: u.search, href: u.href },
    requestAnimationFrame: (f) => f(), setTimeout: () => 1, clearTimeout: () => {},
    addEventListener: () => {}, URL,
  };
  janela.window = janela;
  vm.createContext(janela);
  vm.runInContext(ler("content/content.js"), janela);
  const botao = criados.find((e) => e.tag === "button");
  const [rotulo, detalhe] = criados.filter((e) => e.tag === "span");
  return { botao, rotulo, detalhe, document, enviados, msgOuvintes, video };
}

test("content script: botao aparece sobre o video e envia a URL da publicacao", () => {
  const p = criarPagina();
  assert.equal(p.botao.hidden, true);
  p.document.ouvintes.mousemove[0]({ clientX: 150, clientY: 150 });
  assert.equal(p.botao.hidden, false);
  assert.equal(p.rotulo.textContent, "Copiar vídeo");
  p.botao.ouvintes.click[0]({ preventDefault() {}, stopPropagation() {} });
  igual(p.enviados.at(-1), { acao: "copiar", url: "https://x.com/user/status/123" });
  assert.equal(p.rotulo.textContent, "Preparando…");
  assert.equal(p.botao.disabled, true);
});

test("content script: estados de progresso, pronto e erro", () => {
  const p = criarPagina();
  p.document.ouvintes.mousemove[0]({ clientX: 150, clientY: 150 });
  const url = "https://x.com/user/status/123";
  p.msgOuvintes[0]({ tipo: "estado", url, estado: "baixando", progresso: 45 });
  assert.equal(p.rotulo.textContent, "Baixando 45%");
  p.msgOuvintes[0]({ tipo: "estado", url, estado: "copiando", progresso: 100 });
  assert.equal(p.rotulo.textContent, "Copiando…");
  p.msgOuvintes[0]({ tipo: "estado", url, estado: "pronto" });
  assert.equal(p.rotulo.textContent, "Pronto para colar (Ctrl+V)");
  p.msgOuvintes[0]({ tipo: "estado", url, estado: "erro", mensagem: "O vídeo está indisponível." });
  assert.equal(p.botao.dataset.estado, "erro");
  assert.equal(p.detalhe.textContent, "O vídeo está indisponível.");
  assert.equal(p.botao.disabled, false); // pode tentar de novo
});

test("content script: menu de contexto informa video e devolve a URL", () => {
  const p = criarPagina();
  p.document.ouvintes.contextmenu[0]({ clientX: 150, clientY: 150 });
  igual(p.enviados.at(-1), { acao: "menu-visivel", visivel: true });
  let resposta;
  p.msgOuvintes[0]({ acao: "url-do-ultimo-contexto" }, {}, (r) => (resposta = r));
  assert.equal(resposta.url, "https://x.com/user/status/123");
});

test("content script: sem video sob o cursor, menu fica oculto", () => {
  const p = criarPagina();
  p.document.elementsFromPoint = () => [];
  p.document.ouvintes.contextmenu[0]({ clientX: 5, clientY: 5 });
  igual(p.enviados.at(-1), { acao: "menu-visivel", visivel: false });
});
