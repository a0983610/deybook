/* 擴充頁的後台：第一次點開這個擴充的頁籤時開始跑（獨立程序，Node），一直跑到關掉 daybook 或停用擴充。
   畫面用 daybook.call('指令名', args) 叫下面 commands 裡的函式，回的東西照 JSON 轉過再傳給畫面。
   讀寫檔案、跑別的程式、連網都在這裡做（畫面做不到）。寫法見 AGENTS.md */
'use strict';
const os = require('os');

module.exports = {
  // 可省：後台開好時跑一次（可以 async，10 秒內要跑完）。
  // ctx：name（擴充的 name）、dataDir（給這個擴充存東西的資料夾）、post(事件, data)（主動送給畫面，畫面用 daybook.on 收）
  activate(ctx) {},

  commands: {
    // 範例指令：畫面叫 daybook.call('hello', { who: '…' })
    hello(args, ctx) {
      return {
        text: `哈囉，${(args && args.who) || '你'}`,
        node: process.versions.node,   // 後台跑的 Node 版本（跟著 daybook 走）
        host: os.hostname(),
        at: new Date().toISOString(),
      };
    },
  },
};
