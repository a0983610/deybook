/* ============================================================
   剪貼簿、常用的卡片清單共用（見 開發筆記 D183）：拖拉、Alt+↑↓ 調順序（D125），「＋ 新增」的表單開在最後面、捲到底（D126）。
   文件檢視釘住的資料夾調順序也用這裡的 hookHead（D210：釘住的那行當分類那行，底下的列只算位置）。
   清單裡的分類（D195、D200）也是兩邊共用（makeCats，D226）。
   卡片長什麼樣、存到哪、編輯表單的欄位和按鍵留在 app.js。叫的時候才用到 app.js 的 act、toast、el、button、errMsg、isEnter、listBusyStop。
   畫面用 <script> 載入，排在 app.js 前面（全域的 makeReorder、makeCats）
   ============================================================ */
'use strict';

/* 一個調得了順序的卡片清單，回 { hook(box, handle, x), add(before, where) }：
   list：清單的 id；card：卡片的 class；handle：卡片上按得到的那顆的 class（Alt+↑↓ 按在它上面、鍵盤搬完游標回它）
   busy()：有一張在編輯（含新增）——不給搬，提示 busyMsg（搬完要重畫，打到一半的會被洗掉，D125）
   save(x, to)：把 x（清單給的那一筆，帶 index）存成第 to 筆；refresh()：重畫清單
   files：從外面拖檔案進來（常用）{ over(e), leave(), drop(e) }；清單裡正在搬的時候不算
   edit(box, where)：「＋ 新增」在 box 裡開表單（where 是 add 給的，原樣傳過來）
   清單裡夾著分類那行時（剪貼簿 D195、常用 D226；makeCats 的 reorder 給好了）多給三個，不給就是只有卡片、to 是第幾筆：
   head：分類那行的 class（不能拖，但算位置：放開、Alt+↑↓ 可以越過它）
   target(x, at, els)：x 放在 els[at] 前面（at 是 els.length 就是最後面）要存成的 to，搬回原地回 null
   focus(to)：鍵盤搬完，游標回哪一顆
   分類那行也調得了順序時（剪貼簿，D200）再給 heads：{ save(x, to)：把第 x.index 個分類那段存成第 to 個；focus(to)：鍵盤搬完游標回哪一顆 }
   hook：每張卡片畫好時叫，整張拖得動、handle 上 Alt+↑↓ 搬一格；add：「＋ 新增」，表單開在 before 前面（沒給就是最後面）；
   hookHead：每個分類那行畫好時叫（有給 heads 才用），整行拖得動、h 上 Alt+↑↓ 跟上一個／下一個分類換位置 */
