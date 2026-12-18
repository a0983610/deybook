/* ============================================================
   擴充頁的後台（見 開發筆記 D217、D219）：擴充的程式在獨立程序（page-host.js）一直跑，一個擴充最多一個程序。
   - 第一次要用（畫面叫 page:start 或 page:call）才開；擴充停用／重新啟用／刪掉才關（D217）。
     daybook 正常關掉時 Electron 自己會把 utilityProcess 關掉，這裡不另外關（D219：拿掉另外關的那段，E165 照樣過）
   - 畫面叫指令 → 這裡 → 後台；後台主動送的（ctx.post）→ 這裡 → 畫面（page:event）
   - 後台當掉：等著的都回錯、畫面收到 exit；下一次叫再開一個新的
   擴充頁的畫面（extpage: 網址、塞進網頁的監聽、頁籤列要的清單、選資料夾、重新載入）也在這（D221）
   ============================================================ */
'use strict';
const fs = require('fs');
const path = require('path');
const { L } = require('../shared/i18n.js');

/* 開一個擴充的後台。fork(ext) 回傳 utilityProcess 那種子程序：postMessage、on('message')、on('exit')、kill。
   ext：scan 出來的那一個（name、displayName、file）；dataDir：給它存東西的資料夾。回傳：
     ready：開好了（require、activate 跑完）；開不起來、超過 startMs 就 reject（程序關掉）
     call(command, args) → 指令回的（照 JSON 轉過）；丟錯、超過 callMs 就 reject。逾時不關程序：可能只是那個指令慢，別的指令照樣能叫
     kill()、alive()
   onEvent(event, data)：後台 ctx.post 送的；onExit(code)：程序結束了（自己結束、當掉、被 kill 都算） */
function startPageHost(fork, ext, { dataDir, startMs = 10000, callMs = 30000, onEvent, onExit }) {
  const child = fork(ext);
  let alive = true, seq = 0, starting = null;
  const pending = new Map();   // 等著回的指令：id → { resolve, reject, timer }
  const ready = new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      starting = null;
      child.kill();
      reject(new Error(L('擴充「{name}」的後台開太久（超過 {sec} 秒），已經停掉', { name: ext.displayName, sec: startMs / 1000 })));
    }, startMs);
    starting = { resolve: () => { clearTimeout(timer); resolve(); }, reject: e => { clearTimeout(timer); reject(e); } };
  });
  const takeStarting = () => { const s = starting; starting = null; return s; };
  child.on('message', m => {
    if (!m || typeof m !== 'object') return;
    if (m.type === 'ready') { const s = takeStarting(); if (s) s.resolve(); return; }
    if (m.type === 'failed') {
      const s = takeStarting();
      if (!s) return;
      child.kill();
      s.reject(new Error(L('擴充「{name}」的後台開不起來：{error}', { name: ext.displayName, error: m.error })));
      return;
    }
    if (m.type === 'reply') {
      const p = pending.get(m.id);
      if (!p) return;   // 已經逾時回錯了
      pending.delete(m.id);
      clearTimeout(p.timer);
      if (m.ok) p.resolve(m.value);
      else p.reject(new Error(L('擴充「{name}」的指令「{command}」出錯：{error}', { name: ext.displayName, command: p.command, error: m.error })));
      return;
    }
    if (m.type === 'event') onEvent(m.event, m.data);
  });
  child.on('exit', code => {
    alive = false;
    const err = new Error(L('擴充「{name}」的後台結束了（exit {code}）', { name: ext.displayName, code }));
    const s = takeStarting();
    if (s) s.reject(err);
    for (const p of pending.values()) { clearTimeout(p.timer); p.reject(err); }
    pending.clear();
    onExit(code);
  });
  child.postMessage({ type: 'start', file: ext.file, name: ext.name, dataDir });
  const call = async (command, args) => {
    await ready;
    if (!alive) throw new Error(L('擴充「{name}」的後台已經結束了', { name: ext.displayName }));
    return new Promise((resolve, reject) => {
      const id = ++seq;
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(L('擴充「{name}」的指令「{command}」超過 {sec} 秒沒回', { name: ext.displayName, command, sec: callMs / 1000 })));
      }, callMs);
      pending.set(id, { resolve, reject, timer, command });
      child.postMessage({ type: 'call', id, command, args: args === undefined ? null : args });
    });
  };
  return { ready, call, kill: () => { if (alive) child.kill(); }, alive: () => alive };
}

