/* ============================================================
   常用（見 開發筆記 D134）的清單：加／改／拿掉／搬一筆，分類的加／改名／刪／調順序（D226）。
   純函式、不碰設定檔：每支都拿整份、回新的整份（原本的不動，復原要用），對不上就報錯。
   整份是 { items, cats }：
   - items：[{ name, target, cat }]，照畫面的順序——沒分類的在前，再一個分類一段；cat 是第幾個分類（-1 沒分類）
   - cats：分類名稱，照順序（底下還沒有東西的也在）
   設定檔裡（fromSet、toSet）：launch 是 [{ name, target }]，有分類的那筆多一個 cat，寫分類的名稱；launchCats 是分類名稱。
   寫名稱、不寫第幾個：沒有分類時跟以前一模一樣，舊版 daybook 也照樣讀得懂（不認得 cat，照先後列）
   ============================================================ */
'use strict';
const { L } = require('./i18n.js');
const { catName } = require('./snippets.js');

const bySec = items => [...items].sort((a, b) => a.cat - b.cat);   // 一段一段排好；同一段的先後不變（sort 是穩定的）
const changed = () => new Error(L('常用的清單變了，請再按一次'));

/* 設定檔的兩項 → 整份。launchCats 裡沒有的名稱（手改的）當沒分類 */
function fromSet(launch, launchCats) {
  const cats = [...new Set((launchCats || []).filter(c => typeof c === 'string' && c.trim()))];
  return { items: bySec((launch || []).map(({ cat, ...x }) => ({ ...x, cat: cats.indexOf(cat) }))), cats };
}
const toSet = ({ items, cats }) => ({ launch: items.map(({ cat, ...x }) => (cat < 0 ? x : { ...x, cat: cats[cat] })), launchCats: cats });

/* 第 i 筆，target 要對得上 */
function at(st, i, target) {
  const x = Number.isInteger(i) ? st.items[i] : null;
  if (!x || x.target !== target) throw changed();
  return x;
}
/* 第幾個分類：to 是 { cat, raw（那個分類的名稱） }，-1、沒給是沒分類 */
function catAt(st, to) {
  const { cat, raw } = to || { cat: -1 };
  if (cat === -1) return -1;
  if (!Number.isInteger(cat) || st.cats[cat] === undefined || st.cats[cat] !== raw) throw changed();
  return cat;
}

/* 新的放那一段的最後面 */
const add = (st, x, to) => ({ ...st, items: bySec([...st.items, { ...x, cat: catAt(st, to) }]) });
const edit = (st, i, target, v) => { const x = at(st, i, target); return { ...st, items: st.items.map(y => (y === x ? { ...y, ...v } : y)) }; };
const remove = (st, i, target) => { const x = at(st, i, target); return { ...st, items: st.items.filter(y => y !== x) }; };

/* 搬到 to = { cat, raw, at }：第 cat 個分類（-1 沒分類）的第 at 個（搬完以後） */
function move(st, i, target, to) {
  const x = at(st, i, target), cat = catAt(st, to), n = (to || {}).at;
  const rest = st.items.filter(y => y !== x), mine = rest.filter(y => y.cat === cat);
  if (!Number.isInteger(n) || n < 0 || n > mine.length) throw changed();
  mine.splice(n, 0, { ...x, cat });
  return { ...st, items: bySec([...rest.filter(y => y.cat !== cat), ...mine]) };
}

/* ---------- 分類：c 是 { cat, raw }，名稱的規則跟剪貼簿一樣（catName） ---------- */
const addCat = (st, name) => ({ ...st, cats: [...st.cats, catName(st.cats, name, -1)] });
function catOf(st, c) {
  const i = catAt(st, c);
  if (i < 0) throw changed();
  return i;
}
function renameCat(st, c, name) {
  const i = catOf(st, c), n = catName(st.cats, name, i);
  return { ...st, cats: st.cats.map((x, j) => (j === i ? n : x)) };
}
/* 刪分類：底下的留著，搬到沒分類那段的最後面 */
function deleteCat(st, c) {
  const i = catOf(st, c);
  return { items: bySec(st.items.map(x => ({ ...x, cat: x.cat === i ? -1 : x.cat > i ? x.cat - 1 : x.cat }))), cats: st.cats.filter((_, j) => j !== i) };
}
/* 整段搬成第 to 個（搬完以後） */
function moveCat(st, c, to) {
  const i = catOf(st, c);
  if (!Number.isInteger(to) || to < 0 || to >= st.cats.length) throw changed();
  const order = st.cats.map((_, j) => j);   // 搬完以後每個位置放原本的第幾個
  order.splice(to, 0, ...order.splice(i, 1));
  return { items: bySec(st.items.map(x => ({ ...x, cat: order.indexOf(x.cat) }))), cats: order.map(j => st.cats[j]) };
}

module.exports = { fromSet, toSet, at, add, edit, remove, move, addCat, renameCat, deleteCat, moveCat };