function makeReorder({ list, card, handle, busy, busyMsg, save, refresh, files, edit, head, target, focus, heads }) {
  const ul = document.getElementById(list);
  let drag = null;   // 拖著的那一筆
  let dragHead = false;   // 拖的是分類那行（D200）
  const els = () => [...ul.querySelectorAll(head ? `:scope > .${card}, :scope > .${head}` : `:scope > .${card}`)];
  // 只有卡片：插在第 at 張前面，搬完以後是第 to 筆
  const toOf = target || ((x, at) => { const to = at > x.index ? at - 1 : at; return to === x.index ? null : to; });
  const focusOf = focus || (to => ul.querySelectorAll(`:scope > .${card} .${handle}`)[to]?.focus());
  const move = (x, to, keys, h) => act(async () => {   // h：搬的是分類那行（D200）
    await (h ? heads.save : save)(x, to);
    await refresh();
    if (keys) (h ? heads.focus : focusOf)(to);   // 鍵盤搬的游標跟著那張，接著按得到
  });
  /* 放開會插在哪：滑鼠下面有幾張卡片（和分類那行）的中線在它上面，就插在第幾張前面（卡片中間的空隙、最下面的空白也算得出來）；
     to 是搬完以後在哪，搬回原地的不算（不畫線、放開也不動） */
  function dropAt(e) {
    if (!drag) return null;
    if (dragHead) return headDropAt(e);
    const cards = els();
    const at = cards.filter(c => { const r = c.getBoundingClientRect(); return r.top + r.height / 2 < e.clientY; }).length;
    const to = toOf(drag, at, cards);
    return to == null ? null : { at, to, cards };
  }
  /* 拖的是分類那行（D200）：一段（分類那行到它最後一張）算一塊，滑鼠下面有幾段的中線在它上面，就插在第幾個分類前面；
     沒分類那段不算（分類不會搬到它前面，拖到那裡就是第一個）。to 是搬完以後第幾個分類，搬回原地的不算 */
  function headDropAt(e) {
    const all = els(), hs = all.filter(c => c.classList.contains(head));
    const at = hs.filter((h, i) => {
      const end = i + 1 < hs.length ? all[all.indexOf(hs[i + 1]) - 1] : all[all.length - 1];   // 這一段最後一張（沒有卡片就是分類那行自己）
      return (h.getBoundingClientRect().top + end.getBoundingClientRect().bottom) / 2 < e.clientY;
    }).length;
    const to = at > drag.index ? at - 1 : at;
    return to === drag.index ? null : { at, to, cards: hs, last: all[all.length - 1] };
  }
  // 插進去的位置畫一條線：插在第 at 張前面就畫在它上緣，插在最後面就畫在最後一張下緣（分類那段搬到最後面是清單最後一張，last）
  function dropMark(d) {
    for (const c of ul.querySelectorAll('.drop-before, .drop-after')) c.classList.remove('drop-before', 'drop-after');
    if (!d) return;
    if (d.at < d.cards.length) d.cards[d.at].classList.add('drop-before');
    else (d.last || d.cards[d.at - 1]).classList.add('drop-after');
  }
  const isFiles = e => !!files && !drag && [...e.dataTransfer.types].includes('Files');   // 從外面拖檔案進來（不是在清單裡搬）
  ul.addEventListener('dragover', e => {
    if (isFiles(e)) { files.over(e); return; }
    const d = dropAt(e);
    dropMark(d);
    if (!d) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
  });
  ul.addEventListener('dragleave', e => {
    if (ul.contains(e.relatedTarget)) return;
    dropMark(null);
    files?.leave();
  });
  ul.addEventListener('dragend', () => { drag = null; dropMark(null); });
  ul.addEventListener('drop', e => {
    files?.leave();
    if (isFiles(e)) { files.drop(e); return; }
    const d = dropAt(e), x = drag;
    drag = null;
    dropMark(null);
    if (!d) return;
    e.preventDefault();
    move(x, d.to, false, dragHead);
  });
  return {
    hook(box, h, x) {
      box.draggable = true;
      box.addEventListener('dragstart', e => {
        if (busy()) { e.preventDefault(); toast(busyMsg, true); return; }
        drag = x;
        dragHead = false;
        e.dataTransfer.effectAllowed = 'move';
      });
      // 上：放在上一個前面；下：放在下一個後面（＝再下一個前面）。上一個、下一個是分類那行就是越過它、換到隔壁那段（D195）。碰到頂、底就不動
      h.addEventListener('keydown', e => {
        if (!e.altKey || e.ctrlKey || e.shiftKey || e.metaKey || !['ArrowUp', 'ArrowDown'].includes(e.key)) return;
        e.preventDefault();
        const all = els(), i = all.indexOf(box);
        const at = e.key === 'ArrowUp' ? i - 1 : i + 2;
        if (i < 0 || at < 0 || at > all.length) return;
        if (busy()) { toast(busyMsg, true); return; }
        const to = toOf(x, at, all);
        if (to != null) move(x, to, true);
      });
    },
    // 分類那行（D200）：整行拖得動（連它的卡片整段搬）；h 上 Alt+↑↓ 跟上一個／下一個分類換位置，碰到頂、底就不動
    hookHead(row, h, x) {
      row.draggable = true;
      row.addEventListener('dragstart', e => {
        if (busy()) { e.preventDefault(); toast(busyMsg, true); return; }
        drag = x;
        dragHead = true;
        e.dataTransfer.effectAllowed = 'move';
      });
      h.addEventListener('keydown', e => {
        if (!e.altKey || e.ctrlKey || e.shiftKey || e.metaKey || !['ArrowUp', 'ArrowDown'].includes(e.key)) return;
        e.preventDefault();
        const to = x.index + (e.key === 'ArrowUp' ? -1 : 1);
        if (to < 0 || to >= els().filter(c => c.classList.contains(head)).length) return;
        if (busy()) { toast(busyMsg, true); return; }
        move(x, to, true, true);
      });
    },
    add(before, where) {
      const open = ul.querySelector(`.${card}[data-new]`);
      if (open) { open.querySelector('input').focus(); return; }   // 已經開著一張新的
      if (listBusyStop(list)) return;   // 別張在編輯（D174）
      const box = el('div');
      box.dataset.new = '';
      ul.querySelector(':scope > .empty')?.remove();
      ul.insertBefore(box, before || null);   // 新的放最後面（D126；有分類時是那一段的最後面，D195）：表單開在存了以後的位置
      edit(box, where);
      // 看得到整張：游標進第一格時只把那格捲到中間，左欄矮時儲存鈕會被切掉。最後一張就捲到底；在中間（D195）就捲到下緣露出來
      if (!before) { ul.scrollTop = ul.scrollHeight; return; }
      const over = box.getBoundingClientRect().bottom - ul.getBoundingClientRect().bottom;
      if (over > 0) ul.scrollTop += over;
    },
  };
}

