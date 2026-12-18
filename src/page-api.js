/* ============================================================
   擴充頁用的 page.js（介面版本 1，試用中，見 開發筆記 D221）：擴充頁的 html 在自己的程式前面寫
     <script src="/_daybook/page.js"></script>
   就有 window.daybook（主程序照 extpage://<擴充>/_daybook/page.js 給這支）：
     daybook.call(指令, args)   → Promise：叫後台 commands 裡的那個指令，回它回的（照 JSON 轉過）；出錯 reject，message 寫原因
     daybook.on(事件, fn)       → 後台 ctx.post(事件, data) 送來時叫 fn(data)；回一個函式，叫了就不收
     daybook.onExit(fn)          → 後台結束了（當掉、被停掉）時叫 fn(exit 碼)；下次 call 會再開一個新的
     daybook.pickFolder(標題)    → Promise：跳選資料夾的視窗，回選的路徑，取消回 null
     daybook.toast(字)           → daybook 下面跳提示
   顏色、字型跟著 daybook（黑暗模式、外觀頁選的字型）：html 上的 CSS 變數
     --daybook-bg 底色、--daybook-panel 側欄的底色、--daybook-text 字、--daybook-muted 淡字、--daybook-accent 強調色、--daybook-line 框線、
     --daybook-font 介面字型、--daybook-mono 內容字型、--daybook-size 內容字的大小；html 的 data-daybook-theme 是 light 或 dark
   跟 daybook 的畫面（parent）只用 postMessage 說話：{ daybookPage: 1, ... }
   ============================================================ */
(() => {
  'use strict';
  if (window.daybook) return;
  let seq = 0;
  const waits = new Map();   // 等著回的：id → { resolve, reject }
  const handlers = new Map();   // 事件 → Set(fn)
  const exits = new Set();
  const post = m => parent.postMessage({ daybookPage: 1, ...m }, '*');
  const ask = (op, more) => new Promise((resolve, reject) => {
    const id = ++seq;
    waits.set(id, { resolve, reject });
    post({ id, op, ...more });
  });
  addEventListener('message', e => {
    const m = e.data;
    if (e.source !== parent || !m || m.daybookPage !== 1) return;
    if (m.id != null) {
      const w = waits.get(m.id);
      if (!w) return;
      waits.delete(m.id);
      if (m.ok) w.resolve(m.value); else w.reject(new Error(m.error));
      return;
    }
    if (m.theme) {
      const s = document.documentElement.style;
      for (const [k, v] of Object.entries(m.theme.vars)) s.setProperty(k, v);
      s.colorScheme = m.theme.dark ? 'dark' : 'light';
      document.documentElement.dataset.daybookTheme = m.theme.dark ? 'dark' : 'light';
    }
    if (m.event != null) for (const fn of handlers.get(m.event) || []) fn(m.data);
    if (m.exit !== undefined) for (const fn of exits) fn(m.exit);
  });
  window.daybook = Object.freeze({
    call: (command, args) => ask('call', { command: String(command), args: args === undefined ? null : args }),
    on(event, fn) {
      const k = String(event);
      if (!handlers.has(k)) handlers.set(k, new Set());
      handlers.get(k).add(fn);
      return () => handlers.get(k).delete(fn);
    },
    onExit(fn) { exits.add(fn); return () => exits.delete(fn); },
    pickFolder: title => ask('pickFolder', { title: title == null ? '' : String(title) }),
    toast: text => post({ op: 'toast', text: String(text) }),
  });
  post({ op: 'ready' });   // 畫面收到就送顏色、字型過來
})();
