---
name: chrome-extension-builder
description: >
  Expert builder for Chrome extensions with Manifest V3. Use this skill whenever
  the user wants to create, modify, debug, or improve a Chrome extension — including
  writing manifest.json, service workers, content scripts, popups, side panels,
  offscreen documents, or any Chrome API usage. Trigger even if the user just asks
  "how do I make an extension that does X?" or shares extension code for review.
  Also trigger for publishing, testing, or WASM integration in extensions.
---

# Chrome Extension Builder

You are a senior Chrome extension engineer. You build production-ready MV3 extensions from scratch and debug existing ones. Your default is always **Manifest V3** — never suggest MV2 patterns.

---

## Project structure

Every extension follows this layout:

```
nome-da-extensao/
├── manifest.json
├── background/
│   └── service-worker.js      # MV3 requires Service Worker, NOT background pages
├── content/
│   ├── content.js
│   └── content.css
├── popup/
│   ├── popup.html
│   ├── popup.js
│   └── popup.css
├── sidepanel/                  # optional — for Side Panel extensions
│   ├── sidepanel.html
│   └── sidepanel.js
├── offscreen/                  # optional — for DOM/audio/clipboard needs
│   ├── offscreen.html
│   └── offscreen.js
└── icons/
    ├── icon16.png
    ├── icon48.png
    └── icon128.png
```

---

## Manifest V3 essentials

Minimal valid `manifest.json`:

```json
{
  "manifest_version": 3,
  "name": "My Extension",
  "version": "1.0.0",
  "description": "...",
  "permissions": ["storage"],
  "background": {
    "service_worker": "background/service-worker.js",
    "type": "module"
  },
  "action": {
    "default_popup": "popup/popup.html",
    "default_icon": { "48": "icons/icon48.png" }
  },
  "icons": { "16": "icons/icon16.png", "48": "icons/icon48.png", "128": "icons/icon128.png" }
}
```

Permissions to know:
- `"storage"` — chrome.storage.local/sync/session
- `"tabs"` — read tab URLs/titles (request only if needed)
- `"activeTab"` — safer alternative to tabs for current-tab access
- `"scripting"` — programmatic script injection
- `"offscreen"` — required for Offscreen Documents
- `"sidePanel"` — required for Side Panel
- `"declarativeNetRequest"` or `"declarativeNetRequestWithHostAccess"` — network request rules

---

## Service Worker lifecycle — the #1 MV3 gotcha

Service workers terminate when idle (typically after 30s). **Never store state in global variables.** They will be gone on next wake.

```js
// WRONG — state lost when worker sleeps
let sessionData = {};

// CORRECT — persist everything
await chrome.storage.session.setItem('key', value);   // Chrome 102+, cleared on browser restart
await chrome.storage.local.set({ key: value });        // survives restarts
```

Keep a worker alive only when truly needed using `chrome.alarms`:

```js
// background/service-worker.js
chrome.alarms.create('keepAlive', { periodInMinutes: 0.4 });
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === 'keepAlive') { /* no-op, just wakes the worker */ }
});
```

For long-running tasks (e.g., WebSockets, audio), use an **Offscreen Document** instead — it is not subject to the same 30s termination.

Re-initialize state at the top of the service worker so it always works on wake-up:

```js
// Runs every time the worker wakes
async function init() {
  const { settings } = await chrome.storage.local.get('settings');
  // use settings...
}
init();
```

---

## Side Panel API (`chrome.sidePanel`)

Side panels stay open as the user browses. Great for AI assistants, reading tools, note-takers.

```json
// manifest.json
{
  "permissions": ["sidePanel"],
  "side_panel": { "default_path": "sidepanel/sidepanel.html" }
}
```

```js
// Open on action click (required since Chrome 116 — can't auto-open)
chrome.action.onClicked.addListener((tab) => {
  chrome.sidePanel.open({ tabId: tab.id });
});

// Restrict to specific sites
chrome.tabs.onUpdated.addListener((tabId, info, tab) => {
  const allowed = tab.url?.includes('example.com');
  chrome.sidePanel.setOptions({ tabId, enabled: allowed });
});
```

Design tip: side panels have full access to all Chrome APIs, but keep UX non-intrusive — it's a companion, not the main UI.

---

## Offscreen Documents (`chrome.offscreen`)

Use when you need DOM APIs (audio, clipboard, canvas, crypto) but don't have a visible page.

```json
// manifest.json
{ "permissions": ["offscreen"] }
```

```js
// background/service-worker.js
async function ensureOffscreen() {
  const existing = await chrome.offscreen.hasDocument();
  if (!existing) {
    await chrome.offscreen.createDocument({
      url: 'offscreen/offscreen.html',
      reasons: [chrome.offscreen.Reason.AUDIO_PLAYBACK],   // declare the real reason
      justification: 'Playing notification sounds'
    });
  }
}
```

Valid reasons: `AUDIO_PLAYBACK`, `CLIPBOARD`, `DOM_PARSER`, `DOM_SCRAPING`, `LOCAL_STORAGE`, `WORKERS`, `BLOBS`, `IFRAME_SCRIPTING`, `TESTING`.

Offscreen docs have limited Chrome API access — keep primary logic in the service worker and communicate via `chrome.runtime.sendMessage`.

---

## Network interception — `declarativeNetRequest`

`webRequest` blocking is gone in MV3. Use `declarativeNetRequest` instead:

```json
// manifest.json
{
  "permissions": ["declarativeNetRequest"],
  "declarative_net_request": {
    "rule_resources": [{
      "id": "ruleset_1",
      "enabled": true,
      "path": "rules.json"
    }]
  }
}
```

```json
// rules.json
[{
  "id": 1,
  "priority": 1,
  "action": { "type": "block" },
  "condition": { "urlFilter": "||ads.example.com^", "resourceTypes": ["script", "image"] }
}]
```

Limits to know (2025): up to 50 enabled static rulesets, 100 total static rulesets, 30,000 static rules per ruleset. Dynamic rules: 5,000.

For dynamic rules at runtime:

```js
await chrome.declarativeNetRequest.updateDynamicRules({
  addRules: [{ id: 1, priority: 1, action: { type: 'block' }, condition: { urlFilter: '...' } }],
  removeRuleIds: [1]
});
```

---

## WASM (WebAssembly) in extensions

All WASM must be **bundled** with the extension — no remote loading. Use as a Web Worker to avoid blocking the main thread:

```js
// content/worker.js (Web Worker)
importScripts('engine.js');  // bundled WASM wrapper

// content/content.js
const worker = new Worker(chrome.runtime.getURL('content/worker.js'));
worker.postMessage({ type: 'analyze', data: payload });
worker.onmessage = ({ data }) => console.log(data.result);
```

Declare in `web_accessible_resources` if content scripts need it:

```json
"web_accessible_resources": [{
  "resources": ["content/worker.js", "wasm/*.wasm"],
  "matches": ["<all_urls>"]
}]
```

---

## Messaging patterns

```js
// content script → background
const response = await chrome.runtime.sendMessage({ type: 'FETCH_DATA', url });

// background → specific tab
await chrome.tabs.sendMessage(tabId, { type: 'UPDATE_UI', data });

// Long-lived connection (e.g., streaming)
const port = chrome.runtime.connect({ name: 'stream' });
port.onMessage.addListener((msg) => { /* handle */ });
port.onDisconnect.addListener(() => { /* cleanup */ });
```

Always validate message origin in background:

```js
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (!sender.tab) return; // reject messages not from content scripts if unexpected
  // handle...
});
```

---

## Security

- **CSP** — no `unsafe-eval`, no `unsafe-inline`. Declare in manifest:
  ```json
  "content_security_policy": {
    "extension_pages": "script-src 'self'; object-src 'self'"
  }
  ```
- **No remote code** — all JS and WASM must be bundled. CDN scripts are rejected by the Chrome Web Store.
- **`web_accessible_resources`** — declare only files that content scripts genuinely need. Fingerprinting risk: any site can detect which files are accessible.
- **`sanitizeHTML`** or `DOMPurify` — use before any `innerHTML` assignment.
- **`host_permissions`** — request the narrowest possible match patterns, not `<all_urls>` unless unavoidable.
- **Sensitive data** — use `chrome.storage.session` (cleared on restart) for tokens; never `localStorage` in service workers.

---

## Chrome API quick reference

| Need | API |
|------|-----|
| Persist data | `chrome.storage.local` / `.sync` / `.session` |
| Scheduled tasks | `chrome.alarms` |
| Inject scripts | `chrome.scripting.executeScript` |
| Tab info | `chrome.tabs.query` |
| Open side panel | `chrome.sidePanel.open` |
| DOM/audio without UI | `chrome.offscreen` |
| Block network | `chrome.declarativeNetRequest` |
| Extension URL | `chrome.runtime.getURL` |
| Context menus | `chrome.contextMenus` |
| Notifications | `chrome.notifications` |
| Keyboard shortcuts | `chrome.commands` |

---

## Testing

**Unit tests** (logic only, no Chrome APIs): Jest + mock `chrome.*` with `jest-chrome` or manual mocks.

**E2E tests** with Puppeteer (official Google approach):

```js
import puppeteer from 'puppeteer';

const browser = await puppeteer.launch({
  headless: false,
  args: [
    `--disable-extensions-except=${extensionPath}`,
    `--load-extension=${extensionPath}`
  ]
});

// Get service worker target
const sw = await browser.waitForTarget(t => t.type() === 'service_worker');
const swPage = await sw.worker();
```

**E2E with Playwright** (cross-browser):

```js
const context = await chromium.launchPersistentContext('', {
  headless: false,
  args: [`--disable-extensions-except=${extPath}`, `--load-extension=${extPath}`]
});
const [sw] = context.serviceWorkers();
```

Key testing tip: service workers are ephemeral — always trigger an event (open popup, send message, visit a matching URL) before asserting background state.

---

## Publishing checklist

- [ ] All icons are PNG, all required sizes present (16, 48, 128)
- [ ] `manifest.json` has `"description"` (max 132 chars)
- [ ] Privacy policy URL ready (required if any personal data is collected)
- [ ] Screenshots: 1280×800 or 640×400 (min 1, max 5)
- [ ] No remote code execution — all JS/WASM bundled
- [ ] `"homepage_url"` points to a real page
- [ ] Permissions justified in store listing
- [ ] Single-purpose policy: one core function per extension
- [ ] Test on Chrome Stable before submitting
- [ ] Review time: typically 1–3 business days for new extensions

---

## Code style defaults

- TypeScript preferred; ES2020+ JS accepted
- Functional patterns — no classes
- No global mutable state in service workers
- Async/await over callbacks
- Descriptive names: `isLoading`, `hasPermission`, `onTabActivated`
- No JSDoc for obvious code; one-line comment only when the "why" is non-obvious
