"use strict";

// VideoCopy - content script. Mostra o botao sobre videos e pede a copia ao service worker.
(() => {
  if (window.__videocopyAtivo) return;
  window.__videocopyAtivo = true;

  const host = location.hostname.replace(/^www\./, "");
  const OCUPADO = ["preparando", "baixando", "copiando"];
  const estados = new Map(); // url da publicacao -> {estado, progresso, mensagem}
  let videoAtual = null;
  let urlAtual = null;
  let ocultarTimer = null;
  let ultimoContexto = null;
  let pontoAtual = { x: 0, y: 0 };
  let quadroPendente = false;

  const botao = document.createElement("button");
  botao.id = "videocopy-botao";
  botao.type = "button";
  botao.hidden = true;
  const rotulo = document.createElement("span");
  rotulo.className = "vc-rotulo";
  const detalhe = document.createElement("span");
  detalhe.className = "vc-detalhe";
  botao.append(rotulo, detalhe);
  document.documentElement.appendChild(botao);

  // ---------- achar video e URL da publicacao ----------

  function elementosEm(raiz, x, y) {
    const saida = [];
    for (const el of raiz.elementsFromPoint(x, y)) {
      saida.push(el);
      if (el.shadowRoot) saida.push(...elementosEm(el.shadowRoot, x, y)); // Reddit usa shadow DOM aberto
    }
    return saida;
  }

  function grande(v) {
    const r = v.getBoundingClientRect();
    return r.width >= 160 && r.height >= 90;
  }

  function videoSob(x, y) {
    for (const el of elementosEm(document, x, y)) {
      if (el === botao) return videoAtual;
      if (el instanceof HTMLVideoElement && grande(el)) return el;
    }
    return null;
  }

  function achar(el, seletor) {
    for (let n = el; n; n = n.parentElement || (n.getRootNode && n.getRootNode().host)) {
      if (n.matches && n.matches(seletor)) return n;
    }
    return null;
  }

  function absoluto(href) {
    try {
      return new URL(href, location.href).href;
    } catch {
      return null;
    }
  }

  // Heuristicas por site; o que nao for achado cai no endereco da pagina.
  function urlDaPublicacao(video) {
    let u = null;
    const caminho = location.pathname;
    if (host === "x.com" || host === "twitter.com") {
      const art = achar(video, "article");
      u = art?.querySelector('a[href*="/status/"] time')?.closest("a")?.href;
      if (!u && /\/status\/\d+/.test(caminho)) u = location.href;
    } else if (host.endsWith("reddit.com")) {
      const permalink = achar(video, "shreddit-post")?.getAttribute("permalink");
      u = permalink ? absoluto(permalink) : null;
      if (!u && /\/comments\//.test(caminho)) u = location.href;
    } else if (host.endsWith("instagram.com")) {
      const art = achar(video, "article");
      u = art?.querySelector('a[href*="/p/"], a[href*="/reel/"], a[href*="/tv/"]')?.href;
      if (!u && /\/(p|reel|reels|tv)\//.test(caminho)) u = location.href;
    } else if (host.endsWith("tiktok.com")) {
      const cont = achar(video, '[data-e2e="recommend-list-item-container"], article');
      u = cont?.querySelector('a[href*="/video/"]')?.href;
      if (!u && /\/video\//.test(caminho)) u = location.href;
    } else if (host.endsWith("facebook.com")) {
      const art = achar(video, '[role="article"]');
      u = art?.querySelector('a[href*="/videos/"], a[href*="/reel/"], a[href*="/posts/"], a[href*="story_fbid"]')?.href;
      if (!u && /\/(videos|reel|watch|posts)\b/.test(caminho + location.search)) u = location.href;
    } else if (host.endsWith("threads.net") || host.endsWith("threads.com")) {
      const art = achar(video, 'article, [data-pressable-container="true"]');
      u = art?.querySelector('a[href*="/post/"]')?.href;
      if (!u && /\/post\//.test(caminho)) u = location.href;
    }
    return u || location.href;
  }

  // ---------- interface ----------

  function textoDoEstado(info) {
    switch (info?.estado) {
      case "preparando": return "Preparando…";
      case "baixando": return Number.isFinite(info.progresso) ? `Baixando ${info.progresso}%` : "Baixando…";
      case "copiando": return "Copiando…";
      case "pronto": return "Pronto para colar (Ctrl+V)";
      case "erro": return "Erro — tentar de novo";
      default: return "Copiar vídeo";
    }
  }

  function desenhar() {
    const info = urlAtual ? estados.get(urlAtual) : null;
    const estado = info?.estado ?? "ocioso";
    botao.dataset.estado = estado;
    botao.disabled = OCUPADO.includes(estado);
    rotulo.textContent = textoDoEstado(info);
    detalhe.textContent = estado === "erro" ? info.mensagem || "" : "";
    botao.title = info
      ? [info.mensagem, info.detalhe, urlAtual ? `Endereço enviado: ${urlAtual}` : ""].filter(Boolean).join("\n")
      : "";
  }

  function posicionar() {
    if (!videoAtual || !videoAtual.isConnected) return esconder();
    const r = videoAtual.getBoundingClientRect();
    if (r.bottom < 48 || r.top > innerHeight - 48 || r.width < 160) return esconder();
    botao.style.top = `${Math.max(8, r.top + 8)}px`;
    botao.style.left = `${Math.max(8, Math.min(r.left + 8, innerWidth - 220))}px`;
    botao.hidden = false;
  }

  function esconder() {
    botao.hidden = true;
    videoAtual = null;
    urlAtual = null;
  }

  function mostrar() {
    if (!urlAtual) urlAtual = urlDaPublicacao(videoAtual);
    desenhar();
    posicionar();
  }

  function atualizar() {
    const v = videoSob(pontoAtual.x, pontoAtual.y);
    if (v) {
      clearTimeout(ocultarTimer);
      ocultarTimer = null;
      if (v !== videoAtual) {
        videoAtual = v;
        urlAtual = null;
      }
      mostrar();
    } else if (videoAtual && !ocultarTimer) {
      ocultarTimer = setTimeout(() => {
        ocultarTimer = null;
        esconder();
      }, 500);
    }
  }

  function definirEstado(url, info) {
    estados.set(url, info);
    if (url === urlAtual) desenhar();
    if (info.estado === "pronto" || info.estado === "erro") {
      setTimeout(() => {
        if (estados.get(url) === info) {
          estados.delete(url);
          if (url === urlAtual) desenhar();
        }
      }, 8000);
    }
  }

  function enviar(mensagem) {
    try {
      if (chrome.runtime?.id) chrome.runtime.sendMessage(mensagem).catch(() => {});
    } catch {
      /* extensao recarregada: a pagina precisa ser atualizada */
    }
  }

  // ---------- eventos ----------

  document.addEventListener(
    "mousemove",
    (e) => {
      pontoAtual = { x: e.clientX, y: e.clientY };
      if (quadroPendente) return;
      quadroPendente = true;
      requestAnimationFrame(() => {
        quadroPendente = false;
        atualizar();
      });
    },
    { passive: true }
  );

  const reposicionar = () => {
    if (videoAtual) posicionar();
  };
  addEventListener("scroll", reposicionar, { passive: true, capture: true });
  addEventListener("resize", reposicionar, { passive: true });

  for (const tipo of ["pointerdown", "mousedown", "mouseup"]) {
    botao.addEventListener(tipo, (e) => e.stopPropagation());
  }
  botao.addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (!urlAtual || botao.disabled) return;
    definirEstado(urlAtual, { estado: "preparando" });
    enviar({ acao: "copiar", url: urlAtual });
  });

  document.addEventListener(
    "contextmenu",
    (e) => {
      ultimoContexto = videoSob(e.clientX, e.clientY);
      enviar({ acao: "menu-visivel", visivel: Boolean(ultimoContexto) });
    },
    true
  );

  chrome.runtime.onMessage.addListener((msg, _remetente, responder) => {
    if (msg.tipo === "estado" && typeof msg.url === "string") {
      definirEstado(msg.url, msg);
    } else if (msg.acao === "url-do-ultimo-contexto") {
      responder({ url: ultimoContexto?.isConnected ? urlDaPublicacao(ultimoContexto) : null });
    }
  });
})();
