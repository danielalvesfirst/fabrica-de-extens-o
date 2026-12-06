"use strict";

const HOST = "com.videocopy.host";
const status = document.getElementById("status");
const ajuda = document.getElementById("ajuda");
const cookies = document.getElementById("cookies");

async function verificarAuxiliar() {
  try {
    const resposta = await chrome.runtime.sendNativeMessage(HOST, { acao: "ping" });
    if (resposta?.tipo !== "pong") throw new Error("resposta inesperada");
    status.className = "status status-ok";
    status.textContent = `Auxiliar local conectado (v${resposta.versao}).`;
  } catch (erro) {
    status.className = "status status-erro";
    status.textContent = "Auxiliar local não encontrado.";
    ajuda.hidden = false;
    ajuda.textContent = "Rode scripts/install.sh na pasta do VideoCopy e reinicie o Chrome.";
  }
}

async function carregarOpcoes() {
  const { usarCookies } = await chrome.storage.local.get({ usarCookies: false });
  cookies.checked = usarCookies;
}

cookies.addEventListener("change", () => {
  chrome.storage.local.set({ usarCookies: cookies.checked });
});

carregarOpcoes();
verificarAuxiliar();
