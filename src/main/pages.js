/* ============================================================
   擴充頁的後台（見 開發筆記 D217、D219）：擴充的程式在獨立程序（page-host.js）一直跑，一個擴充最多一個程序。
   - 第一次要用（畫面叫 page:start 或 page:call）才開；擴充停用／重新啟用／刪掉才關（D217）。
     daybook 正常關掉時 Electron 自己會把 utilityProcess 關掉，這裡不另外關（D219：拿掉另外關的那段，E165 照樣過）
   - 畫面叫指令 → 這裡 → 後台；後台主動送的（ctx.post）→ 這裡 → 畫面（page:event）
   - 後台當掉：等著的都回錯、畫面收到 exit；下一次叫再開一個新的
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

/* 畫面叫的 handler（main.js 啟動時叫一次）。name 是擴充的 name；Electron 在這裡才 require：parser 測試直接 require 這支，不帶 Electron */
function setupIpc({ pages }) {
  const { ipcMain } = require('electron');
  ipcMain.handle('page:start', (_, name) => pages.start(String(name)));
  ipcMain.handle('page:call', (_, name, command, args) => pages.call(String(name), String(command), args));
}

module.exports = { createPages, setupIpc };
