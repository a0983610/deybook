/* ============================================================
   截圖蓋的那層（見 開發筆記 D129）：一個螢幕一層。底下是按下去那一刻的畫面（停住）。
   拉框選範圍 → 框旁邊出現工具列：框、箭頭、直線（D130）、文字（D207）、復原、取消、完成。框好之後在框裡拉是畫，框外拉是重新框。
   用哪個工具記在這台電腦（localStorage，跟主視窗同一個來源；D130），下次打開照上次的。
   文字（D207）：在框裡點一下打字（紅字白邊、大／中／小），打好的字點一下改、拖著搬（不管現在是哪個工具）。
   完成（Enter）：框裡那塊連畫上去的組成 png 交給主程序（存成下一號、複製）。Esc 任何時候都是不截了（打字中只放棄那段字）。
   編輯已存的圖（D216）也是這層：整張圖當成「框好的那塊」放在正中間，一開始就能畫，不能重新框；完成是蓋掉原本的。
   座標都用 CSS px（這層不跟主視窗的縮放，e2e E90 量過）；組圖時照畫面實際像素和 CSS px 的比例換算，高 DPI 的螢幕截出來也是實際像素
   ============================================================ */
'use strict';
const api = window.shot;
const $ = id => document.getElementById(id);
const COLOR = '#e53935';   // 框、箭頭、字的顏色（紅）
const LINE = 3;            // 線寬（CSS px）
const MIN = 3;             // 比這個小的框、線當作只是點一下
const SIZES = { s: 16, m: 24, l: 36 };   // 字的大小（CSS px）：小、中、大（D207）
const SIZE_BTN = { s: 'tSizeS', m: 'tSizeM', l: 'tSizeL' };
const FONT = '"Microsoft JhengHei UI", "Microsoft JhengHei", sans-serif';   // 跟 capture.css 的 body 一樣
const PAD = 48;            // 編輯已存的圖時四邊至少留多少（CSS px）：放得下工具列、大小（D216）

const bg = $('bg');
const ed = $('textIn');    // 打字的框（字透明，看到的字是 #ink 畫的，D207）
let frame = null;          // { width, height, saved }：這個螢幕的實際像素；saved 是在編輯已存的圖（D216），寬高是那張圖的
let state = 'idle';        // idle 還沒框｜selecting 拉框中｜edit 框好了｜drawing 畫框、箭頭中｜placing 「文字」按下去了｜moving 在字上按下去了｜typing 打字中｜saving 送出去了
let sel = null;            // 框的範圍 { x, y, w, h }（CSS px）
let anchor = null;         // 拉框的起點
let shapes = [];           // 畫上去的 [{ type: 'rect'|'arrow'|'line', x1, y1, x2, y2 }｜{ type: 'text', x, y（左上角）, size, text }]，相對於框的左上角
let past = [];             // 復原用：每次改動之前的 shapes（JSON）——字可以改、搬（D207），不能只靠拿掉最後一個
let typing = null;         // 打字中 { s：shapes 裡那段字, text, size：打開時的（Esc 換回去；沒改不算一步） }
let press = null;          // 在字上按下去 { s, dx, dy, x0, y0, moved }：拖了是搬、沒拖是改字
let placeAt = null;        // 「文字」在空的地方按下去的位置：放開才開打字的框（按下去就 focus 會被 mousedown 搶回 body）
const TOOLS = { rect: 'tRect', arrow: 'tArrow', line: 'tLine', text: 'tText' };   // 工具 → 按鈕
let tool = 'rect';
let textSize = 'm';        // 新的字用哪個大小（記在這台電腦，D207）

