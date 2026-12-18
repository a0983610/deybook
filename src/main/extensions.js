/* ============================================================
   匯入、匯出格式的外部擴充（見 開發筆記 D047、D055、D078）：像 VS Code 的擴充，一個擴充一個資料夾，
   放在 %APPDATA%\daybook\extensions\<資料夾>\，package.json 宣告提供哪些格式，程式檔給 detect / parse（匯入）、write（匯出）。
   - scan：只讀 package.json、不跑擴充的程式；每次要用時重讀，丟進去就有、不用重開
   - startHost：擴充的程式只在匯入、匯出時、在獨立程序（ext-host.js）跑；丟錯、自己結束、跑太久都不會拖垮 daybook
   擴充也可以提供擴充頁（contributes.pages，D217、D219）：後台在 pages.js、page-host.js
   ============================================================ */
'use strict';
const fs = require('fs');
const path = require('path');
const { L, joinList } = require('../shared/i18n.js');

const VERSION_RE = /^\d+\.\d+\.\d+$/;
const RANGE_RE = /^\^(\d+)\.(\d+)\.(\d+)$/;
const EXT_RE = /^[A-Za-z0-9]+$/;   // 匯出的副檔名：存檔視窗、檔名用，不含「.」
/* 擴充頁（見 開發筆記 D219）：頁的 id、有頁的擴充的 name 之後拿來組頁籤列的 id、直接寫進 CSS 選擇器（D218），只給英文小寫、數字、- */
const PAGE_ID_RE = /^[a-z0-9-]+$/;
const PAGE_API = [1];   // 這版 daybook 認得的擴充頁介面版本（engines.daybookPage）；介面改到舊的擴充不能用才加新的號（D217）
/* 擴充頁的畫面、圖示寫的路徑（D221）：擴充資料夾裡的相對路徑（\ 也收），整理成 / 隔開；不在資料夾裡（..、絕對路徑）、
   放在 daybook 留著的 _daybook/ 底下（擴充頁用的 page.js 在那，pages.js）、副檔名不對都回 null */
function pageFile(p, ext = /./) {
  if (typeof p !== 'string' || !p.trim() || path.isAbsolute(p) || /^[\\/]/.test(p)) return null;
  const parts = p.split(/[\\/]+/).filter(s => s && s !== '.');
  if (!parts.length || parts.includes('..') || parts[0].toLowerCase() === '_daybook' || !ext.test(parts[parts.length - 1])) return null;
  return parts.join('/');
}

/* engines.daybook 只認 ^X.Y.Z：第一碼一樣、而且不比 X.Y.Z 舊（第一碼是資料格式不相容才跳，見 D039） */
function compatible(range, version) {
  const r = RANGE_RE.exec(range).slice(1).map(Number);
  const v = version.split('.').map(Number);
  return v[0] === r[0] && (v[1] > r[1] || (v[1] === r[1] && v[2] >= r[2]));
}

/* 讀一個擴充的 package.json；缺東西就丟錯，寫缺什麼 */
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
  // 擴充頁的畫面、圖示（D221）：寫了就要在
  for (const p of m.pages) {
    for (const f of [p.page, p.icon]) if (f && !fs.existsSync(path.join(dir, f))) throw new Error(L('找不到擴充頁的檔 {file}', { file: f }));
  }
  return { name: m.name, displayName: m.displayName, version: m.version, range: m.range, formats: m.formats, exportFormats: m.exportFormats, pages: m.pages, pageApi: m.pageApi, file, dir };
}

