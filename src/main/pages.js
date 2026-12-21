/* ============================================================
   擴充頁的後台（見 開發筆記 D217、D219）：擴充的程式在獨立程序（page-host.js）一直跑，一個擴充最多一個程序。
   - 第一次要用（畫面叫 page:start 或 page:call）才開；擴充停用／重新啟用／刪掉才關（D217）。
     daybook 正常關掉時 Electron 自己會把 utilityProcess 關掉，這裡不另外關（D219：拿掉另外關的那段，E165 照樣過）
   - 畫面叫指令 → 這裡 → 後台；後台主動送的（ctx.post）→ 這裡 → 畫面（page:event）
   - 後台當掉：等著的都回錯、畫面收到 exit；下一次叫再開一個新的
   擴充頁的畫面（extpage: 網址、塞進網頁的監聽、頁籤列要的清單、選資料夾、重新載入）也在這（D221）
   擴充頁的擴充放自己的資料夾、自己一張清單（齒輪「設定」的「擴充…」），跟格式擴充（extensions.js、「格式」頁）分開（D222）
   ============================================================ */
'use strict';
const fs = require('fs');
const path = require('path');
const { L, joinList } = require('../shared/i18n.js');
const { compatible, VERSION_RE, RANGE_RE } = require('./extensions.js');   // 版本號、engines.daybook 的規矩跟格式擴充一樣（D039）

/* ---------- 讀擴充頁的擴充（D222）：page-extensions\<資料夾>\ 一個擴充一個，只讀 package.json、不跑程式（同格式擴充的 scan，D055）----------
   package.json：name、version、engines.daybook、engines.daybookPage（擴充頁介面的版本，D219）、main、contributes.pages（D219、D221）。
   一個擴充只能是其中一種：寫了匯入、匯出格式算壞掉（格式擴充放 extensions\，「格式」頁管） */
/* name、頁的 id 拿來組頁籤列的 id、extpage: 網址的 host，直接寫進 CSS 選擇器（D218、D221），只給英文小寫、數字、- */
const PAGE_ID_RE = /^[a-z0-9-]+$/;
const PAGE_API = [1];   // 這版 daybook 認得的擴充頁介面版本（engines.daybookPage）；介面改到舊的擴充不能用才加新的號（D217）
/* 畫面、圖示寫的路徑（D221）：擴充資料夾裡的相對路徑（\ 也收），整理成 / 隔開；不在資料夾裡（..、絕對路徑）、
   放在 daybook 留著的 _daybook/ 底下（page.js 在那，見下面的 serve）、副檔名不對都回 null */
function pageFile(p, ext = /./) {
  if (typeof p !== 'string' || !p.trim() || path.isAbsolute(p) || /^[\\/]/.test(p)) return null;
  const parts = p.split(/[\\/]+/).filter(s => s && s !== '.');
  if (!parts.length || parts.includes('..') || parts[0].toLowerCase() === '_daybook' || !ext.test(parts[parts.length - 1])) return null;
  return parts.join('/');
}

