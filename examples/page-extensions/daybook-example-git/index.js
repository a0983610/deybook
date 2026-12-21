/* daybook 擴充頁的範例：Git 版本圖（擴充頁介面 1，寫法見 daybook 的 README〈寫擴充頁〉）。
   這支是「後台」：在 daybook 開的獨立程序裡跑，用 Node 執行 git，把 commit 的資料（parents、分支、作者…）交給畫面；
   線怎麼畫在畫面（page.html）算。畫面用 daybook.call('指令', args) 叫這裡的 commands。
   選的資料夾記在 ctx.dataDir（daybook 給每個擴充的資料夾）的 settings.json。要這台電腦裝了 Git（git 指令叫得到）。 */
'use strict';
const { execFile } = require('child_process');
const fs = require('fs');
const path = require('path');

const PAGE = 200;   // 一次給畫面幾個 commit；捲到底再要下一批
const SEARCH_MAX = 300;   // 找 commit 最多列幾個
const SEP = '\x1f', END = '\x1e';
const FMT = ['%H', '%P', '%D', '%an', '%ae', '%at', '%s'].join(SEP) + END;   // 一個 commit 一筆：hash、parents、分支標籤、作者、email、時間、第一行

const confFile = ctx => path.join(ctx.dataDir, 'settings.json');
function readRepo(ctx) {
  try { return JSON.parse(fs.readFileSync(confFile(ctx), 'utf8')).repo || null; } catch { return null; }
}

/* 在 repo 裡跑 git，回輸出的文字；出錯丟 git 說的原因。GIT_TERMINAL_PROMPT=0：要帳密的遠端直接失敗，不會卡著等人打字 */
function git(repo, args, timeout = 20000) {
  return new Promise((resolve, reject) => {
    execFile('git', ['-C', repo, '-c', 'core.quotepath=false', '-c', 'i18n.logOutputEncoding=utf-8', ...args],
      { encoding: 'utf8', timeout, maxBuffer: 64 * 1024 * 1024, windowsHide: true, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } },
      (err, out, errOut) => {
        if (!err) return resolve(out);
        reject(new Error(err.code === 'ENOENT' ? '找不到 git：這台電腦要先裝 Git' : String(errOut || err.message).trim()));
      });
  });
}
const hasHead = repo => git(repo, ['rev-parse', '-q', '--verify', 'HEAD']).then(() => true, () => false);   // 還沒有 commit 的 repo 沒有 HEAD

function parseLog(out) {
  return out.split(END).map(s => s.replace(/^\n/, '')).filter(Boolean).map(s => {
    const [h, p, d, an, ae, at, subject] = s.split(SEP);
    return { h, p: p ? p.split(' ') : [], refs: d ? d.split(', ') : [], an, ae, at: Number(at), s: subject };
  });
}

/* 目前在哪個分支（沒有分支時寫短的 hash）、有哪些遠端（畫面分得出 origin/main 是遠端的） */
async function info(repo) {
  const branch = (await git(repo, ['branch', '--show-current'])).trim();
  const head = branch || (await hasHead(repo) ? (await git(repo, ['rev-parse', '--short', 'HEAD'])).trim() : '');
  const remotes = (await git(repo, ['remote'])).split('\n').map(s => s.trim()).filter(Boolean);
  return { repo, head, detached: !branch && !!head, remotes };
}

/* 一批 commit：all＝全部分支（含遠端、標籤），不然只看目前的分支。照時間排（--date-order：子一定在父前面，畫線才接得上）。skip 是已經給過幾個 */
async function log(repo, all, skip = 0) {
  if (!all && !(await hasHead(repo))) return { commits: [], more: false };
  const out = await git(repo, ['log', '--date-order', '--decorate=short', `--format=${FMT}`, '-n', String(PAGE + 1), `--skip=${skip}`, all ? '--all' : 'HEAD', '--']);
  const commits = parseLog(out);
  return { commits: commits.slice(0, PAGE), more: commits.length > PAGE };
}