/* package.json 的欄位對不對（不碰檔案；AI 寫的擴充貼回來時也用這個，見 開發筆記 D056）。缺東西就丟錯，寫缺什麼 */
function checkManifest(pkg) {
  const str = v => typeof v === 'string' && v.trim() !== '';
  if (!pkg || !str(pkg.name)) throw new Error(L('package.json 少了 name'));
  if (!VERSION_RE.test(pkg.version)) throw new Error(L('package.json 的 version 要寫成 x.y.z'));
  const range = pkg.engines && pkg.engines.daybook;
  if (!RANGE_RE.test(range)) throw new Error(L('package.json 的 engines.daybook 要寫成 ^版本號，例如 ^1.10.0'));
  // 匯入（importFormats）、匯出（exportFormats，D078）、擴充頁（pages，D219）至少要有一種；同一個擴充可以都有
  const list = k => (pkg.contributes && pkg.contributes[k] != null ? pkg.contributes[k] : []);
  const fmts = list('importFormats'), outs = list('exportFormats'), pages = list('pages');
  if (!Array.isArray(fmts) || !Array.isArray(outs) || !Array.isArray(pages) || (!fmts.length && !outs.length && !pages.length)) {
    throw new Error(L('package.json 的 contributes 沒有東西：要有 importFormats（匯入）、exportFormats（匯出）或 pages（擴充頁）'));
  }
  if (!fmts.every(f => f && str(f.id) && str(f.label) && str(f.hint) && Array.isArray(f.extensions) && f.extensions.length && f.extensions.every(str))) {
    throw new Error(L('contributes.importFormats 每一種格式都要有 id、label、hint、extensions'));
  }
  if (new Set(fmts.map(f => f.id)).size !== fmts.length) throw new Error(L('contributes.importFormats 的 id 重複'));
  if (!outs.every(f => f && str(f.id) && str(f.label) && str(f.hint) && typeof f.extension === 'string' && EXT_RE.test(f.extension))) {
    throw new Error(L('contributes.exportFormats 每一種格式都要有 id、label、hint、extension（副檔名，只寫英文、數字，不含「.」）'));
  }
  if (new Set(outs.map(f => f.id)).size !== outs.length) throw new Error(L('contributes.exportFormats 的 id 重複'));
  // 擴充頁（D219）：engines.daybookPage 寫用的是哪一版擴充頁介面（整數）；認不認得在 scan 看（不認得是「版本不合」，不是壞掉）
  const pageApi = pages.length ? pkg.engines.daybookPage : null;
  if (pages.length) {
    if (!PAGE_ID_RE.test(pkg.name)) throw new Error(L('有 pages 的擴充，package.json 的 name 只能用英文小寫、數字、-'));
    if (!Number.isInteger(pageApi) || pageApi < 1) throw new Error(L('有 pages 的擴充要寫 engines.daybookPage（擴充頁介面的版本，整數，例如 1）'));
    if (!pages.every(p => p && typeof p.id === 'string' && PAGE_ID_RE.test(p.id) && str(p.label))) {
      throw new Error(L('contributes.pages 每一頁都要有 id（英文小寫、數字、-）、label'));
    }
    if (new Set(pages.map(p => p.id)).size !== pages.length) throw new Error(L('contributes.pages 的 id 重複'));
    // 畫面（page，.html）、圖示（icon，.svg，可省）：擴充資料夾裡的相對路徑（D221）
    if (!pages.every(p => pageFile(p.page, /\.html?$/i) && (p.icon == null || pageFile(p.icon, /\.svg$/i)))) {
      throw new Error(L('contributes.pages 每一頁都要有 page（擴充資料夾裡的 .html，相對路徑）；icon 可省，寫了要是擴充資料夾裡的 .svg'));
    }
  }
  return {
    name: pkg.name,
    displayName: str(pkg.displayName) ? pkg.displayName : pkg.name,
    version: pkg.version,
    range,
    formats: fmts.map(({ id, label, hint, extensions }) => ({ id, label, hint, extensions })),
    exportFormats: outs.map(({ id, label, hint, extension }) => ({ id, label, hint, extension })),
    pages: pages.map(({ id, label, page, icon }) => ({ id, label, page: pageFile(page), icon: icon == null ? null : pageFile(icon) })),
    pageApi,
    main: str(pkg.main) ? pkg.main : 'index.js',   // 沒寫跟 Node 一樣找 index.js
  };
}

/* 擴充資料夾裡的每個擴充，照資料夾名稱排：{ folder, name, displayName, version, range, formats, exportFormats, pages, pageApi, file, state, reason }
   state：enabled 已啟用｜disabled 未啟用（沒啟用過，或改版了要再啟用一次）｜incompatible 版本不合（擴充頁介面的版本不認得也算，D219）｜broken 壞掉（reason 寫原因）
   enabled：使用者啟用過的 { 名稱: 版本 } */