/* package.json 的欄位對不對（不碰檔案）。缺東西就丟錯，寫缺什麼 */
function checkManifest(pkg) {
  const str = v => typeof v === 'string' && v.trim() !== '';
  if (!pkg || !str(pkg.name)) throw new Error(L('package.json 少了 name'));
  if (!PAGE_ID_RE.test(pkg.name)) throw new Error(L('package.json 的 name 只能用英文小寫、數字、-'));
  if (!VERSION_RE.test(pkg.version)) throw new Error(L('package.json 的 version 要寫成 x.y.z'));
  const range = pkg.engines && pkg.engines.daybook;
  if (!RANGE_RE.test(range)) throw new Error(L('package.json 的 engines.daybook 要寫成 ^版本號，例如 ^1.10.0'));
  // 認不認得在 scan 看（不認得是「版本不合」，不是壞掉）
  const pageApi = pkg.engines.daybookPage;
  if (!Number.isInteger(pageApi) || pageApi < 1) throw new Error(L('package.json 要寫 engines.daybookPage（擴充頁介面的版本，整數，例如 1）'));
  const c = pkg.contributes || {};
  if (c.importFormats != null || c.exportFormats != null) {
    throw new Error(L('擴充頁的擴充不能有 importFormats、exportFormats：匯入、匯出格式的擴充放 extensions 資料夾，在「格式」頁管理'));
  }
  const pages = c.pages;
  if (!Array.isArray(pages) || !pages.length) throw new Error(L('package.json 的 contributes 沒有 pages（擴充頁）'));
  if (!pages.every(p => p && typeof p.id === 'string' && PAGE_ID_RE.test(p.id) && str(p.label))) {
    throw new Error(L('contributes.pages 每一頁都要有 id（英文小寫、數字、-）、label'));
  }
  if (new Set(pages.map(p => p.id)).size !== pages.length) throw new Error(L('contributes.pages 的 id 重複'));
  // 畫面（page，.html）、圖示（icon，.svg，可省）：擴充資料夾裡的相對路徑（D221）
  if (!pages.every(p => pageFile(p.page, /\.html?$/i) && (p.icon == null || pageFile(p.icon, /\.svg$/i)))) {
    throw new Error(L('contributes.pages 每一頁都要有 page（擴充資料夾裡的 .html，相對路徑）；icon 可省，寫了要是擴充資料夾裡的 .svg'));
  }
  return {
    name: pkg.name,
    displayName: str(pkg.displayName) ? pkg.displayName : pkg.name,
    version: pkg.version,
    range,
    pages: pages.map(({ id, label, page, icon }) => ({ id, label, page: pageFile(page), icon: icon == null ? null : pageFile(icon) })),
    pageApi,
    main: str(pkg.main) ? pkg.main : 'index.js',   // 沒寫跟 Node 一樣找 index.js
  };
}

/* 讀一個擴充的 package.json，程式檔、畫面、圖示寫了就要在；缺東西就丟錯，寫缺什麼 */
function readManifest(dir) {
  let pkg;
  try {
    pkg = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8').replace(/^﻿/, ''));   // 記事本存的會帶 BOM
  } catch (e) {
    throw new Error(e.code === 'ENOENT' ? L('沒有 package.json') : L('package.json 不是正確的 JSON'));
  }
  const m = checkManifest(pkg);
  const file = path.resolve(dir, m.main);
  if (!fs.existsSync(file)) throw new Error(L('找不到程式檔 {file}', { file: m.main }));
  for (const p of m.pages) {
    for (const f of [p.page, p.icon]) if (f && !fs.existsSync(path.join(dir, f))) throw new Error(L('找不到擴充頁的檔 {file}', { file: f }));
  }
  return { name: m.name, displayName: m.displayName, version: m.version, range: m.range, pages: m.pages, pageApi: m.pageApi, file, dir };
}

/* 版本合不合（daybook 的、擴充頁介面的）：不合回原因，合回 null（scan、安裝共用，D223） */
function incompatible(m, appVersion) {
  if (!compatible(m.range, appVersion)) return L('要 daybook {range}，現在是 {version}', { range: m.range, version: appVersion });
  if (!PAGE_API.includes(m.pageApi)) return L('要擴充頁介面 {want}，這版 daybook 認得的是 {have}', { want: m.pageApi, have: joinList(PAGE_API.map(String)) });
  return null;
}

/* 資料夾裡的每個擴充，照資料夾名稱排：{ folder, name, displayName, version, range, pages, pageApi, file, dir, state, reason }
   state：enabled 已啟用｜disabled 未啟用（沒啟用過，或改版了要再啟用一次）｜incompatible 版本不合（daybook 的、擴充頁介面的）｜broken 壞掉（reason 寫原因）
   enabled：使用者啟用過的 { 名稱: 版本 }（同格式擴充的 scan） */
function scan(dir, appVersion, enabled) {
  if (!fs.existsSync(dir)) return [];
  const folders = fs.readdirSync(dir, { withFileTypes: true }).filter(d => d.isDirectory()).map(d => d.name).sort();
  const list = [];
  for (const folder of folders) {
    const x = { folder, name: folder, displayName: folder, version: '', range: '', pages: [], pageApi: null, file: null, dir: null, state: 'broken', reason: '' };
    list.push(x);
    try {
      Object.assign(x, readManifest(path.join(dir, folder)));
    } catch (e) {
      x.reason = e.message;
      continue;
    }
    const dup = list.find(o => o !== x && o.state !== 'broken' && o.name === x.name);
    const why = dup ? null : incompatible(x, appVersion);
    if (dup) {
      x.reason = L('name 跟資料夾「{folder}」的擴充重複', { folder: dup.folder });
    } else if (why) {
      x.state = 'incompatible';
      x.reason = why;
    } else if (enabled[x.name] === x.version) {
      x.state = 'enabled';
    } else {
      x.state = 'disabled';
      if (enabled[x.name]) x.reason = L('改版了（啟用的是 {version}），要再啟用一次', { version: enabled[x.name] });
    }
  }
  return list;
}

