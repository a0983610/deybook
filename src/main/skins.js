/* ============================================================
   外觀包（見 開發筆記 D062）：換背景圖、空白時的插圖。一個外觀包一個資料夾，
   放在 %APPDATA%\daybook\skins\<資料夾>\，package.json 寫用哪幾張圖；只有圖、沒有程式，一次啟用一個。
   - scan：只讀 package.json、看圖檔在不在；每次要用時重讀，丟進去就有、不用重開（同匯入格式擴充，D055）
   - load：啟用的那個的圖讀成 data: 網址給畫面（檔案只在主程序讀，D002）
   - readImage、create：「外觀」頁的「用圖檔做一個」選圖、開新的外觀包（D066）
   - editData、save：「管理外觀包…」的「編輯」，把做好的載進那個表單、存回去（D213）
   ============================================================ */
'use strict';
const fs = require('fs');
const path = require('path');
const { compatible, VERSION_RE, RANGE_RE } = require('./extensions.js');
const { L, LK, joinList: listJoin } = require('../shared/i18n.js');

const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml' };
const PARTS = { background: LK('背景圖'), empty: LK('空白時的插圖') };   // 顯示時才 L()：主程序換語言不重開（D131）
const OPACITY = 0.12;   // 背景圖沒寫 opacity 時多淡
/* 背景圖放哪（D066）：cover 是鋪滿（沒寫就是它），其他九個是不鋪滿、照 size（佔畫面寬幾 %）放在那個位置。
   寫了 zoom（D212）就換一套：大小是鋪滿的幾 %（100 剛好鋪滿），位置照 x、y（沒寫是置中），不看 position、size。「用圖檔做一個」做的都是這套 */
const POSITIONS = ['cover', 'top-left', 'top', 'top-right', 'left', 'center', 'right', 'bottom-left', 'bottom', 'bottom-right'];
const SIZE = 30;
const ZOOM = 100;   // 「用圖檔做一個」沒給 zoom 時：剛好鋪滿
const mimeOf = file => MIME[path.extname(file).slice(1).toLowerCase()];
const TYPES = () => listJoin(['png', 'jpg', 'gif', 'webp', 'svg']);

/* 一張圖：要放在外觀包的資料夾裡（分享給別人才帶得走）、是認得的圖檔、檔案在；回傳完整路徑 */
function imageFile(dir, key, image) {
  if (typeof image !== 'string' || !image.trim()) throw new Error(L('contributes.skin.{key}.image 要寫圖檔名稱', { key }));
  const file = path.resolve(dir, image);
  const rel = path.relative(dir, file);
  if (rel.startsWith('..') || path.isAbsolute(rel)) throw new Error(L('圖檔要放在外觀包的資料夾裡：{image}', { image }));
  if (!mimeOf(file)) throw new Error(L('圖檔要是 {types}：{image}', { types: TYPES(), image }));
  const st = fs.statSync(file, { throwIfNoEntry: false });
  if (!st || !st.isFile()) throw new Error(L('找不到圖檔 {image}', { image }));
  return file;
}

/* 一張背景圖 b 的 opacity、position、size、x、y、zoom：沒寫（null）都可以，寫了就要對。key 是錯誤訊息裡寫的位置：background 或 background[1]（好幾張時，D067）。
   x、y（D211）：拖小畫面調的位置，0 靠左／上、100 靠右／下；寫了就不照 position 的九個位置放，鋪滿時是露出圖的哪一段。
   zoom（D212）：鋪滿的幾 %，100 剛好鋪滿 */