function scan(dir, appVersion, enabled) {
  if (!fs.existsSync(dir)) return [];
  const folders = fs.readdirSync(dir, { withFileTypes: true }).filter(d => d.isDirectory()).map(d => d.name).sort();
  const list = [];
  for (const folder of folders) {
    const x = { folder, name: folder, displayName: folder, version: '', range: '', formats: [], exportFormats: [], pages: [], pageApi: null, file: null, state: 'broken', reason: '' };
    list.push(x);
    try {
      Object.assign(x, readManifest(path.join(dir, folder)));
    } catch (e) {
      x.reason = e.message;
      continue;
    }
    const dup = list.find(o => o !== x && o.state !== 'broken' && o.name === x.name);
    if (dup) {
      x.reason = L('name 跟資料夾「{folder}」的擴充重複', { folder: dup.folder });
    } else if (!compatible(x.range, appVersion)) {
      x.state = 'incompatible';
      x.reason = L('要 daybook {range}，現在是 {version}', { range: x.range, version: appVersion });
    } else if (x.pages.length && !PAGE_API.includes(x.pageApi)) {
      x.state = 'incompatible';
      x.reason = L('要擴充頁介面 {want}，這版 daybook 認得的是 {have}', { want: x.pageApi, have: joinList(PAGE_API.map(String)) });
    } else if (enabled[x.name] === x.version) {
      x.state = 'enabled';
    } else {
      x.state = 'disabled';
      if (enabled[x.name]) x.reason = L('改版了（啟用的是 {version}），要再啟用一次', { version: enabled[x.name] });
    }
  }
  return list;
}

/* 已啟用的擴充提供的格式，跟內建格式同一個樣子，另外帶 ext（擴充名稱）、file（程式檔） */
const enabledFormats = list => list.filter(x => x.state === 'enabled')
  .flatMap(x => x.formats.map(f => ({ ...f, ext: x.displayName, file: x.file })));
/* 匯出格式（見 開發筆記 D078）：同上，另外帶 key（「擴充名稱/格式 id」，畫面上的下拉選單用；name 不會重複，見 scan） */
const enabledExportFormats = list => list.filter(x => x.state === 'enabled')
  .flatMap(x => x.exportFormats.map(f => ({ ...f, key: x.name + '/' + f.id, ext: x.displayName, file: x.file })));

/* 開一個獨立程序跑擴充。fork() 回傳 Electron utilityProcess 那種子程序：postMessage、on('message')、on('exit')、kill。
   formats：要跑的格式（enabledFormats 的）。回傳：
     detect(text) → 每一種格式認不認得 [true/false…]
     parse(format, text) → 那一種格式拆出來的結果（還沒檢查，見 import.js 的 checkParsed）
     write(format, data) → 那一種匯出格式寫出來的內容：文字，或位元組（Buffer）（D078）
     kill()
   擴充丟錯、讓程序結束、超過 timeoutMs 都丟錯，寫是哪個擴充 */
function startHost(fork, formats, timeoutMs = 10000) {
  const child = fork();
  let alive = true;
  let pending = null;   // 正在等的那一次 { resolve, reject, timer, names, running }
  const finish = () => { const p = pending; pending = null; clearTimeout(p.timer); return p; };
  child.on('message', m => {
    if (!pending) return;
    if (m.running != null) { pending.running = m.running; return; }   // 開始跑第幾個：跑太久時才知道是誰
    const p = finish();
    if (m.ok) p.resolve(m.value);
    else p.reject(new Error(L('擴充「{name}」出錯：{error}', { name: p.names[m.at], error: m.error })));
  });
  child.on('exit', code => {
    alive = false;
    if (!pending) return;
    const p = finish();
    p.reject(new Error(L('擴充「{name}」讓擴充程序結束了（exit {code}）', { name: p.names[p.running] || '?', code })));
  });
  const call = (op, jobs, input) => new Promise((resolve, reject) => {
    if (!alive) return reject(new Error(L('擴充程序已經結束了')));
    const names = jobs.map(f => f.ext);
    const timer = setTimeout(() => {
      const p = finish();
      child.kill();
      reject(new Error(L('擴充「{name}」跑太久（超過 {sec} 秒），已經停掉', { name: names[p.running] || '?', sec: timeoutMs / 1000 })));
    }, timeoutMs);
    pending = { resolve, reject, timer, names, running: null };
    child.postMessage({ op, jobs: jobs.map(f => ({ id: f.id, file: f.file })), input });
  });
  return {
    formats,
    detect: text => call('detect', formats, text),
    parse: (format, text) => call('parse', [format], text),
    // 位元組在 ext-host.js 包成 { bytes: base64 } 傳回來
    write: async (format, data) => { const v = await call('write', [format], data); return typeof v === 'string' ? v : Buffer.from(v.bytes, 'base64'); },
    kill: () => { if (alive) child.kill(); },
  };
}

