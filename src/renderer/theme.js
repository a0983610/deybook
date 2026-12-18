/* 畫面第一次畫出來之前就要套上的設定（放在 <head>，不會先閃一下別的樣子）。都記在這台電腦：
   - 亮／暗（見 開發筆記 D034）：沒切過就不設，跟 Windows 設定走
   - 縮放（見 開發筆記 D042）：上次調的比例
   - 左欄寬度（見 開發筆記 D074）：上次拉的寬度；之後拉、點兩下還原由 app.js 的 applySide 改
   - 左欄收起來（見 開發筆記 D083）：點頁籤列的「日記本」收起來的；之後由 app.js 的 setSideOff 改
   - 左欄放哪一個（見 開發筆記 D093）：日記本、剪貼簿或常用（D134）；之後由 app.js 的 showSide 改
   - 中間是不是記事本（見 開發筆記 D102）、MD 檢視（D118）、截圖（D129）：之後由 app.js 的 setNoteMode、setMdMode、setShotMode 改
   - 字型、內容字的大小（見 開發筆記 D113）：之後由 app.js 的 setFont 改，套上都叫這裡的 applyFont
   - 藏起來的頁籤（見 開發筆記 D146）：之後由 app.js 的 setHideTabs 改
   - 頁籤的順序（見 開發筆記 D151）：之後由 app.js 的 setTabOrder 改，套上都叫這裡的 applyTabOrder
   - 頁籤列藏、排的 CSS（見 開發筆記 D218）：照 TABS 產生（applyTabCss） */
'use strict';
/* 字型（D113）：f 是 { ui, mono, size }——介面、內容的字型名稱，內容字的大小（px）；沒有的照 style.css 的預設。
   選的字型沒有中文字時，中文照舊用微軟正黑體。FONT_SIZE 要跟 style.css 的 --fs 一樣 */
const FONT_SIZE = 14, FONT_MIN = 10, FONT_MAX = 24;
const cssFont = name => `"${name.replace(/["\\]/g, '\\$&')}"`;
function applyFont(f) {
  const s = document.documentElement.style;
  const stack = (name, last) => `${cssFont(name)}, "Microsoft JhengHei UI", "Microsoft JhengHei", ${last}`;
  const size = Number(f.size);
  if (size >= FONT_MIN && size <= FONT_MAX) s.setProperty('--fs', `${size}px`); else s.removeProperty('--fs');
  if (typeof f.ui === 'string' && f.ui) s.setProperty('--ui-font', stack(f.ui, 'sans-serif')); else s.removeProperty('--ui-font');
  if (typeof f.mono === 'string' && f.mono) s.setProperty('--mono', stack(f.mono, 'monospace')); else s.removeProperty('--mono');
}
try {
  applyFont(JSON.parse(localStorage.getItem('daybook.font')) || {});
} catch { /* 讀不到就照預設 */ }
/* 頁籤列的登記表（見 開發筆記 D218）：TABS 是有哪些頁籤、預設的順序；TAB_FIXED 是不能藏的（日記本，D146）。
   頁籤列的鈕在 index.html 的 #activity（data-tab 是哪一個）；名稱、點了做什麼在 app.js 的 TAB_DEFS；藏、排的 CSS 照這裡產生（applyTabCss）。
   頁籤的順序（D151）：記的是空白隔開的（例 "note journal snip md shot launch"），
   tabOrder 只認 TABS 裡的字、重複的不算，沒寫到的照預設接在後面（之後加新頁籤，調過順序的人那格先排最後）。
   applyTabOrder 設 html 的 --ord-journal 這些，applyTabCss 產生的 CSS 照它排 */
const TABS = ['journal', 'snip', 'note', 'md', 'shot', 'launch'];
const TAB_FIXED = ['journal'];
// ids：有哪些頁籤（照預設的順序）；擴充頁讀進來之後 app.js 帶上擴充頁的再排一次（D221）
function tabOrder(saved, ids = TABS) {
  const o = [...new Set(String(saved || '').split(' ').filter(k => ids.includes(k)))];
  return [...o, ...ids.filter(k => !o.includes(k))];
}
function applyTabOrder(o) {
  o.forEach((k, i) => document.documentElement.style.setProperty(`--ord-${k}`, String(i)));
}
/* 頁籤列的 CSS 照登記表產生（D218，原本在 style.css 一個 id 一條）：每個頁籤一條 order（html 的 --ord-xxx，沒調過照 TABS 的位置）；
   能藏的多一條：html 的 data-hide-tabs 有它就不顯示（頁籤列的鈕、F1 的分頁，D146、D156）；齒輪排在全部頁籤後面（D092、D151）。
   CSP 不給 <style>，用 constructable stylesheet（adoptedStyleSheets）。ids 只能是英文小寫、數字、-、_（直接寫進選擇器；擴充頁的是 x_<擴充>_<頁>，D221） */
const tabSheet = new CSSStyleSheet();
function applyTabCss(ids) {
  tabSheet.replaceSync([
    ...ids.map((k, i) => `#activity > [data-tab="${k}"] { order: var(--ord-${k}, ${i}); }`),
    ...ids.filter(k => !TAB_FIXED.includes(k))
      .map(k => `:root[data-hide-tabs~="${k}"] #activity > [data-tab="${k}"], :root[data-hide-tabs~="${k}"] #helpTabs [data-page="${k}"] { display: none; }`),
    `#actSettings { order: ${ids.length}; }`,
  ].join('\n'));
}
document.adoptedStyleSheets = [...document.adoptedStyleSheets, tabSheet];
applyTabCss(TABS);
try {
  applyTabOrder(tabOrder(localStorage.getItem('daybook.tabOrder')));
} catch { /* 讀不到就照預設 */ }
try {
  const t = localStorage.getItem('daybook.theme');
  if (t === 'dark' || t === 'light') document.documentElement.dataset.theme = t;
} catch { /* 讀不到就跟系統 */ }
try {
  const z = Number(localStorage.getItem('daybook.zoom'));
  if (z > 0 && z !== 1) {
    window.daybook.setZoom(z);
    document.documentElement.style.setProperty('--zoom', String(z));   // 標題列照這個縮回去（D100）
  }
} catch { /* 讀不到就 100% */ }
try {
  const w = Number(JSON.parse(localStorage.getItem('daybook.sizes'))?.side);
  if (w > 0) document.documentElement.style.setProperty('--side-w', `${w}px`);
} catch { /* 讀不到就 180px */ }
try {
  if (localStorage.getItem('daybook.sideOff') === '1') document.documentElement.dataset.side = 'off';
} catch { /* 讀不到就打開 */ }
try {
  const v = localStorage.getItem('daybook.sideView');
  if (v === 'snip' || v === 'launch') document.documentElement.dataset.sideView = v;
} catch { /* 讀不到就日記本 */ }
try {
  const v = localStorage.getItem('daybook.view');
  if (v === 'note' || v === 'md' || v === 'shot') document.documentElement.dataset.view = v;
} catch { /* 讀不到就日記 */ }
try {
  const h = localStorage.getItem('daybook.hideTabs');   // 空白隔開，例 "snip shot"；applyTabCss 只認 TABS 裡能藏的，別的字不會藏到什麼
  if (h) document.documentElement.dataset.hideTabs = h;
} catch { /* 讀不到就全部顯示 */ }