/* 主程序給的是 BGRA（toBitmap），轉成 RGBA 畫上去；一律不透明 */
async function init() {
  const f = await api.frame();
  if (!f) return api.cancel();
  if (f.png) return openSaved(f.png);
  const { width, height } = f;
  const src = f.data, px = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < px.length; i += 4) {
    px[i] = src[i + 2];
    px[i + 1] = src[i + 1];
    px[i + 2] = src[i];
    px[i + 3] = 255;
  }
  bg.width = width;
  bg.height = height;
  bg.getContext('2d').putImageData(new ImageData(px, width, height), 0, 0);
  frame = { width, height };
  api.ready();
}
/* 編輯已存的圖（D216）：圖放在正中間、整張就是框好的那塊。照實際大小，螢幕放不下才縮小（不放大）；存的時候照圖原本的像素組，不會變小 */
async function openSaved(png) {
  const img = await createImageBitmap(new Blob([png]));
  const { width, height } = img;
  bg.width = width;
  bg.height = height;
  bg.getContext('2d').drawImage(img, 0, 0);
  const k = Math.min(1 / (devicePixelRatio || 1), (innerWidth - PAD * 2) / width, (innerHeight - PAD * 2) / height);
  const w = width * k, h = height * k;
  sel = { x: Math.round((innerWidth - w) / 2), y: Math.round((innerHeight - h) / 2), w, h };
  Object.assign(bg.style, { left: sel.x + 'px', top: sel.y + 'px', width: w + 'px', height: h + 'px' });
  $('tCancel').title = L('不改了（Esc）');
  $('tDone').title = L('蓋掉原本的（原本的丟到資源回收筒）、複製到剪貼簿（Enter）');
  frame = { width, height, saved: true };
  state = 'edit';
  render();
  api.ready();
}

const ratio = () => (frame.saved ? { x: frame.width / sel.w, y: frame.height / sel.h } : { x: frame.width / innerWidth, y: frame.height / innerHeight });
const pt = e => ({ x: Math.max(0, Math.min(innerWidth, e.clientX)), y: Math.max(0, Math.min(innerHeight, e.clientY)) });
const inSel = p => sel && p.x >= sel.x && p.x <= sel.x + sel.w && p.y >= sel.y && p.y <= sel.y + sel.h;
const mark = () => past.push(JSON.stringify(shapes));

const font = px => `bold ${px}px ${FONT}`;
const mg = document.createElement('canvas').getContext('2d');   // 量字用
/* 一段字佔多大（CSS px）：寬取最寬那行，行高 1.3 倍；base 是第一行的基線離頂端多遠——
   照 CSS 行高的排法（字的上下各留一半），打字的框（游標）跟畫出來的字才疊得齊 */