function checkBackground(key, b) {
  const { opacity: o, position: p, size: s } = b;
  if (o != null && !(typeof o === 'number' && o > 0 && o <= 1)) throw new Error(L('contributes.skin.{key}.opacity 要是 0～1 之間的數字，例如 0.12', { key }));
  if (p != null && !POSITIONS.includes(p)) throw new Error(L('contributes.skin.{key}.position 要是 {list} 其中一個', { key, list: listJoin(POSITIONS) }));
  if (s != null && !(typeof s === 'number' && s >= 1 && s <= 100)) throw new Error(L('contributes.skin.{key}.size 要是 1～100 之間的數字（佔畫面寬幾 %），例如 30', { key }));
  for (const axis of ['x', 'y']) {
    const v = b[axis];
    if (v != null && !(typeof v === 'number' && v >= 0 && v <= 100)) throw new Error(L('contributes.skin.{key}.{axis} 要是 0～100 之間的數字（0 靠左／上、100 靠右／下），例如 50', { key, axis }));
  }
  const z = b.zoom;
  if (z != null && !(typeof z === 'number' && z >= 1 && z <= 300)) throw new Error(L('contributes.skin.{key}.zoom 要是 1～300 之間的數字（鋪滿的幾 %，100 剛好鋪滿），例如 100', { key }));
}

/* 讀一個外觀包的 package.json；name、version、engines 的規則跟匯入格式擴充一樣（D055）。缺東西就丟錯，寫缺什麼 */
function readManifest(dir) {
  let pkg;
  try {
    pkg = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8').replace(/^﻿/, ''));   // 記事本存的會帶 BOM
  } catch (e) {
    throw new Error(e.code === 'ENOENT' ? L('沒有 package.json') : L('package.json 不是正確的 JSON'));
  }
  const str = v => typeof v === 'string' && v.trim() !== '';
  if (!pkg || !str(pkg.name)) throw new Error(L('package.json 少了 name'));
  if (!VERSION_RE.test(pkg.version)) throw new Error(L('package.json 的 version 要寫成 x.y.z'));
  const range = pkg.engines && pkg.engines.daybook;
  if (!RANGE_RE.test(range)) throw new Error(L('package.json 的 engines.daybook 要寫成 ^版本號，例如 ^1.10.0'));   // 跟擴充（extensions.js）同一句，翻譯只要一條
  const skin = pkg.contributes && pkg.contributes.skin;
  if (!skin || !Object.keys(PARTS).some(k => skin[k])) throw new Error(L('package.json 的 contributes.skin 沒有 background 也沒有 empty'));
  const x = { name: pkg.name, displayName: str(pkg.displayName) ? pkg.displayName : pkg.name, version: pkg.version, range, background: null, empty: null };
  if (skin.background) {
    // 一張寫物件、好幾張寫陣列（D067）；讀進來一律是陣列，後面的疊在上面
    const many = Array.isArray(skin.background);
    const list = many ? skin.background : [skin.background];
    if (!list.length) throw new Error(L('contributes.skin.background 是空的陣列，至少要一張'));
    x.background = list.map((item, i) => {
      const b = item || {};
      const key = many ? `background[${i}]` : 'background';
      checkBackground(key, b);
      return { file: imageFile(dir, key, b.image), opacity: b.opacity == null ? OPACITY : b.opacity,
        position: b.position == null ? 'cover' : b.position, size: b.size == null ? SIZE : b.size, x: b.x == null ? null : b.x, y: b.y == null ? null : b.y,
        zoom: b.zoom == null ? null : b.zoom };
    });
  }
  if (skin.empty) x.empty = { file: imageFile(dir, 'empty', skin.empty.image) };
  x.parts = [];
  if (x.background) x.parts.push(x.background.length > 1 ? L('背景圖 {n} 張', { n: x.background.length }) : L(PARTS.background));
  if (x.empty) x.parts.push(L(PARTS.empty));
  return x;
}

/* 外觀包資料夾裡的每個外觀包，照資料夾名稱排：{ folder, name, displayName, version, range, parts, background, empty, state, reason }
   state：enabled 已啟用｜disabled 未啟用｜incompatible 版本不合｜broken 壞掉（reason 寫原因），跟匯入格式擴充一樣
   enabled：啟用的那個的名稱，沒有是 null */
