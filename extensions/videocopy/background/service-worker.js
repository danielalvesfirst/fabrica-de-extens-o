"use strict";

// VideoCopy - service worker (Manifest V3). Sem estado global importante:
// cada download vive numa conexao com o auxiliar local, que mantem o worker acordado.

const HOST = "com.videocopy.host";
const MENU_ID = "videocopy-copiar";
const SITES = [
  "x.com", "twitter.com", "reddit.com", "redd.it", "instagram.com",
  "facebook.com", "fb.watch", "tiktok.com", "threads.net", "threads.com",
];
const PADROES = [
  "https://x.com/*", "https://twitter.com/*", "https://*.reddit.com/*", "https://*.instagram.com/*",
  "https://*.facebook.com/*", "https://*.tiktok.com/*", "https://*.threads.net/*", "https://*.threads.com/*",
];
const BADGE = {
  preparando: ["…", "#6b7280"],
  baixando: [null, "#2563eb"],
  copiando: ["…", "#2563eb"],
  pronto: ["OK", "#16a34a"],
  erro: ["!", "#dc2626"],
};

const jobsAtivos = new Set(); // URLs em andamento (evita clique duplo no mesmo video)

function urlSuportada(url) {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && SITES.some((d) => u.hostname === d || u.hostname.endsWith("." + d));
  } catch {
    return false;
  }
}

function traduzirDesconexao(mensagem = "") {
  if (/not found/i.test(mensagem)) {
    return "O auxiliar local não está instalado. Rode scripts/install.sh e reinicie o Chrome.";
  }
  if (/forbidden/i.test(mensagem)) {
    return "O auxiliar local não autoriza esta extensão. Rode scripts/install.sh de novo.";
  }
  return "O auxiliar local foi encerrado inesperadamente.";
}

async function notificar(mensagem) {
  try {
    await chrome.notifications.create(`vc-${Date.now()}`, {
      type: "basic",
      iconUrl: "icons/icon128.png",
      title: "VideoCopy",
      message: mensagem,
    });
  } catch {
    /* notificacoes podem estar desativadas no sistema */
  }
}

async function marcarBadge(tabId, info) {
  const [texto, cor] = BADGE[info.estado] ?? ["", "#000000"];
  const final = info.estado === "baixando" && Number.isFinite(info.progresso) ? String(info.progresso) : texto ?? "";
  try {
    await chrome.action.setBadgeBackgroundColor({ tabId, color: cor });
    await chrome.action.setBadgeText({ tabId, text: final });
    if (info.estado === "pronto" || info.estado === "erro") {
      setTimeout(() => chrome.action.setBadgeText({ tabId, text: "" }).catch(() => {}), 8000);
    }
  } catch {
    /* aba fechada */
  }
}

function encaminhar(contexto, url, info) {
  marcarBadge(contexto.tabId, info);
  chrome.tabs
    .sendMessage(contexto.tabId, { tipo: "estado", url, ...info }, { frameId: contexto.frameId })
    .catch(() => {});
  if (info.estado === "pronto") {
    notificar("Vídeo pronto! Abra o WhatsApp Web e pressione Ctrl + V.");
  } else if (info.estado === "erro") {
    notificar(info.mensagem || "Não foi possível copiar o vídeo.");
  }
}

async function iniciar(url, tabId, frameId = 0) {
  const contexto = { tabId, frameId };
  if (!urlSuportada(url)) {
    encaminhar(contexto, url, { estado: "erro", mensagem: "Este site não é compatível com o VideoCopy." });
    return;
  }
  if (jobsAtivos.has(url)) return;
  jobsAtivos.add(url);

  const { usarCookies } = await chrome.storage.local.get({ usarCookies: false });
  let porta;
  try {
    porta = chrome.runtime.connectNative(HOST);
  } catch (erro) {
    jobsAtivos.delete(url);
    encaminhar(contexto, url, { estado: "erro", mensagem: traduzirDesconexao(String(erro)) });
    return;
  }

  porta.onMessage.addListener((msg) => {
    if (msg.tipo !== "estado") return;
    const { tipo, id, ...info } = msg;
    encaminhar(contexto, url, info);
    if (info.estado === "pronto" || info.estado === "erro") {
      jobsAtivos.delete(url);
      porta.disconnect();
    }
  });
  porta.onDisconnect.addListener(() => {
    const erro = chrome.runtime.lastError?.message;
    if (jobsAtivos.delete(url)) {
      encaminhar(contexto, url, { estado: "erro", mensagem: traduzirDesconexao(erro) });
    }
  });
  porta.postMessage({
    acao: "baixar",
    url,
    cookies: usarCookies ? "chrome" : null,
    id: crypto.randomUUID(),
  });
}

// Menu de contexto: so aparece quando o content script confirma que ha video sob o cursor.
chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: MENU_ID,
      title: "Copiar vídeo com VideoCopy",
      contexts: ["all"],
      documentUrlPatterns: PADROES,
      visible: false,
    });
  });
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId !== MENU_ID || !tab) return;
  const frameId = info.frameId ?? 0;
  let resposta = null;
  try {
    resposta = await chrome.tabs.sendMessage(tab.id, { acao: "url-do-ultimo-contexto" }, { frameId });
  } catch {
    /* content script ausente */
  }
  if (!resposta?.url) {
    notificar("Não encontrei um vídeo neste ponto. Use o botão sobre o vídeo.");
    return;
  }
  iniciar(resposta.url, tab.id, frameId);
});

chrome.runtime.onMessage.addListener((msg, sender) => {
  if (!sender.tab) return; // so aceita mensagens de content scripts
  if (msg.acao === "copiar" && typeof msg.url === "string") {
    iniciar(msg.url, sender.tab.id, sender.frameId ?? 0);
  } else if (msg.acao === "menu-visivel") {
    chrome.contextMenus.update(MENU_ID, { visible: Boolean(msg.visivel) }).catch(() => {});
  }
});