function textBox(s) {
  const px = SIZES[s.size], lh = Math.round(px * 1.3);
  mg.font = font(px);
  const m = mg.measureText('A'), lines = s.text.split('\n');
  return { px, lh, lines, base: (lh - m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2 + m.fontBoundingBoxAscent,
    w: Math.max(...lines.map(l => mg.measureText(l).width)), h: lines.length * lh };
}
/* 字（D207）：紅字白邊——每行先描一圈白、再填紅，深色、淺色、紅色的底都看得清楚 */
function drawText(g, s) {
  const b = textBox(s);
  g.save();
  g.font = font(b.px);
  g.lineJoin = 'round';
  g.lineWidth = Math.max(3, Math.round(b.px / 5));
  g.strokeStyle = '#fff';
  g.fillStyle = COLOR;
  for (const how of ['strokeText', 'fillText']) b.lines.forEach((l, i) => g[how](l, s.x, s.y + b.base + i * b.lh));
  g.restore();
}
/* 框裡這一點（相對於框）上面的字，後放的優先；邊上多算 4px 好點 */
function textAt(q) {
  for (let i = shapes.length - 1; i >= 0; i--) {
    const s = shapes[i];
    if (s.type !== 'text') continue;
    const b = textBox(s);
    if (q.x >= s.x - 4 && q.x <= s.x + b.w + 4 && q.y >= s.y - 4 && q.y <= s.y + b.h + 4) return s;
  }
  return null;
}

function drawShapes(g, list) {
  g.strokeStyle = COLOR;
  g.fillStyle = COLOR;
  g.lineWidth = LINE;
  g.lineCap = 'round';
  for (const s of list) {
    if (s.type === 'text') { drawText(g, s); continue; }
    if (s.type === 'rect') {
      g.strokeRect(Math.min(s.x1, s.x2), Math.min(s.y1, s.y2), Math.abs(s.x2 - s.x1), Math.abs(s.y2 - s.y1));
      continue;
    }
    if (s.type === 'line') {   // 直線（D130）：兩端圓頭，沒有箭頭
      g.beginPath();
      g.moveTo(s.x1, s.y1);
      g.lineTo(s.x2, s.y2);
      g.stroke();
      continue;
    }
    // 箭頭：線畫到箭頭底部（不從尖端凸出去），尖端一個實心三角形
    const a = Math.atan2(s.y2 - s.y1, s.x2 - s.x1);
    const head = Math.min(16, Math.hypot(s.x2 - s.x1, s.y2 - s.y1) * 0.6);
    g.beginPath();
    g.moveTo(s.x1, s.y1);
    g.lineTo(s.x2 - Math.cos(a) * head * 0.8, s.y2 - Math.sin(a) * head * 0.8);
    g.stroke();
    g.beginPath();
    g.moveTo(s.x2, s.y2);
    g.lineTo(s.x2 - head * Math.cos(a - Math.PI / 7), s.y2 - head * Math.sin(a - Math.PI / 7));
    g.lineTo(s.x2 - head * Math.cos(a + Math.PI / 7), s.y2 - head * Math.sin(a + Math.PI / 7));
    g.closePath();
    g.fill();
  }
}

/* 工具列：框的下面靠右；下面放不下放上面；上下都放不下放在框裡面右下角 */
function placeTools() {
  const t = $('tools'), w = t.offsetWidth, h = t.offsetHeight;
  let top = sel.y + sel.h + 6;
  if (top + h > innerHeight) top = sel.y - h - 6;
  if (top < 0) top = sel.y + sel.h - h - 6;
  t.style.left = Math.max(0, Math.min(innerWidth - w, sel.x + sel.w - w)) + 'px';
  t.style.top = Math.max(0, top) + 'px';
}

function render() {
  const editing = ['edit', 'drawing', 'placing', 'moving', 'typing'].includes(state);
  $('dim').hidden = !!sel;
  $('hint').hidden = state !== 'idle';
  $('sel').hidden = $('size').hidden = !sel;
  $('tools').hidden = !(sel && editing);
  // 大／中／小：選了「文字」或打字中才出現；亮的是打字中那段字的、不然是新的字用的（D207）
  $('tSizes').hidden = !(tool === 'text' || typing);
  for (const [k, id] of Object.entries(SIZE_BTN)) $(id).classList.toggle('on', k === (typing ? typing.s.size : textSize));
  ed.hidden = !typing;
  if (!sel) return;
  Object.assign($('sel').style, { left: sel.x + 'px', top: sel.y + 'px', width: sel.w + 'px', height: sel.h + 'px' });
  const r = ratio();
  $('size').textContent = `${Math.round(sel.w * r.x)} × ${Math.round(sel.h * r.y)}`;   // 存出去的實際像素
  $('size').style.left = sel.x + 'px';
  $('size').style.top = (sel.y >= 24 ? sel.y - 22 : sel.y + 2) + 'px';
  const ink = $('ink'), d = devicePixelRatio || 1;
  ink.width = Math.max(1, Math.round(sel.w * d));
  ink.height = Math.max(1, Math.round(sel.h * d));
  const g = ink.getContext('2d');
  g.scale(d, d);
  drawShapes(g, shapes);
  if (typing) {   // 打字的框疊在那段字上，寬留一個字給游標（不換行、不捲動）
    const s = typing.s, b = textBox(s);
    Object.assign(ed.style, { left: s.x + 'px', top: s.y + 'px', width: Math.ceil(b.w + b.px) + 'px', height: b.h + 'px', font: font(b.px), lineHeight: b.lh + 'px' });
    ed.scrollLeft = ed.scrollTop = 0;
  }
  if (editing) placeTools();
}

/* 打開打字的框（D207）：s 是要改的那段字；沒給就在 at（相對於框）放一段新的，第一行的中間對著點的地方 */
function openText(s, at) {
  mark();
  if (!s) {
    const lh = textBox({ size: textSize, text: '' }).lh;
    s = { type: 'text', x: at.x, y: Math.max(0, Math.min(sel.h - lh, at.y - lh / 2)), size: textSize, text: '' };
    shapes.push(s);
  }
  typing = { s, text: s.text, size: s.size };
  state = 'typing';
  ed.value = s.text;   // 游標在最後面
  render();
  ed.focus();
}
/* 這段字放好：空的拿掉（原本有字的就是刪掉）；沒改到什麼不算一步 */
function commitText() {
  const { s, text, size } = typing;
  typing = null;
  state = 'edit';
  const empty = !s.text.trim();
  if (empty) shapes.splice(shapes.indexOf(s), 1);
  if (empty ? !text.trim() : s.text === text && s.size === size) past.pop();
  ed.blur();
  render();
}
/* 放棄這次打的（新的拿掉、改的換回原本的）；截圖不取消 */
function cancelText() {
  typing = null;
  state = 'edit';
  shapes = JSON.parse(past.pop());
  ed.blur();
  render();
}
ed.addEventListener('input', () => {
  typing.s.text = ed.value;
  render();
});

/* 游標：字上面是搬、選了「文字」在框裡是打字（D207） */
function cursorAt(p) {
  if (state === 'moving') return press.moved ? 'move' : '';
  if (state !== 'edit') return '';
  if (!inSel(p)) return frame.saved ? 'default' : '';   // 編輯已存的圖：圖外面不能框（D216）
  if (textAt({ x: p.x - sel.x, y: p.y - sel.y })) return 'move';
  return tool === 'text' ? 'text' : '';
}

addEventListener('pointerdown', e => {
  if (e.button !== 0 || !frame || state === 'saving' || e.target.closest('#tools') || e.target === ed) return;
  if (state === 'typing') { commitText(); return; }   // 打字中點別的地方：這段字放好，這一下不做別的（D207）
  const p = pt(e);
  document.body.setPointerCapture(e.pointerId);   // 拉到視窗外面也收得到
  if (state === 'edit' && inSel(p)) {
    const q = { x: p.x - sel.x, y: p.y - sel.y }, t = textAt(q);
    if (t) {   // 在字上：拖了是搬、沒拖是改字，不管現在是哪個工具（D207）
      press = { s: t, dx: q.x - t.x, dy: q.y - t.y, x0: q.x, y0: q.y, moved: false };
      state = 'moving';
    } else if (tool === 'text') {
      placeAt = q;
      state = 'placing';
    } else {
      mark();
      shapes.push({ type: tool, x1: q.x, y1: q.y, x2: q.x, y2: q.y });
      state = 'drawing';
    }
  } else if (frame.saved) {
    return;   // 編輯已存的圖：在圖外面按不重新框（D216）
  } else {
    api.claim();
    anchor = p;
    sel = null;
    shapes = [];
    past = [];
    state = 'selecting';
  }
  render();
});
addEventListener('pointermove', e => {
  const p = pt(e);
  if (state === 'selecting') {
    sel = { x: Math.min(anchor.x, p.x), y: Math.min(anchor.y, p.y), w: Math.abs(p.x - anchor.x), h: Math.abs(p.y - anchor.y) };
    render();
  } else if (state === 'drawing') {
    const s = shapes[shapes.length - 1];
    s.x2 = Math.max(0, Math.min(sel.w, p.x - sel.x));
    s.y2 = Math.max(0, Math.min(sel.h, p.y - sel.y));
    render();
  } else if (state === 'moving') {   // 搬字：拖超過 MIN 才算（不然只是點一下要改字），留在框裡（比框大就靠左上）
    const q = { x: p.x - sel.x, y: p.y - sel.y }, s = press.s;
    if (press.moved || Math.hypot(q.x - press.x0, q.y - press.y0) >= MIN) {
      if (!press.moved) { press.moved = true; mark(); }
      const b = textBox(s);
      s.x = Math.max(0, Math.min(sel.w - b.w, q.x - press.dx));
      s.y = Math.max(0, Math.min(sel.h - b.h, q.y - press.dy));
      render();
    }
  }
  document.body.style.cursor = cursorAt(p);
});
addEventListener('pointerup', () => {
  if (state === 'selecting') {
    if (!sel || sel.w < MIN || sel.h < MIN) { sel = null; state = 'idle'; } else state = 'edit';
  } else if (state === 'drawing') {
    const s = shapes[shapes.length - 1];
    if (Math.hypot(s.x2 - s.x1, s.y2 - s.y1) < MIN) { shapes.pop(); past.pop(); }
    state = 'edit';
  } else if (state === 'moving') {
    const { s, moved } = press;
    press = null;
    state = 'edit';
    if (!moved) return openText(s);   // 只點一下：改這段字
  } else if (state === 'placing') {
    state = 'edit';
    return openText(null, placeAt);
  } else return;
  render();
});

function undo() {
  if (state !== 'edit' || !past.length) return;
  shapes = JSON.parse(past.pop());
  render();
}
/* 完成：從停住的畫面切出框的那塊（實際像素；編輯已存的圖是整張），畫上框、箭頭、字，組成 png 送回主程序 */
async function done() {
  if (state === 'typing') commitText();   // 打字中按「完成」：這段字先放好
  if (!sel || state !== 'edit') return;
  if (frame.saved && !shapes.length) return api.cancel();   // 什麼都沒畫：檔案不動（D216）
  state = 'saving';
  const r = ratio(), o = frame.saved ? { x: 0, y: 0 } : sel;
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(sel.w * r.x));
  c.height = Math.max(1, Math.round(sel.h * r.y));
  const g = c.getContext('2d');
  g.drawImage(bg, Math.round(o.x * r.x), Math.round(o.y * r.y), c.width, c.height, 0, 0, c.width, c.height);
  g.scale(r.x, r.y);
  drawShapes(g, shapes);
  const blob = await new Promise(res => c.toBlob(res, 'image/png'));
  api.done(new Uint8Array(await blob.arrayBuffer()));
}