/* 建立新的擴充頁（見 開發筆記 D225）：src/page-ext-template/ 的每個檔照抄到 to 這個資料夾，{{name}}、{{version}}（這版 daybook）換掉。
   範本是最小可跑的骨架＋給 agent 的說明（AGENTS.md，擴充頁寫法的正本；CLAUDE.md 一行引用它）。
   name、to 還沒有人用由呼叫的先檢查；name 只有英文小寫、數字、-，直接塞進檔案不用跳脫 */
const TEMPLATE_DIR = path.join(__dirname, '..', 'page-ext-template');
function makeSkeleton(to, name, appVersion) {
  fs.mkdirSync(to, { recursive: true });
  for (const f of fs.readdirSync(TEMPLATE_DIR)) {
    const text = fs.readFileSync(path.join(TEMPLATE_DIR, f), 'utf8').replaceAll('{{name}}', name).replaceAll('{{version}}', appVersion);
    fs.writeFileSync(path.join(to, f), text);
  }
}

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
   給的是 main.js 的：pages（createPages 的）、find(name)（已啟用的那個擴充）、enabled()（全部已啟用的）、win、pickDir(title)（選資料夾的視窗）；
   齒輪「擴充…」的清單（D222）用的：dir()（擴充頁的擴充資料夾）、enabledMap()／setEnabledMap(map)（設定檔記的啟用了哪些）、scan()（讀資料夾）、sys；
   安裝（D223）用的：appVersion（這版 daybook 的版本號，建立新的擴充頁也用，D225）、pickExtDir(parent, title)（選要裝的擴充資料夾的視窗，取消回 null）。
   回 serve（extpage: 網址）、PAGE_HOOKS（開視窗時掛） */