/* 管全部擴充的後台，一個擴充最多一個。
   find(name)：scan 出來、已啟用、有 pages 的那一個（沒有回 null）；fork 同上；dataRoot()：存東西的資料夾放在它底下，一個擴充一個 <name>；
   send(payload)：給畫面的 { ext, type: 'event', event, data } 或 { ext, type: 'exit', code }。startMs、callMs 測試調短用 */
function createPages({ find, fork, dataRoot, send, startMs, callMs }) {
  const hosts = new Map();
  const ensure = name => {
    const had = hosts.get(name);
    if (had && had.alive()) return had;
    const ext = find(name);
    if (!ext) throw new Error(L('擴充「{name}」沒有啟用，或沒有提供擴充頁', { name }));
    const dataDir = path.join(dataRoot(), ext.name);
    fs.mkdirSync(dataDir, { recursive: true });
    const h = startPageHost(fork, ext, {
      dataDir, startMs, callMs,
      onEvent: (event, data) => send({ ext: name, type: 'event', event, data }),
      onExit: code => {
        if (hosts.get(name) === h) hosts.delete(name);
        send({ ext: name, type: 'exit', code });
      },
    });
    hosts.set(name, h);
    return h;
  };
  return {
    start: async name => { await ensure(name).ready; },
    call: async (name, command, args) => ensure(name).call(command, args),
    stop: name => { const h = hosts.get(name); if (h) { hosts.delete(name); h.kill(); } },
  };
}

/* ---------- 擴充頁的畫面（D221）：extpage://<擴充的 name>/<路徑>，在畫面的沙盒 iframe 裡開 ----------
   一個擴充一個來源（name 當 host）：localStorage 各用各的、碰不到 daybook 的畫面（file://，不同來源）。只給已啟用、有擴充頁的擴充資料夾裡的檔；
   _daybook/page.js 是 daybook 給的（src/page-api.js：叫後台、收事件、選資料夾、跳提示、顏色字型）。
   網頁加 CSP：只認自己（同一個擴充）和 data: 的程式、樣式、圖、字型；不連到外面（D217：連網交給後台） */
const PAGE_CSP = "default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; media-src 'self' data:";
const tabOf = (name, id) => `x_${name}_${id}`;   // 頁籤列的 id：name、id 只有英文小寫、數字、-，用 _ 接不會撞（D218 的選擇器、CSS 變數名直接用）
const pageUrl = (name, rel) => `extpage://${name}/${rel.split('/').map(encodeURIComponent).join('/')}`;
/* 網頁載入後主程序塞進去的監聽（照文件檢視的 DOC_HOOKS，D148、D160、D168、D191）：記使用者最後一次真的點、按鍵的時間（網頁要開網址時問，使用者點的才開）；
   點下去通知畫面（選單照「點外面」收起來，D164）；Ctrl+W 攔掉（預設選單會關掉整個視窗）；F1 叫出快捷鍵表；Ctrl+1～9、Alt+1～9 換頁籤 */