/* 找 commit：說明（不分大小寫）、作者、hash 開頭，三種都找、合在一起照時間排 */
async function search(repo, q, all) {
  const scope = all ? '--all' : 'HEAD';
  if (!all && !(await hasHead(repo))) return [];
  const base = ['log', '--date-order', '--decorate=short', `--format=${FMT}`, '-n', String(SEARCH_MAX), '-i', '-F'];
  const outs = await Promise.all([git(repo, [...base, `--grep=${q}`, scope, '--']), git(repo, [...base, `--author=${q}`, scope, '--'])]);
  if (/^[0-9a-f]{4,40}$/i.test(q)) outs.push(await git(repo, ['log', '-1', '--decorate=short', `--format=${FMT}`, q.toLowerCase(), '--']).catch(() => ''));
  const seen = new Map();
  for (const c of outs.flatMap(parseLog)) seen.set(c.h, c);
  return [...seen.values()].sort((a, b) => b.at - a.at).slice(0, SEARCH_MAX);
}

/* 一個 commit 的詳細：完整的說明、作者、提交的人，改了哪些檔（跟第一個 parent 比；第一個 commit 跟空的比）、各加減幾行 */
async function show(repo, hash) {
  if (!/^[0-9a-f]{4,40}$/.test(hash)) throw new Error('不是 commit 的 hash');
  const out = await git(repo, ['show', '-s', '--decorate=short', `--format=${['%H', '%P', '%D', '%an', '%ae', '%at', '%cn', '%ce', '%ct', '%B'].join(SEP)}`, hash, '--']);
  const [h, p, d, an, ae, at, cn, ce, ct, ...body] = out.split(SEP);
  const parents = p ? p.split(' ') : [];
  const changes = kind => git(repo, parents.length ? ['diff', '--no-renames', kind, parents[0], h, '--'] : ['diff-tree', '-r', '--root', '--no-commit-id', '--no-renames', kind, h, '--']);
  const [num, names] = await Promise.all([changes('--numstat'), changes('--name-status')]);
  const stat = new Map(num.split('\n').filter(Boolean).map(l => { const [a, del, ...f] = l.split('\t'); return [f.join('\t'), { add: a === '-' ? null : Number(a), del: del === '-' ? null : Number(del) }]; }));
  const files = names.split('\n').filter(Boolean).map(l => { const [st, ...f] = l.split('\t'); const file = f.join('\t'); return { status: st[0], file, ...(stat.get(file) || { add: null, del: null }) }; });
  return { h, p: parents, refs: d ? d.split(', ') : [], an, ae, at: Number(at), cn, ce, ct: Number(ct), message: body.join(SEP).replace(/\s+$/, ''), files };
}

const repoOf = ctx => { const r = readRepo(ctx); if (!r) throw new Error('還沒選資料夾'); return r; };
let fetching = false;
module.exports = {
  commands: {
    // 打開時：選過資料夾就給第一批，沒選過回 { repo: null }
    async load({ all = true } = {}, ctx) {
      const repo = readRepo(ctx);
      if (!repo) return { repo: null };
      return { ...(await info(repo)), ...(await log(repo, all)) };
    },
    // 選了資料夾：要在 Git 的資料夾裡（子資料夾也行，記它的最上層）
    async setRepo({ repo, all = true }, ctx) {
      const top = (await git(repo, ['rev-parse', '--show-toplevel'])).trim();
      fs.writeFileSync(confFile(ctx), JSON.stringify({ repo: top }));
      return { ...(await info(top)), ...(await log(top, all)) };
    },
    // 捲到底：下一批
    more({ all = true, skip = 0 }, ctx) { return log(repoOf(ctx), all, Number(skip) || 0); },
    find({ q, all = true }, ctx) { return search(repoOf(ctx), String(q || '').trim(), all); },
    detail({ hash }, ctx) { return show(repoOf(ctx), String(hash || '')); },
    // 抓取更新：git fetch 要多久不一定（daybook 一個指令最多等 30 秒），先回 'started'，抓完用 ctx.post('fetched') 通知畫面
    fetch(_, ctx) {
      const repo = repoOf(ctx);
      if (fetching) return 'busy';
      fetching = true;
      git(repo, ['fetch', '--all', '--prune'], 5 * 60 * 1000)
        .then(() => ctx.post('fetched', { ok: true }), e => ctx.post('fetched', { ok: false, error: e.message }))
        .finally(() => { fetching = false; });
      return 'started';
    },
  },
};