/* ---------- 「格式」頁的 ipcMain handler（D190 從 main.js 搬來）----------
   main.js 啟動時叫一次。給的是 main.js 的：extDir（擴充資料夾）、extEnabled／setExtEnabled（設定檔記的啟用了哪些）、scanExts（讀擴充資料夾）、sys、
   stopPage(name)（關掉那個擴充的後台，D219：停用、重新啟用、刪掉時叫，下次用到再照現在的程式檔開）。
   Electron、格式清單在這裡才 require：parser 測試直接 require 這支，不帶 Electron。回 { extList }（「請 AI 寫」裝好之後也回這份清單） */
function setupIpc({ extDir, extEnabled, setExtEnabled, scanExts, sys, stopPage }) {
  const { ipcMain } = require('electron');
  const { FORMATS, EXPORT_FORMATS } = require('../shared/formats/index.js');
  /* 「格式」頁（見 開發筆記 D055、D056、D078）：內建的匯入、匯出格式，擴充資料夾和裡面的每個擴充（每次重讀，不用重開） */
  const extList = () => ({
    dir: extDir(),
    builtin: FORMATS.map(({ label, hint }) => ({ label, hint: L(hint) })),
    builtinExport: EXPORT_FORMATS.map(({ label, hint, extension }) => ({ label, hint: L(hint), extension })),
    exts: scanExts().map(({ folder, name, displayName, version, formats, exportFormats, pages, state, reason }) => ({ folder, name, displayName, version, formats, exportFormats, pages, state, reason })),
  });
  ipcMain.handle('ext:list', () => extList());
  /* 啟用／停用：只能啟用現在讀得到、未啟用的；記下名稱＋版本，改版要再啟用一次。
     後台（D219）兩種都先關掉：停用就不該再跑；重新啟用（改版了）是新的程式檔，下次用到再開 */
  ipcMain.handle('ext:enable', (_, name, on) => {
    const map = { ...extEnabled() };
    if (on) {
      const x = scanExts().find(e => e.name === name);
      if (!x || x.state !== 'disabled') throw new Error(L('這個擴充現在不能啟用，關掉「擴充」再打開看看'));
      map[name] = x.version;
    } else {
      delete map[name];
    }
    stopPage(name);
    setExtEnabled(map);
    return extList();
  });
  /* 刪除（見 開發筆記 D081，照外觀包的 D073）：整個資料夾丟到資源回收筒，要救回來去那裡還原。壞掉的也能刪。
     用資料夾名稱找（name 重複的壞掉那個跟好的同名），只能刪清單上有的。
     刪的是設定檔記著啟用的、而且沒有同名的留著，就一起停用：不然之後放進同名的會自己變成已啟用 */
  ipcMain.handle('ext:delete', async (_, folder) => {
    const x = scanExts().find(e => e.folder === folder);
    if (!x) throw new Error(L('找不到這個擴充，關掉「擴充」再打開看看'));
    if (x.state !== 'broken') stopPage(x.name);   // 後台先關（D219）：程式檔要丟掉了。壞掉的 name 可能跟好的同名，不關到別人的
    await sys.trash(path.join(extDir(), x.folder));
    const map = { ...extEnabled() };
    if (map[x.name] && !scanExts().some(e => e.name === x.name)) {
      delete map[x.name];
      setExtEnabled(map);
    }
    return extList();
  });
  return { extList };
}

module.exports = { compatible, checkManifest, scan, enabledFormats, enabledExportFormats, startHost, setupIpc, VERSION_RE, RANGE_RE, PAGE_API };
