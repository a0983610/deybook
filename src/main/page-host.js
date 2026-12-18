/* ============================================================
   擴充頁的後台在這個獨立程序跑（見 開發筆記 D217、D219）：主程序用 Electron 的 utilityProcess 開，一個擴充一個，
   開了就一直跑，到 daybook 關掉、擴充停用才關（D217）。擴充丟錯、卡住、自己結束都只影響這個程序。
   擴充的程式檔（介面版本 1，試用中）：
     module.exports = {
       activate(ctx),              // 可省：開好時跑一次（可以 async），例如定時抓資料、用 ctx.post 送給畫面
       commands: { 名稱(args, ctx) },   // 畫面叫得到的指令（可以 async），回的東西照 JSON 轉過再傳（函式、undefined 會不見）
     }
     ctx：{ name（擴充的 name）, dataDir（給它存東西的資料夾，主程序建好）, post(event, data)（送給畫面，data 也照 JSON 轉） }
   收：{ type: 'start', file, name, dataDir }（一開始一次）、{ type: 'call', id, command, args }
   回：{ type: 'ready' }／{ type: 'failed', error }（start 的結果）、{ type: 'reply', id, ok, value | error }、{ type: 'event', event, data }
   ============================================================ */
'use strict';
const i18n = require('../shared/i18n.js');
const { L } = i18n;

/* 介面語言（見 開發筆記 D131）：同 ext-host.js，主程序用環境變數帶語言檔的資料夾、用哪一個，這裡丟的錯才跟畫面同一種語言 */
const lang = require('./locales.js').load(process.env.DAYBOOK_LANG_DIR || '', process.env.DAYBOOK_LANG_ID || null);
i18n.setDict(lang && lang.dict);

/* utilityProcess 用 process.parentPort；parser 測試用 child_process.fork 開，走 process.send */
const port = process.parentPort || {
  on: (_, fn) => process.on('message', data => fn({ data })),
  postMessage: m => process.send(m),
};

const errText = e => String((e && e.message) || e);
/* 照 JSON 轉一次：正式（utilityProcess）、測試（child_process）傳得過去的東西一樣；轉不過去（例如 BigInt、繞圈的物件）就丟錯 */
const asJson = v => (v === undefined ? null : JSON.parse(JSON.stringify(v)));

let mod = null, ctx = null, started = null;

port.on('message', async ({ data: m }) => {
  if (!m || typeof m !== 'object') return;
  if (m.type === 'start') {
    started = (async () => {
      mod = require(m.file);
      ctx = Object.freeze({
        name: m.name,
        dataDir: m.dataDir,
        post: (event, data) => port.postMessage({ type: 'event', event: String(event), data: asJson(data) }),
      });
      if (mod && typeof mod.activate === 'function') await mod.activate(ctx);
    })();
    try {
      await started;
      port.postMessage({ type: 'ready' });
    } catch (e) {
      port.postMessage({ type: 'failed', error: errText(e) });
    }
    return;
  }
  if (m.type === 'call') {
    try {
      await started;   // 主程序一定先送 start（訊息照順序到），開不起來的話這裡丟同一個錯
      const fn = mod && mod.commands && Object.hasOwn(mod.commands, m.command) ? mod.commands[m.command] : null;
      if (typeof fn !== 'function') throw new Error(L('沒有指令「{command}」', { command: m.command }));
      port.postMessage({ type: 'reply', id: m.id, ok: true, value: asJson(await fn(m.args, ctx)) });
    } catch (e) {
      port.postMessage({ type: 'reply', id: m.id, ok: false, error: errText(e) });   // 回的東西轉不成 JSON 也走這裡
    }
  }
});