/* 清單裡的分類（見 開發筆記 D195、D200；原本在 app.js 的剪貼簿那段，常用也要就搬來共用，D226）：
   沒分類的放最上面、不寫分類名，底下一個分類一段（分類那行＋卡片），都攤開；點分類那行收起來／打開，收起來的照名稱記在這台電腦。
   分類那行、改名的輸入框兩邊同一套樣子（class 是 snip-cat…）。
   list、card、handle：同 makeReorder；order()：這個清單的 makeReorder（它要用這裡的 reorder，所以給函式）
   foldKey：收起來的記在 localStorage 的哪一項；draw()：重畫（收、開）；refresh()：重讀再重畫
   addTip：分類的「＋」滑過的提示；onAdd(c, b)：按了那顆「＋」（b）
   save(x, to)：把卡片 x 搬到 to = { cat, raw, at }；catAdd(name)、catRename(c, name)、catDel(c)、catMove(c, to)：分類的改動存起來。
   c 是清單給的那個分類 { index, name, raw }，raw 是認它用的（對不上主程序會拒絕）
   回：
   rows(items, cats, cardOf)：清單由上到下的元素；items 每筆帶 cat（第幾個分類，-1 沒分類），叫 cardOf 畫時多帶 pos（那一段的第幾張）
   reorder：makeReorder 要的 save、head、target、focus、heads
   form(c)：在那一段的最後面開新增的表單（沒給 c 是沒分類那段）；addNew()：「＋ 分類」；unfold(c)：收著的記成打開（還沒重畫）
   toOf(c)：那個分類寫成 { cat, raw }；at(y)：畫面上 y 那裡是哪個分類（沒分類那段是 null）；rowOf(i)、nameOf(i)：第 i 個分類那行、名稱那顆 */