function scan(dir, appVersion, enabled) {
  if (!fs.existsSync(dir)) return [];
  const folders = fs.readdirSync(dir, { withFileTypes: true }).filter(d => d.isDirectory()).map(d => d.name).sort();
  const list = [];
  for (const folder of folders) {
    const x = { folder, name: folder, displayName: folder, version: '', range: '', parts: [], background: null, empty: null, state: 'broken', reason: '' };
    list.push(x);
    try {
      Object.assign(x, readManifest(path.join(dir, folder)));
    } catch (e) {
      x.reason = e.message;
      continue;
    }
    const dup = list.find(o => o !== x && o.state !== 'broken' && o.name === x.name);
    if (dup) {
      x.reason = L('name 跟資料夾「{folder}」的外觀包重複', { folder: dup.folder });
    } else if (!compatible(x.range, appVersion)) {
      x.state = 'incompatible';
      x.reason = L('要 daybook {range}，現在是 {version}', { range: x.range, version: appVersion });
    } else {
      x.state = enabled === x.name ? 'enabled' : 'disabled';
    }
  }
  return list;
}

/* 啟用的那個外觀包的圖，讀成 data: 網址：{ background: [{ url, opacity, position, size, x, y, zoom }, …] | null, empty: { url } | null }（x、y、zoom 沒寫是 null） */
const dataUrl = file => `data:${mimeOf(file)};base64,${fs.readFileSync(file).toString('base64')}`;
const load = x => ({
  background: x.background && x.background.map(b => ({ url: dataUrl(b.file), opacity: b.opacity, position: b.position, size: b.size, x: b.x, y: b.y, zoom: b.zoom })),
  empty: x.empty && { url: dataUrl(x.empty.file) },
});

/* 「用圖檔做一個」選的圖（D066）：讀成 data: 網址給畫面預覽、去背；不是認得的圖就丟錯 */
function readImage(file) {
  if (!mimeOf(file)) throw new Error(L('圖檔要是 {types}：{image}', { types: TYPES(), image: path.basename(file) }));
  return { name: path.basename(file), url: dataUrl(file) };
}

/* data: 網址 → { ext, data }：畫面送回來的圖（選的原檔，或去背後的 png） */
function fromDataUrl(url) {
  const m = /^data:([^;,]+);base64,([A-Za-z0-9+/]+={0,2})$/.exec(String(url));
  const ext = m && Object.keys(MIME).find(k => MIME[k] === m[1]);   // image/jpeg 取 jpg
  if (!ext) throw new Error(L('圖檔要是 {types}', { types: TYPES() }));
  return { ext, data: Buffer.from(m[2], 'base64') };
}

/* 「用圖檔做一個」的表單 → 要寫的東西（建新的 create、改做好的 save 共用，D213）。
   spec：{ displayName, background: [{ url, opacity, zoom, x, y }, …] | null, empty: { url } | null }，url 是 data: 網址。
   背景圖一張寫成物件、好幾張寫成陣列（D067），圖存成 background.*、background-2.*…；
   大小一律寫 zoom（鋪滿的幾 %，D212，不寫 position、size）；x、y 拖過才有（D211），沒拖過不寫。
   不對就丟錯（還沒動到任何檔案）。回 { title, skin: package.json 的 contributes.skin, files: [[檔名, 內容], …] } */
function build(spec) {
  const title = String(spec.displayName || '').trim() || L('我的外觀');
  const bgs = spec.background || [];
  if (!bgs.length && !spec.empty) throw new Error(L('至少要選一張圖：背景圖或空白時的插圖'));
  const files = [];
  const skin = {};
  const list = bgs.map((b, i) => {
    checkBackground(bgs.length > 1 ? `background[${i}]` : 'background', b);
    const img = fromDataUrl(b.url);
    const image = `background${i ? '-' + (i + 1) : ''}.${img.ext}`;
    files.push([image, img.data]);
    const o = { image, opacity: b.opacity == null ? OPACITY : b.opacity, zoom: b.zoom == null ? ZOOM : b.zoom };
    if (b.x != null) o.x = b.x;
    if (b.y != null) o.y = b.y;
    return o;
  });
  if (list.length) skin.background = list.length === 1 ? list[0] : list;
  if (spec.empty) {
    const img = fromDataUrl(spec.empty.url);
    files.push([`empty.${img.ext}`, img.data]);
    skin.empty = { image: `empty.${img.ext}` };
  }
  return { title, skin, files };
}