/* 換工具：按鈕亮起來、記在這台電腦（D130）；記不住就算了。打字中換工具：這段字先放好 */
const setTool = t => {
  if (typing) commitText();
  tool = t;
  for (const [k, id] of Object.entries(TOOLS)) $(id).classList.toggle('on', k === t);
  try { localStorage.setItem('daybook.shotTool', t); } catch { /* 記不住就算了 */ }
  render();
};
/* 換字的大小（D207）：新的字用這個、記在這台電腦；打字中那段字也跟著換 */
const setSize = k => {
  textSize = k;
  if (typing) typing.s.size = k;
  try { localStorage.setItem('daybook.shotTextSize', k); } catch { /* 記不住就算了 */ }
  render();
};
$('tools').addEventListener('mousedown', e => e.preventDefault());   // 點工具列不把焦點搶到按鈕上：Enter 才不會又按到那顆；打字中焦點留在打字的框
for (const [k, id] of Object.entries(TOOLS)) $(id).addEventListener('click', () => setTool(k));
for (const [k, id] of Object.entries(SIZE_BTN)) $(id).addEventListener('click', () => setSize(k));
// 打開時照上次用的（沒記過、記的不認得就是框、中字）
try { const t = localStorage.getItem('daybook.shotTool'); if (TOOLS[t]) tool = t; } catch { /* 讀不到就是框 */ }
try { const k = localStorage.getItem('daybook.shotTextSize'); if (SIZES[k]) textSize = k; } catch { /* 讀不到就是中 */ }
for (const [k, id] of Object.entries(TOOLS)) $(id).classList.toggle('on', k === tool);
$('tUndo').addEventListener('click', () => (typing ? cancelText() : undo()));   // 打字中按「復原」：放棄這段字（跟 Esc 一樣）
$('tCancel').addEventListener('click', () => api.cancel());
$('tDone').addEventListener('click', done);
addEventListener('keydown', e => {
  if (typing) {   // 打字中（D207）：Enter 放好、Shift+Enter 換行、Esc 只放棄這段字；選字中的按鍵給輸入法，其他照輸入框（Ctrl+Z 是輸入框自己的復原）
    if (e.isComposing || e.keyCode === 229) return;
    if (e.key === 'Escape') { e.preventDefault(); cancelText(); }
    else if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); commitText(); }
    return;
  }
  if (e.key === 'Escape') { e.preventDefault(); api.cancel(); }
  else if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); done(); }
  else if (e.ctrlKey && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); }
});
// 別的螢幕開始拉框了：這層的框拿掉
api.onReset(() => {
  if (state === 'saving') return;
  sel = null;
  shapes = [];
  past = [];
  typing = press = null;
  state = 'idle';
  render();
});

render();
init();