function makeCats({ list, card, handle, order, foldKey, draw, refresh, addTip, onAdd, save, catAdd, catRename, catDel, catMove }) {
  const ul = document.getElementById(list);
  const fold = (() => { try { return new Set(JSON.parse(localStorage.getItem(foldKey)) || []); } catch { return new Set(); } })();
  let cats = [];   // 上一次畫的分類
  let secN = [];   // 上一次畫的每一段有幾張（含收著的）：[0] 是沒分類的，[i + 1] 是第 i 個分類
  function foldSet(name, on) {
    if (on === fold.has(name)) return;
    if (on) fold.add(name); else fold.delete(name);
    try { localStorage.setItem(foldKey, JSON.stringify([...fold])); } catch { /* 記不住就算了 */ }
  }
  const rowOf = i => ul.querySelector(`:scope > .snip-cat[data-cat="${i}"]`);
  const nameOf = i => rowOf(i)?.querySelector('.snip-cat-name');
  const toOf = c => (c ? { cat: c.index, raw: c.raw } : { cat: -1 });
  function rows(items, newCats, cardOf) {
    const sec = c => items.filter(x => x.cat === c).map((x, pos) => ({ ...x, pos }));   // 一段的卡片，pos 是這一段的第幾張
    const cardIn = x => {
      const box = cardOf(x);
      box.dataset.cat = x.cat;   // 放開位置、鍵盤搬完找回這張用（D195）
      box.dataset.pos = x.pos;
      return box;
    };
    cats = newCats;
    secN = [-1, ...cats.map(c => c.index)].map(c => sec(c).length);
    const out = sec(-1).map(cardIn);
    for (const c of cats) {
      out.push(row(c));
      if (!fold.has(c.name)) out.push(...sec(c.index).map(cardIn));   // 收著的不畫：拖拉、Alt+↑↓ 只算看得到的
    }
    return out;
  }
  /* 分類那行（D195）：點名稱收起來／打開（收起來的寫幾張）；滑過、Tab 選到時右邊出現 ＋（在這一段最後面新增）、✎ 改名、× 刪除 */
  function row(c) {
    const box = el('div', 'snip-cat'), folded = fold.has(c.name);
    box.dataset.cat = c.index;
    const name = button('snip-cat-name', null, () => {
      if (listBusyStop(list)) return;   // 要整份重畫，打到一半的會被洗掉（D174）
      foldSet(c.name, !folded);
      act(async () => { await draw(); nameOf(c.index)?.focus(); });   // 游標留在這行，接著按 Enter 再收／開
    });
    name.title = folded ? L('點一下打開；拖拉或 Alt+↑↓ 調順序') : L('點一下收起來；拖拉或 Alt+↑↓ 調順序');
    name.setAttribute('aria-expanded', String(!folded));
    name.append(el('span', 'snip-cat-arrow', folded ? '▸' : '▾'), el('span', 'snip-cat-text', c.name));
    if (folded) name.append(el('span', 'snip-cat-n', `(${secN[c.index + 1]})`));
    order().hookHead(box, name, c);   // 調順序（D200）：整行拖得動、連卡片整段搬；游標在名稱上 Alt+↑↓ 跟隔壁的分類換位置
    const add = button('add', '＋', () => onAdd(c, add));   // 不翻：符號（滑過的提示在 title）
    add.title = addTip;
    // ✎ ×（照常用，D134）：左欄預設 180px，用字的「改名」「刪除」會把分類名稱擠掉
    const ed = button('edit', '✎', () => { if (!listBusyStop(list)) editName(box, c); });
    ed.title = L('改名');
    const del = button('del', '×', () => {
      if (listBusyStop(list)) return;
      act(async () => {
        await catDel(c);   // 不跳詢問，卡片搬到最上面沒分類的；誤刪按 Ctrl+Z 復原（D028）
        foldSet(c.name, false);   // 之後再開同名的分類不會一開始就收著
        toast(L('已刪除分類「{name}」，卡片搬到最上面（Ctrl+Z 復原）', { name: c.name }));
        await refresh();
      });
    });
    del.title = L('刪除分類（卡片搬到最上面）');
    const tools = el('span', 'snip-cat-tools');
    tools.append(add, ed, del);
    box.append(name, tools);
    return box;
  }
  /* 分類改名、「＋ 分類」新增共用（c 是 null 是新增，那行放在最後面）：分類那行換成輸入框。照記事清單改名（noteInput，D188）——
     Enter 存（錯了提示、框留著改）、Esc 取消，點別的地方也算 Enter（錯了提示、還原）；沒改、新的沒打字就是取消 */
  function editName(box, c) {
    box.className = 'snip-cat editing';
    box.draggable = false;   // 分類那行拖得動（D200），不然在輸入框裡用滑鼠選字會變成拖整行（同卡片的編輯表單，D125）
    const input = el('input', 'snip-cat-in');
    input.value = c ? c.name : '';
    input.placeholder = L('分類名稱　Enter 儲存、Esc 取消');
    input.spellcheck = false;
    box.replaceChildren(input);
    input.focus();
    input.select();
    let state = 'editing';
    const finish = async (ok, blur) => {
      if (state !== 'editing') return;
      const name = input.value.trim();
      if (ok && name !== (c ? c.name : '')) {
        state = 'saving';
        try {
          if (c) await catRename(c, name); else await catAdd(name);
          if (c && fold.has(c.name)) { foldSet(c.name, false); foldSet(name, true); }   // 收著的改名照樣收著
        } catch (e) {
          toast(errMsg(e), true);
          state = 'editing';
          if (!blur) { input.focus(); return; }
        }
      }
      state = 'done';
      await act(refresh);
      if (!blur) nameOf(c ? c.index : cats.length - 1)?.focus();   // 游標回那個分類（新的在最後面）
    };
    input.addEventListener('keydown', e => {
      if (isEnter(e)) { e.preventDefault(); finish(true, false); }
      if (e.key === 'Escape') { e.preventDefault(); finish(false, false); }
    });
    input.addEventListener('blur', () => finish(true, true));
  }
  /* 放在 els[at] 前面會到哪（D195）：那是卡片就插在它前面；是分類那行、或放在最後面，就是接在上一段的最後面（上一段收著也是）。
     回 { cat, raw, at }（at 是那一段的第幾張，搬完以後），搬回原地回 null */
  function target(x, at, els) {
    const e = els[at];
    let cat, pos;
    if (e?.classList.contains(card)) { cat = +e.dataset.cat; pos = +e.dataset.pos; }
    else { cat = e ? +e.dataset.cat - 1 : cats.length - 1; pos = secN[cat + 1]; }
    if (cat === x.cat && pos > x.pos) pos--;   // 同一段往下搬：拿掉自己以後少一張
    if (cat === x.cat && pos === x.pos) return null;
    return { cat, raw: cat >= 0 ? cats[cat].raw : '', at: pos };
  }
  return {
    rows, rowOf, nameOf, toOf,
    unfold: c => foldSet(c.name, false),
    async form(c) {
      if (c && fold.has(c.name)) {   // 收著的先打開，表單才看得到
        if (listBusyStop(list)) return;
        foldSet(c.name, false);
        await draw();
      }
      order().add(rowOf(c ? c.index + 1 : 0), toOf(c));   // 開在下一個分類那行前面
    },
    addNew() {
      if (listBusyStop(list)) return;   // 別張在編輯（D174）
      const box = el('div');
      ul.querySelector(':scope > .empty')?.remove();
      ul.append(box);
      editName(box, null);
      ul.scrollTop = ul.scrollHeight;
    },
    at(y) {
      const above = cats.filter(c => rowOf(c.index)?.getBoundingClientRect().top <= y);
      return above.length ? above[above.length - 1] : null;
    },
    reorder: {
      save: async (x, to) => {
        await save(x, to);
        if (to.cat >= 0) foldSet(cats[to.cat].name, false);   // 搬進收著的分類就打開，搬過去的那張看得到、鍵盤接著按得到
      },
      head: 'snip-cat', target,
      focus: to => ul.querySelector(`:scope > .${card}[data-cat="${to.cat}"][data-pos="${to.at}"] .${handle}`)?.focus(),
      heads: { save: catMove, focus: to => nameOf(to)?.focus() },   // 分類調順序（D200）：收著的照名稱記，搬了照樣收著
    },
  };
}