const PAGE_HOOKS = `if (!window.__daybookHooks) {
  window.__daybookHooks = 1;
  for (const t of ['pointerdown', 'keydown']) addEventListener(t, e => { if (e.isTrusted) window.__daybookInput = Date.now(); }, true);
  addEventListener('pointerdown', e => { if (e.isTrusted) parent.postMessage({ daybook: 'down' }, '*'); }, true);
  addEventListener('keydown', e => {
    if (!e.isTrusted) return;
    if (e.ctrlKey && !e.altKey && !e.shiftKey && /^w$/i.test(e.key)) e.preventDefault();
    else if (e.key === 'F1' && !e.ctrlKey && !e.altKey && !e.shiftKey) { e.preventDefault(); parent.postMessage({ daybook: 'help' }, '*'); }
    else if (!e.shiftKey && (e.ctrlKey && !e.altKey || e.altKey && !e.ctrlKey && /^Digit[1-9]$/.test(e.code)) && /^[1-9]$/.test(e.key)) { e.preventDefault(); parent.postMessage({ daybook: 'actkey', key: e.key }, '*'); }
  }, true);
} 1`;

/* 畫面叫的 handler（main.js 啟動時叫一次）。name 是擴充的 name；Electron 在這裡才 require：parser 測試直接 require 這支，不帶 Electron。
   給的是 main.js 的：pages（createPages 的）、find(name)（已啟用、有擴充頁的那個擴充）、enabled()（全部已啟用、有擴充頁的）、win、pickDir(title)（選資料夾的視窗）。
   回 serve（extpage: 網址）、PAGE_HOOKS（開視窗時掛） */
function setupIpc({ pages, find, enabled, win, pickDir }) {
  const { ipcMain } = require('electron');
  const { mimeOf } = require('./md-view.js');
  ipcMain.handle('page:start', (_, name) => pages.start(String(name)));
  ipcMain.handle('page:call', (_, name, command, args) => pages.call(String(name), String(command), args));
  // 頁籤列的擴充頁（D221）：已啟用的擴充提供的每一頁；圖示讀成 data: 網址（畫面拿來當遮罩，照頁籤列的顏色畫）
  ipcMain.handle('page:list', () => enabled().flatMap(x => x.pages.map(p => ({
    tab: tabOf(x.name, p.id), ext: x.name, extLabel: x.displayName, ver: x.version, label: p.label, url: pageUrl(x.name, p.page),
    icon: p.icon ? 'data:image/svg+xml;base64,' + fs.readFileSync(path.join(x.dir, p.icon)).toString('base64') : null,
  }))));
  // 頁籤按右鍵「重新載入」（D221）：關掉後台；畫面接著重新載入網頁，網頁一叫就開新的（吃到改過的程式檔）
  ipcMain.handle('page:restart', (_, name) => pages.stop(String(name)));
  // 擴充頁要選資料夾（D221）：只給已啟用的；取消回 null
  ipcMain.handle('page:pickFolder', async (_, name, title) => {
    if (!find(String(name))) throw new Error(L('擴充「{name}」沒有啟用，或沒有提供擴充頁', { name }));
    return pickDir(win(), typeof title === 'string' && title.trim() ? title : L('選擇資料夾'));
  });
  const PAGE_API_SRC = fs.readFileSync(path.join(__dirname, '..', 'page-api.js'));
  async function serve(req) {
    let u;
    try { u = new URL(req.url); } catch { return new Response('', { status: 403 }); }
    const x = find(u.host);
    if (!x) return new Response('', { status: 403 });
    let rel;
    try { rel = decodeURIComponent(u.pathname).replace(/^\/+/, ''); } catch { return new Response('', { status: 404 }); }
    if (rel === '_daybook/page.js') return new Response(PAGE_API_SRC, { headers: { 'Content-Type': 'text/javascript' } });
    const f = path.resolve(x.dir, rel), r = path.relative(x.dir, f);
    if (!r || r.split(path.sep)[0] === '..' || path.isAbsolute(r)) return new Response('', { status: 403 });
    let body;
    try { body = await fs.promises.readFile(f); } catch { return new Response('', { status: 404 }); }
    const headers = { 'Content-Type': mimeOf(f) };
    if (/\.html?$/i.test(f)) headers['Content-Security-Policy'] = PAGE_CSP;
    return new Response(body, { headers });
  }
  return { serve, PAGE_HOOKS };
}

module.exports = { createPages, setupIpc };