function setupIpc({ pages, find, enabled, win, pickDir, dir, enabledMap, setEnabledMap, scan: scanAll, sys, appVersion, pickExtDir }) {
  const { ipcMain } = require('electron');
  const crypto = require('crypto');
  const { mimeOf } = require('./md-view.js');
  /* 齒輪「擴充…」的清單（D222，照格式擴充的「管理擴充…」：D055、D081、D085）：資料夾和裡面的每個擴充（每次重讀，不用重開） */
  const extList = () => ({
    dir: dir(),
    exts: scanAll().map(({ folder, name, displayName, version, pages: ps, state, reason }) => ({ folder, name, displayName, version, pages: ps.map(({ id, label }) => ({ id, label })), state, reason })),
  });
  ipcMain.handle('pageExt:list', () => extList());
  /* 啟用／停用：只能啟用現在讀得到、未啟用的；記下名稱＋版本，改版要再啟用一次。
     後台（D219）兩種都先關掉：停用就不該再跑；重新啟用（改版了）是新的程式檔，下次用到再開 */
  ipcMain.handle('pageExt:enable', (_, name, on) => {
    const map = { ...enabledMap() };
    if (on) {
      const x = scanAll().find(e => e.name === name);
      if (!x || x.state !== 'disabled') throw new Error(L('這個擴充現在不能啟用，關掉「擴充」再打開看看'));
      map[name] = x.version;
    } else {
      delete map[name];
    }
    pages.stop(name);
    setEnabledMap(map);
    return extList();
  });
  /* 刪除（同格式擴充，D081）：整個資料夾丟到資源回收筒。壞掉的也能刪；用資料夾名稱找（name 重複的壞掉那個跟好的同名）。
     刪的是記著啟用的、而且沒有同名的留著，就一起停用：不然之後放進同名的會自己變成已啟用 */
  ipcMain.handle('pageExt:delete', async (_, folder) => {
    const x = scanAll().find(e => e.folder === folder);
    if (!x) throw new Error(L('找不到這個擴充，關掉「擴充」再打開看看'));
    if (x.state !== 'broken') pages.stop(x.name);   // 後台先關（D219）：程式檔要丟掉了。壞掉的 name 可能跟好的同名，不關到別人的
    await sys.trash(path.join(dir(), x.folder));
    const map = { ...enabledMap() };
    if (map[x.name] && !scanAll().some(e => e.name === x.name)) {
      delete map[x.name];
      setEnabledMap(map);
    }
    return extList();
  });
  /* 安裝（D223，使用者選的：選資料夾、同名先問一次再換、裝好先未啟用）：
     選擴充的資料夾 → 照 scan 的規矩檢查（壞掉、版本不合都不裝，寫原因）→ 整個複製進擴充頁的資料夾，資料夾名稱用 name（只有英文小寫、數字、-）。
     已經有同名的（name 一樣，或那個資料夾已經有東西）：先回 { conflict, token } 給畫面問，按「確定換掉」再帶 token 叫一次才換：
     舊的後台先關、資料夾整個丟資源回收筒（存的東西在 page-extension-data，不動）。裝好的一律未啟用，換掉的原本啟用著也一樣（要再看一次提醒）。
     沒給 token：跳選資料夾的視窗，取消回 null。裝好回清單＋name */
  let pending = null;   // 問著要不要換的那一次 { token, src }
  const checkSrc = src => {
    const rel = path.relative(path.resolve(dir()), path.resolve(src));
    if (!rel || (rel.split(path.sep)[0] !== '..' && !path.isAbsolute(rel))) throw new Error(L('這個資料夾已經在擴充頁的資料夾裡了，不用再裝'));
    let m;
    try { m = readManifest(src); } catch (e) { throw new Error(L('這個資料夾裝不了：{why}', { why: e.message })); }
    const why = incompatible(m, appVersion);
    if (why) throw new Error(L('「{name}」裝不了：{why}', { name: m.displayName, why }));
    return m;
  };
  ipcMain.handle('pageExt:install', async (_, token) => {
    let src;
    if (token) {
      if (!pending || pending.token !== token) throw new Error(L('這次安裝已經不能用了，再按一次「安裝…」'));
      src = pending.src;
    } else {
      src = await pickExtDir(win(), L('選擴充頁的資料夾（裡面有 package.json）'));
      if (!src) { pending = null; return null; }
    }
    pending = null;
    const m = checkSrc(src);   // 確定換掉時再檢查一次：問的時候資料夾可能又改了
    const old = scanAll().filter(e => e.name === m.name || e.folder === m.name);
    if (old.length && !token) {
      pending = { token: crypto.randomUUID(), src };
      return { token: pending.token, conflict: { name: m.displayName, version: m.version, old: old[0].displayName, oldVersion: old[0].version } };
    }
    for (const e of old) {
      if (e.state !== 'broken') pages.stop(e.name);   // 後台先關（同刪除）
      await sys.trash(path.join(dir(), e.folder));
    }
    const map = { ...enabledMap() };
    if (map[m.name]) {
      delete map[m.name];
      setEnabledMap(map);
    }
    fs.mkdirSync(dir(), { recursive: true });
    fs.cpSync(src, path.join(dir(), m.name), { recursive: true });
    return { name: m.name, ...extList() };
  });
  /* 建立新的擴充頁（D225，使用者選的：直接建在擴充頁的資料夾、先未啟用；骨架最小可跑＋給 agent 的說明檔）：
     name 照 package.json 的規矩（英文小寫、數字、-），也是資料夾名稱；已經有同名的（name 一樣，或那個資料夾已經有東西）不建、不換。
     回清單＋name＋建在哪（made，畫面寫給使用者看，叫 agent 在那裡改） */
  ipcMain.handle('pageExt:new', (_, name) => {
    const n = typeof name === 'string' ? name.trim() : '';
    if (!PAGE_ID_RE.test(n)) throw new Error(L('name 只能用英文小寫、數字、-'));
    const to = path.join(dir(), n);
    if (fs.existsSync(to) || scanAll().some(e => e.name === n)) throw new Error(L('已經有「{name}」了，換一個 name', { name: n }));
    makeSkeleton(to, n, appVersion);
    return { name: n, made: to, ...extList() };
  });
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

module.exports = { scan, createPages, setupIpc, makeSkeleton, PAGE_API };