/* 用圖檔開一個新的外觀包（D066）：跟手寫的一樣是一個資料夾＋圖＋package.json，分享照舊把資料夾給人。spec 見 build。
   資料夾名稱＝名稱拿掉 Windows 不能用的字；已經有這個資料夾、或別的外觀包的 name 是它，就接「 (2)」「 (3)」…
   name 就用資料夾名稱。回傳 name */
function create(dir, appVersion, spec) {
  const { title, skin, files } = build(spec);
  const base = title.replace(/[<>:"/\\|?*\x00-\x1f]/g, '').replace(/[. ]+$/, '').trim() || L('我的外觀');
  const names = new Set(scan(dir, appVersion, null).map(x => x.name));
  let folder = base;
  for (let i = 2; fs.existsSync(path.join(dir, folder)) || names.has(folder); i++) folder = `${base} (${i})`;
  const d = path.join(dir, folder);
  fs.mkdirSync(d, { recursive: true });
  for (const [f, data] of files) fs.writeFileSync(path.join(d, f), data);
  fs.writeFileSync(path.join(d, 'package.json'), JSON.stringify({
    name: folder, displayName: title, version: '1.0.0', engines: { daybook: '^' + appVersion }, contributes: { skin },
  }, null, 2) + '\n');
  return folder;
}

/* 改做好的外觀包（見 開發筆記 D213）：x 是 scan 讀到的那一個。
   editData：載進「用圖檔做一個」的表單用——load 的圖和欄位，加上 folder、displayName、每張圖的檔名（表單上顯示）。
   手寫的舊寫法（position、size）照原樣給，換成 zoom 由畫面照視窗大小算 */
function editData(x) {
  const d = load(x);
  return { folder: x.folder, displayName: x.displayName,
    background: d.background && d.background.map((b, i) => ({ ...b, file: path.basename(x.background[i].file) })),
    empty: d.empty && { ...d.empty, file: path.basename(x.empty.file) } };
}
/* 存回去：照「用圖檔做一個」的寫法（build）蓋掉原本的圖和 contributes.skin。資料夾、name、version、package.json 其他欄位不動（name 不動，啟用的照樣啟用）；
   displayName 換成表單的名稱、engines 換成現在的版本（寫了 zoom，舊版 daybook 看不懂）。
   原本用的圖這次沒用到、或要被內容不一樣的蓋掉，先丟資源回收筒（trash，main 給 sys.trash）再寫：改錯了救得回來。表單不對的話 build 先丟錯，一個檔都不動 */
async function save(dir, appVersion, x, spec, trash) {
  const { title, skin, files } = build(spec);
  const d = path.join(dir, x.folder);
  const pkg = JSON.parse(fs.readFileSync(path.join(d, 'package.json'), 'utf8').replace(/^﻿/, ''));   // 記事本存的會帶 BOM
  const old = new Set([...(x.background || []).map(b => b.file), ...(x.empty ? [x.empty.file] : [])]);   // 兩張用同一個檔只丟一次
  for (const file of old) {
    const same = files.find(([f]) => path.join(d, f).toLowerCase() === file.toLowerCase());   // Windows 不分大小寫：Background.PNG 跟 background.png 是同一個檔
    if (!same || !fs.readFileSync(file).equals(same[1])) await trash(file);
  }
  for (const [f, data] of files) fs.writeFileSync(path.join(d, f), data);
  pkg.displayName = title;
  pkg.engines = { ...pkg.engines, daybook: '^' + appVersion };
  pkg.contributes = { ...pkg.contributes, skin };
  fs.writeFileSync(path.join(d, 'package.json'), JSON.stringify(pkg, null, 2) + '\n');
}

/* ---------- 「外觀」頁的 ipcMain handler（D190 從 main.js 搬來）----------
   main.js 啟動時叫一次。給的是 main.js 的：win（主視窗，叫的時候才拿）、skinDir（外觀包資料夾）、skinEnabled／setSkinEnabled（設定檔記的啟用哪一個）、
   scanSkins（讀外觀包資料夾）、argPickImage（測試用，選圖不跳視窗，D066）、sys。Electron 在這裡才 require：parser 測試直接 require 這支，不帶 Electron */
function setupIpc({ win, skinDir, skinEnabled, setSkinEnabled, scanSkins, argPickImage, sys }) {
  const { app, dialog, ipcMain } = require('electron');
  /* 「外觀」頁（見 開發筆記 D062）：外觀包資料夾裡的每個外觀包（每次重讀，不用重開） */
  const skinList = () => ({
    dir: skinDir(),
    skins: scanSkins().map(({ folder, name, displayName, version, parts, state, reason }) => ({ folder, name, displayName, version, parts, state, reason })),
  });
  ipcMain.handle('skin:list', () => skinList());
  /* 啟用／停用：一次只啟用一個，啟用別的就換掉現在的；只能啟用現在讀得到、未啟用的。只有圖、不跑程式，不用再按一次確定 */
  ipcMain.handle('skin:enable', (_, name, on) => {
    if (on) {
      const x = scanSkins().find(s => s.name === name);
      if (!x || x.state !== 'disabled') throw new Error(L('這個外觀包現在不能啟用，關掉外觀再打開看看'));
    }
    setSkinEnabled(on ? name : null);
    return skinList();
  });
  /* 畫面一開、換外觀包時拿圖；沒啟用、或啟用的那個現在壞掉、不見了，回 null（照原本的樣子） */
  ipcMain.handle('skin:load', () => {
    const x = scanSkins().find(s => s.state === 'enabled');
    return x ? load(x) : null;
  });
  /* 「用圖檔做一個」（見 開發筆記 D066）：選圖讀成 data: 網址給畫面預覽、去背（取消回 null）；
     建立時開一個新的外觀包資料夾、寫 package.json，順便啟用（換掉現在的） */
  ipcMain.handle('skin:pick', async () => {
    let file = argPickImage;
    if (!file) {
      const r = await dialog.showOpenDialog(win(), { title: L('選一張圖'), properties: ['openFile'], filters: [{ name: L('圖檔'), extensions: Object.keys(MIME) }] });
      if (r.canceled) return null;
      file = r.filePaths[0];
    }
    return readImage(file);
  });
  ipcMain.handle('skin:create', (_, spec) => {
    const name = create(skinDir(), app.getVersion(), spec);
    setSkinEnabled(name);
    return { name, ...skinList() };
  });
  /* 編輯（見 開發筆記 D213）：載進「用圖檔做一個」的表單、存回去（回新的清單）。用資料夾名稱找；
     讀得到、版本合的（已啟用、未啟用）才能改，壞掉的讀不出圖、版本不合的可能是新版做的 */
  const editable = folder => {
    const x = scanSkins().find(s => s.folder === folder);
    if (!x || (x.state !== 'enabled' && x.state !== 'disabled')) throw new Error(L('這個外觀包現在不能編輯，關掉外觀再打開看看'));
    return x;
  };
  ipcMain.handle('skin:edit', (_, folder) => editData(editable(folder)));
  ipcMain.handle('skin:save', async (_, folder, spec) => {
    await save(skinDir(), app.getVersion(), editable(folder), spec, p => sys.trash(p));
    return skinList();
  });
  /* 刪除（見 開發筆記 D073）：整個資料夾丟到資源回收筒，要救回來去那裡還原。壞掉的也能刪。
     用資料夾名稱找（name 重複的壞掉那個跟好的同名），只能刪清單上有的。
     刪的是設定檔記的那個（啟用中、或啟用後壞掉的）就一起停用，免得之後放進同名的又自己啟用；同名的還留著一個就不動 */
  ipcMain.handle('skin:delete', async (_, folder) => {
    const x = scanSkins().find(s => s.folder === folder);
    if (!x) throw new Error(L('找不到這個外觀包，關掉外觀再打開看看'));
    await sys.trash(path.join(skinDir(), x.folder));
    if (skinEnabled() === x.name && !scanSkins().some(s => s.name === x.name)) setSkinEnabled(null);
    return skinList();
  });
}

module.exports = { scan, load, readImage, create, editData, save, setupIpc, EXTS: Object.keys(MIME) };
