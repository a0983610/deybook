/* daybook 擴充頁的範例：Git 分支圖（擴充頁介面 1，寫法見 daybook 的 README〈寫擴充頁〉）。
   這支是「後台」：在 daybook 開的獨立程序裡跑，用 Node 執行 git；畫面在 page.html，用 daybook.call('指令') 叫這裡的 commands。
   選的資料夾記在 ctx.dataDir（daybook 給每個擴充的資料夾）的 settings.json。要這台電腦裝了 Git（git 指令叫得到）。 */
'use strict';
const { execFile } = require('child_process');
const fs = require('fs');
const path = require('path');

const confFile = ctx => path.join(ctx.dataDir, 'settings.json');
function readRepo(ctx) {
  try { return JSON.parse(fs.readFileSync(confFile(ctx), 'utf8')).repo || null; } catch { return null; }
}

/* 在 repo 裡跑 git，回輸出的文字；出錯丟 git 說的原因。GIT_TERMINAL_PROMPT=0：要帳密的遠端直接失敗，不會卡著等人打字 */
function git(repo, args, timeout = 20000) {
  return new Promise((resolve, reject) => {
    execFile('git', ['-C', repo, '-c', 'core.quotepath=false', '-c', 'i18n.logOutputEncoding=utf-8', ...args],
      { encoding: 'utf8', timeout, maxBuffer: 32 * 1024 * 1024, windowsHide: true, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } },
      (err, out, errOut) => {
        if (!err) return resolve(out);
        reject(new Error(err.code === 'ENOENT' ? '找不到 git：這台電腦要先裝 Git' : String(errOut || err.message).trim()));
      });
  });
}

/* 分支圖：全部分支的 git log --graph（最近 400 個 commit）。每一行的分支名稱前後用 \x1f 隔開，畫面拿來上色 */
async function graph(repo) {
  const out = await git(repo, ['log', '--graph', '--all', '--decorate=short', '--date=format:%Y-%m-%d %H:%M', '--format=%h %ad %an%x1f%d%x1f %s', '-n', '400']);
  const head = (await git(repo, ['branch', '--show-current'])).trim();
  return { repo, head, lines: out.replace(/\n$/, '').split('\n') };
}

let fetching = false;
module.exports = {
  commands: {
    // 打開時：選過資料夾就畫，沒選過回 { repo: null }
    async load(_, ctx) {
      const repo = readRepo(ctx);
      return repo ? graph(repo) : { repo: null };
    },
    // 選了資料夾：要在 Git 的資料夾裡（子資料夾也行，記它的最上層）
    async setRepo({ repo }, ctx) {
      const top = (await git(repo, ['rev-parse', '--show-toplevel'])).trim();
      fs.writeFileSync(confFile(ctx), JSON.stringify({ repo: top }));
      return graph(top);
    },
    // 抓取更新：git fetch 要多久不一定（daybook 一個指令最多等 30 秒），先回 'started'，抓完用 ctx.post('fetched') 通知畫面
    fetch(_, ctx) {
      const repo = readRepo(ctx);
      if (!repo) throw new Error('還沒選資料夾');
      if (fetching) return 'busy';
      fetching = true;
      git(repo, ['fetch', '--all', '--prune'], 5 * 60 * 1000)
        .then(() => ctx.post('fetched', { ok: true }), e => ctx.post('fetched', { ok: false, error: e.message }))
        .finally(() => { fetching = false; });
      return 'started';
    },
  },
};
