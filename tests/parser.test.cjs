/* ============================================================
   解析層＋匯入層測試（案例表見 e2e測試.md〈解析層〉〈匯入層〉）
   跑法：node tests/parser.test.cjs [--report <檔>]
     --report：R1 把真檔裡「連續好幾行標題」的分組結果寫到那個檔，人工核對 開發筆記 D009 用
   全部通過 exit 0，有失敗 exit 1，測試自己壞掉 exit 2。
   純 node，不開視窗；寫檔只寫系統暫存區，跑完刪掉。
   ============================================================ */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const { headMeta, isBareHead, leadCodeName, parseDay, lineKind, formatEntry, checkCat } = require(path.join(ROOT, 'src/shared/parser.js'));
const ent = require(path.join(ROOT, 'src/shared/entries.js'));
const snip = require(path.join(ROOT, 'src/shared/snippets.js'));
const lp = require(path.join(ROOT, 'src/shared/launch.js'));
const notes = require(path.join(ROOT, 'src/shared/notes.js'));
const { dateSegments, fillDates } = require(path.join(ROOT, 'src/renderer/datefill.js'));
const srch = require(path.join(ROOT, 'src/shared/search.js'));
const exp = require(path.join(ROOT, 'src/shared/formats/daybook-md.js'));
const fmts = require(path.join(ROOT, 'src/shared/formats/index.js'));
const { dayPath, TODO_FILE } = require(path.join(ROOT, 'src/shared/paths.js'));
const impUI = require(path.join(ROOT, 'src/shared/import.js'));
/* 卡片上看得到的東西（見 開發筆記 D046）：匯出再匯回，這些要一模一樣 */
const cardsOf = text => parseDay(text).map(e => ({
  heads: e.heads.map(h => h.text), body: e.body.map(b => b.text.replace(/^(\t| {1,4})/, '')), status: e.status, hidden: e.hidden, event: e.event,
}));
const REAL = 'C:\\Users\\cm8\\Downloads\\每日工作紀錄2026.txt';   // 使用者的舊檔，只讀；不在就跳過 R1
// 舊記事本擴充（貼進「格式」頁用的那份，見 開發筆記 D084）：專案裡不留，拿它拆 REAL；不在就跳過 R1
const REAL_EXT = 'C:\\Users\\cm8\\Downloads\\AgentData\\test\\daybook擴充_每日工作紀錄2026.txt';

let pass = 0, fail = 0;
function ok(name, cond, detail) {
  if (cond) { pass++; return; }
  fail++;
  console.log('✗ ' + name + (detail ? '\n    ' + detail : ''));
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const check = (name, got, want) => ok(name, same(got, want), '得到 ' + JSON.stringify(got) + '，應為 ' + JSON.stringify(want));
const tmps = [];
const tmpDir = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'daybook-test-')); tmps.push(d); return d; };
const children = [];   // 擴充程序（K4、M2）：測試中途壞掉也要關掉，不然 node 結束不了
const throws = fn => { try { fn(); return false; } catch { return true; } };
const rejects = async fn => { try { await fn(); return null; } catch (e) { return e.message; } };   // 丟錯回訊息，沒丟回 null

async function run() {
  /* ---------- 解析層 ---------- */
  {
    const es = parseDay('DMIN501000 撥入單 BUG\n\tQ1.自動產生的單據\n    Q2.查詢\\來源單別');
    check('P1 筆數', es.length, 1);
    check('P1 Tab 與空白縮排都算內容', es[0].body.length, 2);
  }
  {
    const es = parseDay('DMIN501020 銷貨單\nDMIN501021 銷退單\nDMIN501022 銷折單\n\t若登入者所屬群組…\n\t則隱藏…');
    check('P2 三行光頭共用一段內容：筆數', es.length, 1);
    check('P2 代號三個', es[0].codes, ['DMIN501020', 'DMIN501021', 'DMIN501022']);
    check('P2 內容兩行', es[0].body.length, 2);
  }
  {
    const es = parseDay('eEXP4050 其他費用申請 BUG\nDMIN501021 銷退單 BUG\n\t參數未勾自動通知…');
    check('P3 有類型字的各自一筆：筆數', es.length, 2);
    check('P3 內容只歸第二筆', es.map(e => e.body.length), [0, 1]);
    check('P3 第二筆代號', es[1].codes, ['DMIN501021']);
  }
  {
    const es = parseDay('VTX7221 進項發票建立作業 明細頁面，當單據已結案…灰階。\n更新3.2.SP2的PrintBridge\nFN_CancelOrderMailSend FN_CancelQuote_BMailSend\n\t通知設定調整過 測過正常');
    check('P4 三行各自一筆', es.length, 3);
    check('P4 內容只歸最後一筆', es.map(e => e.body.length), [0, 0, 1]);
  }
  {
    const es = parseDay('DMIN501011 進退單\n1.主檔新增[轉出註記]\n2.明細新增顯示[序號狀態]\n春嬌問題\n\t報表 預覽 存成PDF 會變空白頁');
    check('P5 沒縮排的「數字＋.」算內容：筆數', es.length, 2);
    check('P5 內容行數', es.map(e => e.body.length), [2, 1]);
  }
  {
    const m = headMeta('看DMIN501010 進貨單 小明BUG');
    check('P6 代號不在開頭也抓得到', m.codes, ['DMIN501010']);
    check('P6 BUG 是類型不是代號', m.types, ['BUG']);
  }
  check('P7 人名：秀英問題', headMeta('秀英問題').people, ['秀英']);
  check('P7 人名：看美玲問題', headMeta('看美玲問題').people, ['美玲']);
  check('P7 人名：美玲 問題：…', headMeta('美玲 問題：發票號碼AB12345678已於1/21作廢').people, ['美玲']);
  check('P7 「金額修改問題」不是人名', headMeta('秀英 關於進貨單 (Dmin501010)的金額修改問題').people, []);
  for (const s of ['待處理', '待回覆', '完成']) {
    const m = headMeta('美玲問題：發票作廢又產生一次 [' + s + ']');
    check('P8 行尾狀態 ' + s, m.status, s);
    ok('P8 標題不含狀態 ' + s, !m.title.includes('[' + s + ']'), m.title);
  }
  {
    const m = headMeta('DMIN501021 銷退單 先[AA20001]收件日期後[BB20002]單據日期');
    check('P9 標題中間的方括號不是狀態', m.status, null);
    check('P9 方括號裡的欄位不是代號', m.codes, ['DMIN501021']);
    check('P9 行尾不是那三個詞', headMeta('秀英問題 配方點選 [替代料]').status, null);
    check('P9 狀態詞不在行尾', headMeta('美玲問題 [待回覆] 後面還有字').status, null);
    check('P9 內容行的方括號', parseDay('VTX7223 銷項發票開立作業(CORE)\n\t[ABCD020]公司代號 [完成]')[0].status, null);
  }
  {
    const m = headMeta('看小華問題 甲公司Wa1220251230005');
    check('P10 工單號', m.tickets, ['Wa1220251230005']);
    check('P10 工單號不算代號', m.codes, []);
    check('P10 帶 -N 的工單號', headMeta('DMIN501055 借出單 疑似Wa1320251113002-01相關改壞的').tickets, ['Wa1320251113002-01']);
  }
  check('P11 -> 開頭的內容', parseDay('DMIN501020 銷貨單 BUG\n\t修改收件地址\n\t->修正')[0].results, ['->修正']);
  check('P12 主題', headMeta('VTX7223 銷項發票開立作業(CORE) #多幣別報價').topics, ['多幣別報價']);

  /* P13：代號規則照舊檔量到的例子（見 開發筆記 D017） */
  const codeCases = [
    ['PORTAL PORTAL登錄、主框架、Menu(17.40)', ['PORTAL']],
    ['Picker CORE開窗元件', ['Picker']],
    ['AppLogin TAXAPP_登入', ['AppLogin']],
    ['FN_CancelOrderMailSend FN_CancelQuote_BMailSend', ['FN_CancelOrderMailSend', 'FN_CancelQuote_BMailSend']],
    ['VTX7223 銷項發票開立作業(CORE) VTX7220 銷項發票開立作業', ['VTX7223', 'VTX7220']],
    ['修正dmin5010系列手動結案api錯誤', ['dmin5010']],
    ['查新人DMIN9210問題', ['DMIN9210']],
    ['mail問題', []],
    ['update PrintBridge', []],
    ['美玲 問題：發票號碼AB12345678已於1/21作廢', []],
    ['-查 0000002乙公司成本不正確的原因 ->先問單位Pa11202501020001測試測不出來', []],
    ['0000003丙公司_CORE銷貨單  點進去要10秒才出現畫面', []],
    ['Q1新人教育訓練測驗', []],
  ];
  for (const [h, want] of codeCases) check('P13 代號：' + h, headMeta(h).codes, want);

  /* P14：光頭的判定（見 開發筆記 D009） */
  const bareCases = [
    ['DMIN501020 銷貨單', true],
    ['DMBS4080 Packing List', true],
    ['VTX7223 銷項發票開立作業(CORE)', true],
    ['FN_CancelOrderMailSend FN_CancelQuote_BMailSend', true],
    ['eEXP4050 其他費用申請 BUG', false],
    ['FN_CancelOrderMailSend 郵件通知訂單取消函式 新程式撰寫', false],
    ['PORTAL PORTAL登錄、主框架、Menu(17.40)', false],
    ['API_DemoToken 記錄登入資訊 檢核TOKENID為必填參數', false],
    ['看DMIN501010 進貨單', false],
    ['更新3.2.SP2的PrintBridge', false],
    ['PORTAL美玲問題 作業逾時', false],
  ];
  for (const [h, want] of bareCases) check('P14 光頭：' + h, isBareHead(headMeta(h)), want);
  {
    // 舊檔 L665～L667（4/1）：內容在查作業逾時的 log，只屬於美玲問題那一行
    const es = parseDay('PORTAL 更新demo.core 改3.0版\nPORTAL美玲問題 作業逾時\n\t看LOG是eexp4050 逾時在DemoApiService.CheckLogin出錯');
    check('P14 有人名的標題不跟上面共用內容', es.map(e => e.body.length), [0, 1]);
  }

  /* ---------- 卡片編輯（見 開發筆記 D021、D022） ---------- */
  {
    const card = { title: 'DMMM2040 備料調撥 BUG', body: '材料彙總，請將欄位拿掉\n\n->先不改', status: '待處理', event: 12 };
    check('C1 卡片 → 行', formatEntry(card), ['DMMM2040 備料調撥 BUG ^12 [待處理]', '\t材料彙總，請將欄位拿掉', '\t->先不改']);
    const e = parseDay(formatEntry(card).join('\n'))[0];
    check('C2 寫出去再讀回來一樣', [e.title, e.status, e.event, e.body.length, e.results], ['DMMM2040 備料調撥 BUG', '待處理', 12, 2, ['->先不改']]);
    const m = headMeta('DMMM2040 備料調撥 BUG ^12 [待處理]');
    check('C3 ^編號不算在標題、不算代號', [m.title, m.event, m.status, m.codes], ['DMMM2040 備料調撥 BUG', 12, '待處理', ['DMMM2040']]);
    check('C3 沒有編號', headMeta('DMMM2040 備料調撥').event, null);
    ok('C4 標題空白 → 報錯', throws(() => formatEntry({ title: '  ', body: 'x' })));
    ok('C4 標題「數字＋.」開頭 → 報錯', throws(() => formatEntry({ title: '1.主檔新增' })));
    ok('C4 不認得的狀態 → 報錯', throws(() => formatEntry({ title: 'A', status: '進行中' })));
  }
  {
    const card = { title: 'DMIN5890 批次開帳作業', body: '如果提供 Excel 轉入' };
    check('C5 加在最後面、收掉結尾空行', ent.addEntry('A\n\tb\n\n\n', card), 'A\n\tb\nDMIN5890 批次開帳作業\n\t如果提供 Excel 轉入\n');
    check('C5 空的一天', ent.addEntry('', card), 'DMIN5890 批次開帳作業\n\t如果提供 Excel 轉入\n');
  }
  {
    const day = 'DMIN501020 銷貨單\nDMIN501021 銷退單\n\t共用的說明\n\n美玲問題：發票作廢\n\t->問總務\nDMIN501021 銷退單 先[AA20001]收件日期後[BB20002]單據日期\n';
    const list = ent.listEntries(day);
    check('C11 每一筆的原文', list.map(x => x.raw), ['DMIN501020 銷貨單\nDMIN501021 銷退單\n\t共用的說明', '美玲問題：發票作廢\n\t->問總務', 'DMIN501021 銷退單 先[AA20001]收件日期後[BB20002]單據日期']);
    check('C11 內容去掉一層縮排', list[1].body, ['->問總務']);

    const edited = ent.editEntry(day, 1, list[1].raw, { title: '美玲問題：發票作廢又產生 XML', body: '->問總務\n->總務說是排程', status: '待回覆' });
    check('C6 改一筆：只換那幾行', edited, 'DMIN501020 銷貨單\nDMIN501021 銷退單\n\t共用的說明\n\n美玲問題：發票作廢又產生 XML [待回覆]\n\t->問總務\n\t->總務說是排程\nDMIN501021 銷退單 先[AA20001]收件日期後[BB20002]單據日期\n');
    ok('C6 原文對不上 → Conflict', (() => { try { ent.editEntry(day, 1, '別的內容', { title: 'x' }); } catch (e) { return e instanceof ent.Conflict; } return false; })());
    check('C7 刪一筆', ent.deleteEntry(day, 1, list[1].raw), 'DMIN501020 銷貨單\nDMIN501021 銷退單\n\t共用的說明\n\nDMIN501021 銷退單 先[AA20001]收件日期後[BB20002]單據日期\n');

    const s1 = ent.setStatus(day, 2, list[2].raw, '待回覆');
    check('C8 加狀態：標題中間的方括號不動', s1.split('\n')[6], 'DMIN501021 銷退單 先[AA20001]收件日期後[BB20002]單據日期 [待回覆]');
    check('C8 其他行一個字都沒變', s1.split('\n').filter((_, i) => i !== 6), day.split('\n').filter((_, i) => i !== 6));
    const s2 = ent.setStatus(s1, 2, ent.listEntries(s1)[2].raw, '完成');
    check('C8 換狀態', s2.split('\n')[6], 'DMIN501021 銷退單 先[AA20001]收件日期後[BB20002]單據日期 [完成]');
    check('C8 拿掉狀態', ent.setStatus(s2, 2, ent.listEntries(s2)[2].raw, null), day);
    check('C12 好幾行標題共用內容：狀態加在最後一行標題', ent.setStatus(day, 0, list[0].raw, '待處理').split('\n').slice(0, 2), ['DMIN501020 銷貨單', 'DMIN501021 銷退單 [待處理]']);

    const v = ent.setStatus(day, 1, list[1].raw, '待回覆');
    const ev = ent.setEvent(v, 1, ent.listEntries(v)[1].raw, 5);
    check('C9 事件編號插在狀態前面', ev.split('\n')[4], '美玲問題：發票作廢 ^5 [待回覆]');
    ok('C9 已經有編號 → 報錯', throws(() => ent.setEvent(ev, 1, ent.listEntries(ev)[1].raw, 6)));

    const tk = ent.takeEntry(v, 1, ent.listEntries(v)[1].raw);
    check('C13 整筆拿出來：狀態拿掉、其他行照舊', tk.taken, ['美玲問題：發票作廢', '\t->問總務']);
    check('C13 拿掉之後剩下的', tk.rest, day.replace('美玲問題：發票作廢\n\t->問總務\n', ''));
    ok('C13 原文對不上 → Conflict', (() => { try { ent.takeEntry(v, 1, 'x'); } catch (e) { return e instanceof ent.Conflict; } return false; })());
    check('C14 幾行接在最後面', ent.appendLines('A\n\n', tk.taken), 'A\n美玲問題：發票作廢\n\t->問總務\n');

    // 隱藏（見 開發筆記 D026）：行尾 [隱藏] 跟狀態可以都有、順序不拘，寫回去一律「[隱藏] [狀態]」
    const hm = headMeta('週報 ^3 [待回覆] [隱藏]');
    check('C15 行尾兩個標記、順序不拘', [hm.title, hm.status, hm.hidden, hm.event], ['週報', '待回覆', true, 3]);
    check('C15 只有隱藏', [headMeta('週報 [隱藏]').title, headMeta('週報 [隱藏]').status, headMeta('週報 [隱藏]').hidden], ['週報', null, true]);
    check('C15 沒有隱藏', headMeta('週報').hidden, false);
    check('C15 卡片 → 行：[隱藏] 在狀態前面', formatEntry({ title: '週報', hidden: true, status: '待回覆', event: 3 }), ['週報 ^3 [隱藏] [待回覆]']);
    const h1 = ent.setHidden(v, 1, ent.listEntries(v)[1].raw, true);
    check('C16 隱藏：只加 [隱藏]、狀態照舊', h1.split('\n')[4], '美玲問題：發票作廢 [隱藏] [待回覆]');
    check('C16 其他行一個字都沒變', h1.split('\n').filter((_, i) => i !== 4), v.split('\n').filter((_, i) => i !== 4));
    const h2 = ent.setStatus(h1, 1, ent.listEntries(h1)[1].raw, null);
    check('C16 隱藏的改狀態：[隱藏] 留著', h2.split('\n')[4], '美玲問題：發票作廢 [隱藏]');
    const h3 = ent.setEvent(h1, 1, ent.listEntries(h1)[1].raw, 7);
    check('C16 隱藏的加事件編號：插在標記前面', h3.split('\n')[4], '美玲問題：發票作廢 ^7 [隱藏] [待回覆]');
    check('C16 取消隱藏', ent.setHidden(h1, 1, ent.listEntries(h1)[1].raw, false), v);
    check('C16 處理完搬走時 [隱藏] 和狀態都拿掉', ent.takeEntry(h1, 1, ent.listEntries(h1)[1].raw).taken[0], '美玲問題：發票作廢');
    // 已處理+未完標籤（見 開發筆記 D091）：一樣拿掉 [隱藏] 和狀態，換成那個分類的標記
    check('C16 給分類：[隱藏] 和狀態換成 [標記:分類]', ent.takeEntry(h1, 1, ent.listEntries(h1)[1].raw, '未完').taken[0], '美玲問題：發票作廢 [標記:未完]');
    check('C16 給分類：事件編號留著、標記接在後面', ent.takeEntry(h3, 1, ent.listEntries(h3)[1].raw, '未完').taken[0], '美玲問題：發票作廢 ^7 [標記:未完]');

    // 標記（見 開發筆記 D072）：行尾 [標記]，跟其他標記可以都有、順序不拘，寫回去一律「[隱藏] [標記] [狀態]」
    const fm = headMeta('週報 ^3 [待回覆] [標記] [隱藏]');
    check('C17 行尾三個標記、順序不拘', [fm.title, fm.status, fm.hidden, fm.flagged, fm.event], ['週報', '待回覆', true, true, 3]);
    check('C17 只有標記；沒有標記', [headMeta('週報 [標記]').title, headMeta('週報 [標記]').flagged, headMeta('週報').flagged], ['週報', true, false]);
    check('C17 標題中間的 [標記] 不算', [headMeta('先[標記]再說').flagged, headMeta('先[標記]再說').title], [false, '先[標記]再說']);
    check('C17 卡片 → 行：[標記] 在 [隱藏] 後面、狀態前面', formatEntry({ title: '週報', hidden: true, flagged: true, status: '待回覆', event: 3 }), ['週報 ^3 [隱藏] [標記] [待回覆]']);
    const f1 = ent.setFlagged(day, 1, list[1].raw, true);
    check('C17 標記：只加 [標記]', f1.split('\n')[4], '美玲問題：發票作廢 [標記]');
    check('C17 其他行一個字都沒變', f1.split('\n').filter((_, i) => i !== 4), day.split('\n').filter((_, i) => i !== 4));
    check('C17 讀得出來', ent.listEntries(f1)[1].flagged, true);
    const f2 = ent.setStatus(f1, 1, ent.listEntries(f1)[1].raw, '待回覆');
    check('C17 標記的改狀態：[標記] 留著、狀態在最後', f2.split('\n')[4], '美玲問題：發票作廢 [標記] [待回覆]');
    const f3 = ent.setHidden(f2, 1, ent.listEntries(f2)[1].raw, true);
    check('C17 標記的隱藏：[標記] 留著', f3.split('\n')[4], '美玲問題：發票作廢 [隱藏] [標記] [待回覆]');
    check('C17 隱藏的標記：[隱藏] 留著', ent.setFlagged(h1, 1, ent.listEntries(h1)[1].raw, true).split('\n')[4], '美玲問題：發票作廢 [隱藏] [標記] [待回覆]');
    check('C17 標記的加事件編號：插在標記前面', ent.setEvent(f1, 1, ent.listEntries(f1)[1].raw, 8).split('\n')[4], '美玲問題：發票作廢 ^8 [標記]');
    check('C17 編輯卡片帶著標記', ent.editEntry(f1, 1, ent.listEntries(f1)[1].raw, { title: '美玲問題：發票作廢', body: '->問總務', flagged: true }), f1);
    check('C17 取消標記', ent.setFlagged(f1, 1, ent.listEntries(f1)[1].raw, false), day);
    ok('C17 原文對不上 → Conflict', (() => { try { ent.setFlagged(day, 1, 'x', true); } catch (e) { return e instanceof ent.Conflict; } return false; })());

    // 標記的分類（見 開發筆記 D076）：[標記:分類]，冒號全形半形都認、寫回去半形；沒帶分類的 [標記] 是未分類
    check('C18 讀分類；沒帶是未分類（null）', [headMeta('週報 [標記:等客戶]').flagCat, headMeta('週報 [標記:等客戶]').flagged, headMeta('週報 [標記:等客戶]').title, headMeta('週報 [標記]').flagCat, headMeta('週報').flagCat],
      ['等客戶', true, '週報', null, null]);
    check('C18 全形冒號、頭尾空白也認；冒號後面空的是未分類', [headMeta('週報 [標記：要 測 ]').flagCat, headMeta('週報 [標記:]').flagged, headMeta('週報 [標記:]').flagCat], ['要 測', true, null]);
    const fc = headMeta('週報 ^3 [待回覆] [標記:要測] [隱藏]');
    check('C18 跟其他行尾標記一起、順序不拘', [fc.title, fc.status, fc.hidden, fc.flagCat, fc.event], ['週報', '待回覆', true, '要測', 3]);
    check('C18 標題中間的 [標記:x] 不算', [headMeta('先[標記:等客戶]再說').flagged, headMeta('先[標記:等客戶]再說').title], [false, '先[標記:等客戶]再說']);
    check('C18 卡片 → 行：分類寫在 [標記:…] 裡、位置不變', formatEntry({ title: '週報', hidden: true, flagged: true, flagCat: '等客戶', status: '待回覆', event: 3 }), ['週報 ^3 [隱藏] [標記:等客戶] [待回覆]']);
    check('C18 卡片 → 行：沒標記時分類不寫', formatEntry({ title: '週報', flagged: false, flagCat: '等客戶' }), ['週報']);
    const c1 = ent.setFlagged(day, 1, list[1].raw, true, '等客戶');
    check('C18 標記時選分類：只加 [標記:分類]', c1.split('\n')[4], '美玲問題：發票作廢 [標記:等客戶]');
    check('C18 其他行一個字都沒變', c1.split('\n').filter((_, i) => i !== 4), day.split('\n').filter((_, i) => i !== 4));
    check('C18 讀得出來', [ent.listEntries(c1)[1].flagged, ent.listEntries(c1)[1].flagCat], [true, '等客戶']);
    check('C18 換分類', ent.setFlagged(c1, 1, ent.listEntries(c1)[1].raw, true, ' 要測 ').split('\n')[4], '美玲問題：發票作廢 [標記:要測]');
    check('C18 換成未分類', ent.setFlagged(c1, 1, ent.listEntries(c1)[1].raw, true, null).split('\n')[4], '美玲問題：發票作廢 [標記]');
    check('C18 取消標記：分類一起拿掉', ent.setFlagged(c1, 1, ent.listEntries(c1)[1].raw, false, '等客戶'), day);
    const c2 = ent.setHidden(ent.setStatus(c1, 1, ent.listEntries(c1)[1].raw, '待回覆'), 1, ent.listEntries(ent.setStatus(c1, 1, ent.listEntries(c1)[1].raw, '待回覆'))[1].raw, true);
    check('C18 改狀態、隱藏：分類留著', c2.split('\n')[4], '美玲問題：發票作廢 [隱藏] [標記:等客戶] [待回覆]');
    check('C18 加事件編號：分類留著', ent.setEvent(c1, 1, ent.listEntries(c1)[1].raw, 8).split('\n')[4], '美玲問題：發票作廢 ^8 [標記:等客戶]');
    check('C18 編輯卡片帶著分類', ent.editEntry(c1, 1, ent.listEntries(c1)[1].raw, { title: '美玲問題：發票作廢', body: '->問總務', flagged: true, flagCat: '等客戶' }), c1);
    check('C18 文字模式打的全形冒號：改別的標記時寫回半形', ent.setStatus(day.replace('美玲問題：發票作廢\n', '美玲問題：發票作廢 [標記：等客戶]\n'), 1,
      ent.listEntries(day.replace('美玲問題：發票作廢\n', '美玲問題：發票作廢 [標記：等客戶]\n'))[1].raw, '待回覆').split('\n')[4], '美玲問題：發票作廢 [標記:等客戶] [待回覆]');
    check('C18 分類名稱：去掉頭尾空白', checkCat('  等客戶 '), '等客戶');
    ok('C18 分類名稱不行的 → 報錯：空白、方括號、換行、「未分類」「全部」',
      ['', '  ', 'a]b', '[x', 'a\nb', '未分類', '全部', null].every(n => throws(() => checkCat(n))));
    ok('C18 標記時分類名稱不行 → 報錯、不寫', throws(() => ent.setFlagged(day, 1, list[1].raw, true, 'a]b')));
    ok('C18 編輯卡片分類名稱不行 → 報錯', throws(() => formatEntry({ title: '週報', flagged: true, flagCat: '未分類' })));

    // 同一天好幾筆一起換分類、取消標記（見 開發筆記 D197）：只動選到那幾筆標題的行尾；標題中間、內文裡寫的 [標記:舊] 不動
    const t20 = 'A 先[標記:舊]再說 [標記:舊]\n\t內文寫著 [標記:舊]\nB [標記:舊]\nC ^4 [標記:舊] [待回覆]\n\t->進展\n';
    const l20 = ent.listEntries(t20);
    const pick20 = [{ index: 0, raw: l20[0].raw }, { index: 2, raw: l20[2].raw }];
    const m20 = ent.setFlagMany(t20, pick20, true, ' 新 ');
    check('C20 一起換分類：選到的第一筆、第三筆換掉，第二筆、標題中間、內文照舊', m20.split('\n'),
      ['A 先[標記:舊]再說 [標記:新]', '\t內文寫著 [標記:舊]', 'B [標記:舊]', 'C ^4 [標記:新] [待回覆]', '\t->進展', '']);
    check('C20 一起換成未分類', ent.setFlagMany(t20, pick20, true, null).split('\n')[3], 'C ^4 [標記] [待回覆]');
    check('C20 一起取消標記：分類一起拿掉、狀態留著', ent.setFlagMany(t20, pick20, false).split('\n'),
      ['A 先[標記:舊]再說', '\t內文寫著 [標記:舊]', 'B [標記:舊]', 'C ^4 [待回覆]', '\t->進展', '']);
    check('C20 沒有選的：原封不動', ent.setFlagMany(t20, [], true, '新'), t20);
    ok('C20 其中一筆原文對不上（外面改過）→ Conflict', (() => { try { ent.setFlagMany(t20, [pick20[0], { index: 2, raw: 'B' }], true, '新'); } catch (e) { return e instanceof ent.Conflict; } return false; })());
    ok('C20 分類名稱不行 → 報錯', throws(() => ent.setFlagMany(t20, pick20, true, '全部')));

    const up = ent.appendUpdate(day, 1, list[1].raw, '->總務說是排程');
    check('C10 同一天的更新接在那一筆最後面', up.split('\n').slice(4, 8), ['美玲問題：發票作廢', '\t->問總務', '\t->總務說是排程', 'DMIN501021 銷退單 先[AA20001]收件日期後[BB20002]單據日期']);
    ok('C10 更新空白 → 報錯', throws(() => ent.appendUpdate(day, 1, list[1].raw, ' -> ')));
  }

  /* C19：卡片的加、改、刪、+ 更新、處理完，不能讓旁邊只有光頭標題的那筆黏過來共用內容（見 開發筆記 D135、D009） */
  {
    const titles = t => ent.listEntries(t).map(c => [c.title, c.body]);
    const bare = 'DMIN501020 銷貨單\nDMIN501021 銷退單\n';
    const l = ent.listEntries(bare);
    const up = ent.appendUpdate(bare, 1, l[1].raw, '10/01 問過了');
    check('C19 + 更新：兩筆光頭的第二筆加內容，第一筆不黏過來（中間隔一行空行）', [titles(up), up],
      [[['DMIN501020 銷貨單', []], ['DMIN501021 銷退單', ['->10/01 問過了']]], 'DMIN501020 銷貨單\n\nDMIN501021 銷退單\n\t->10/01 問過了\n']);
    const add = ent.addEntry(ent.addEntry('', { title: 'DMIN501020 銷貨單', body: '' }), { title: 'DMIN501021 銷退單', body: '問過了' });
    check('C19 新增：光頭後面再加一筆有內容的光頭，還是兩筆', titles(add), [['DMIN501020 銷貨單', []], ['DMIN501021 銷退單', ['問過了']]]);
    const three = 'DMMM2040 備料維護\n討論規格問題\n\t開會\nDMIN501020 銷貨單\n\t改權限\n';
    const del = ent.deleteEntry(three, 1, ent.listEntries(three)[1].raw);
    check('C19 刪除：刪掉中間那筆，前後兩筆不併', titles(del), [['DMMM2040 備料維護', []], ['DMIN501020 銷貨單', ['改權限']]]);
    const ed = ent.editEntry(three, 1, ent.listEntries(three)[1].raw, { title: 'DMIN501099 測試單', body: '改了' });
    check('C19 編輯：改成光頭標題，前面的光頭不黏過來', titles(ed), [['DMMM2040 備料維護', []], ['DMIN501099 測試單', ['改了']], ['DMIN501020 銷貨單', ['改權限']]]);
    const two = 'DMMM2040 備料維護\n\t備料\nDMIN501020 銷貨單\n\t改權限\n';
    const cleared = ent.editEntry(two, 0, ent.listEntries(two)[0].raw, { title: 'DMMM2040 備料維護', body: '' });
    check('C19 編輯：清空內容，不黏到下一筆', titles(cleared), [['DMMM2040 備料維護', []], ['DMIN501020 銷貨單', ['改權限']]]);
    const todo = 'DMIN501021 銷退單 [待回覆]\n\t->10/01 查\n';
    const { rest, taken } = ent.takeEntry(todo, 0, ent.listEntries(todo)[0].raw);
    const done = ent.appendLines('DMMM2040 備料維護\n', taken);
    check('C19 處理完：搬進來的接在光頭後面，不黏', [rest, titles(done)], ['', [['DMMM2040 備料維護', []], ['DMIN501021 銷退單', ['->10/01 查']]]]);
    check('C19 不會黏的照原樣接、不多空行', ent.addEntry('討論規格問題\n\t開會\n', { title: 'DMIN501020 銷貨單', body: '' }), '討論規格問題\n\t開會\nDMIN501020 銷貨單\n');
    const orphan = '\t沒有標題的內容\n';
    ok('C19 隔了空行還是會黏（沒有標題的內容接在後面）→ 報錯、不寫',
      throws(() => ent.appendLines('討論規格問題\n\t開會\n', ent.takeEntry(orphan, 0, ent.listEntries(orphan)[0].raw).taken)));
  }

  /* ---------- 剪貼簿（見 開發筆記 D093；原本叫暫存，D096） ---------- */
  {
    const text = '週報開頭\n\t各位好，\n\t\n\t本週進度如下：\n\t\t1. 程式\n\n測試帳號 [待回覆] ^3\n\tcm8 / 1234\nDMIN501020 銷貨單\nDMIN501021 銷退單\n\t若登入者…\n';
    const l = snip.listSnips(text);
    check('SN1 標題、內文：內文中間的空行（只有 Tab）留著、更深的縮排留 Tab；行尾 [待回覆] ^3 不拆；連續兩行標題各一筆',
      l.map(s => [s.index, s.title, s.body]),
      [[0, '週報開頭', ['各位好，', '', '本週進度如下：', '\t1. 程式']], [1, '測試帳號 [待回覆] ^3', ['cm8 / 1234']], [2, 'DMIN501020 銷貨單', []], [3, 'DMIN501021 銷退單', ['若登入者…']]]);
    check('SN1 原文：那一筆的行，後面隔開的空行不算', l[0].raw, '週報開頭\n\t各位好，\n\t\n\t本週進度如下：\n\t\t1. 程式');
    check('SN1 外面改的：空白縮排、真的空行夾在內文中間、CRLF、第一個標題前面的內文、行尾空白',
      snip.listSnips('\t沒有標題的\r\nSQL  \r\n    SELECT *\r\n\r\n\r\n\t    WHERE 1=1\r\n\r\n下一筆\r\n\t嗨').map(s => [s.title, s.body]),
      [['', ['沒有標題的']], ['SQL', ['SELECT *', '', '', '    WHERE 1=1']], ['下一筆', ['嗨']]]);
    check('SN1 空的檔、只有空行', [snip.listSnips(''), snip.listSnips('\n\n')], [[], []]);

    // 內文原封不動（見 開發筆記 D127；原本頭尾的空行、結尾的空白會拿掉）
    check('SN2 一筆 → 行：標題去頭尾空白、換行變空白；內文只把 CRLF 換成 \\n，頭尾的空行、空白都留著，空行寫成只有 Tab',
      snip.formatSnip({ title: '  週報\r\n開頭 ', body: '\r\n  \n各位好，\r\n\r\n    本週\t\n\n  ' }), ['週報 開頭', '\t', '\t  ', '\t各位好，', '\t', '\t    本週\t', '\t', '\t  ']);
    ok('SN2 標題空白、內文空白（只有空白、換行）→ 報錯', [{ title: ' ', body: 'x' }, { title: 'a', body: ' \n\t\n' }, { title: 'a' }, {}].every(s => throws(() => snip.formatSnip(s))));

    check('SN3 新增到空的檔', snip.addSnip('', { title: 'A', body: 'x' }), 'A\n\tx\n');
    // 新的放最後面（見 開發筆記 D126；原本放最前面）
    check('SN3 新增放最後面，原本的一個字都不變', snip.addSnip(text, { title: '新的', body: 'y' }), text + '新的\n\ty\n');
    check('SN3 結尾好幾個空行收成一個換行；結尾沒換行的也接得上', [snip.addSnip('A\n\tx\n\n\n', { title: 'B', body: 'y' }), snip.addSnip('A\n\tx', { title: 'B', body: 'y' })],
      ['A\n\tx\nB\n\ty\n', 'A\n\tx\nB\n\ty\n']);
    check('SN3 開頭有沒標題的內文：不動它', snip.addSnip('\t孤兒\nA\n\tx\n', { title: 'B', body: 'y' }), '\t孤兒\nA\n\tx\nB\n\ty\n');
    const body3 = '  開頭兩個空白\n\t有 Tab\n\n[待回覆] ^3 -> 原樣';
    const back = snip.listSnips(snip.addSnip(text, { title: '原樣', body: body3 })).at(-1);
    check('SN3 寫進去再讀回來：內文一模一樣（開頭空白、Tab、中間空行、像標記的字）', [back.title, back.body.join('\n')], ['原樣', body3]);
    const ws3 = '\n  前面空行、前後空白  \n結尾 Tab\t\n\n';
    const back3 = snip.listSnips(snip.addSnip(snip.addSnip('', { title: '頭尾', body: ws3 }), { title: '下一筆', body: 'y' }));
    check('SN3 頭尾的空行、空白、最後的換行：寫進去再讀回來一模一樣，後面再加一筆也不會吃掉（D127）',
      back3.map(s => [s.title, s.body.join('\n')]), [['頭尾', ws3], ['下一筆', 'y']]);

    const e4 = snip.editSnip(text, 1, l[1].raw, { title: '測試帳號', body: 'cm8 / 5678\n第二行' });
    check('SN4 改一筆：只換那幾行', e4, text.replace('測試帳號 [待回覆] ^3\n\tcm8 / 1234\n', '測試帳號\n\tcm8 / 5678\n\t第二行\n'));
    check('SN4 刪一筆：只拿掉那幾行', snip.deleteSnip(text, 0, l[0].raw), text.replace(l[0].raw + '\n', ''));
    check('SN4 刪最後一筆：檔案變空的', snip.deleteSnip('A\n\tx\n', 0, 'A\n\tx'), '');
    ok('SN4 原文對不上、超出筆數 → 丟 Conflict 不寫', [() => snip.editSnip(text, 1, l[0].raw, { title: 'a', body: 'b' }), () => snip.deleteSnip(text, 9, l[0].raw), () => snip.deleteSnip(text, 2, l[3].raw)]
      .every(fn => { try { fn(); return false; } catch (e) { return e instanceof ent.Conflict; } }));
    ok('SN4 改的時候標題空白 → 報錯', throws(() => snip.editSnip(text, 1, l[1].raw, { title: '', body: 'x' })));

    // 調順序（見 開發筆記 D125）：只搬那一筆的行，筆跟筆中間的空行留在原地。to 是 { cat, at }（D195）：沒分類時 cat -1、at 就是搬完以後的第幾筆
    const top = at => ({ cat: -1, at });
    const m1 = snip.moveSnip(text, 0, l[0].raw, top(3));
    check('SN5 往下搬到最後：那一筆的行原封不動接在最後一筆後面，中間的空行留在原地',
      m1, '\n測試帳號 [待回覆] ^3\n\tcm8 / 1234\nDMIN501020 銷貨單\nDMIN501021 銷退單\n\t若登入者…\n週報開頭\n\t各位好，\n\t\n\t本週進度如下：\n\t\t1. 程式\n');
    check('SN5 搬完讀回來：順序變了、每一筆的標題內文一樣', snip.listSnips(m1).map(s => [s.title, s.body]), [1, 2, 3, 0].map(i => [l[i].title, l[i].body]));
    check('SN5 往上搬到最前面', snip.moveSnip(text, 3, l[3].raw, top(0)),
      'DMIN501021 銷退單\n\t若登入者…\n週報開頭\n\t各位好，\n\t\n\t本週進度如下：\n\t\t1. 程式\n\n測試帳號 [待回覆] ^3\n\tcm8 / 1234\nDMIN501020 銷貨單\n');
    check('SN5 沒有內文的往上一格：插在上一筆前面', snip.moveSnip(text, 2, l[2].raw, top(1)).split('\n').slice(5, 9), ['', 'DMIN501020 銷貨單', '測試帳號 [待回覆] ^3', '\tcm8 / 1234']);
    check('SN5 往下一格', snip.listSnips(snip.moveSnip(text, 1, l[1].raw, top(2))).map(s => s.title), [l[0].title, l[2].title, l[1].title, l[3].title]);
    const orphan = '\t孤兒\nA\n\tx\nB\n\ty\n';
    check('SN5 開頭有沒標題的內文：別筆可以搬到它後面', snip.moveSnip(orphan, 2, 'B\n\ty', top(1)), '\t孤兒\nB\n\ty\nA\n\tx\n');
    ok('SN5 開頭沒標題的那筆不能搬、別筆不能搬到它前面 → 報錯', throws(() => snip.moveSnip(orphan, 0, '\t孤兒', top(1))) && throws(() => snip.moveSnip(orphan, 2, 'B\n\ty', top(0))));
    const conflict = fn => { try { fn(); return false; } catch (e) { return e instanceof ent.Conflict; } };
    ok('SN5 原文對不上 → 丟 Conflict 不寫', conflict(() => snip.moveSnip(text, 1, l[0].raw, top(0))));
    ok('SN5 沒有那個位置（負的、超過筆數、不是整數）、沒給位置 → 報錯',
      [-1, 4, 1.5, undefined].every(at => throws(() => snip.moveSnip(text, 0, l[0].raw, top(at)))) && throws(() => snip.moveSnip(text, 0, l[0].raw)));

    /* 分類（見 開發筆記 D195）：「# 名稱」一行，底下到下一個分類的都屬於它；第一個分類前面的是沒分類的 */
    const ct = '簽名\n\t[{yyyy.MM.dd HH:mm} cm8]\n# 工作\n回信開頭\n\t您好，\n\nSQL\n\tselect 1\n# 私人\n地址\n\t台北\n';
    const cs = snip.listSnips(ct);
    check('SN6 讀：分類那行不算一筆；每筆帶第幾個分類（沒分類 -1），第幾筆跨分類照順序算；分類有名稱、那一行的原文',
      [cs.map(s => [s.index, s.title, s.cat]), snip.listSnipCats(ct)],
      [[[0, '簽名', -1], [1, '回信開頭', 0], [2, 'SQL', 0], [3, '地址', 1]], [{ index: 0, name: '工作', raw: '# 工作' }, { index: 1, name: '私人', raw: '# 私人' }]]);
    check('SN6 只有「# 名稱」算分類：#123、## 二級、只有 #、縮排的照舊是標題、內文；名稱去頭尾空白，# 後面是 Tab 也算',
      [snip.listSnips('#123 單號\n\tx\n## 二級\n\ty\n#\n\t# 內文\n').map(s => [s.title, s.body]), snip.listSnipCats('#\t 工作  \n')],
      [[['#123 單號', ['x']], ['## 二級', ['y']], ['#', ['# 內文']]], [{ index: 0, name: '工作', raw: '#\t 工作  ' }]]);
    check('SN6 分類後面直接接內文：掛在那個分類一筆沒標題的上面', snip.listSnips('A\n\tx\n# 工作\n\t孤兒\nB\n\ty').map(s => [s.title, s.cat]), [['A', -1], ['', 0], ['B', 0]]);
    ok('SN6 標題寫成分類的樣子 → 報錯（不然讀回來變分類）；#123 可以', throws(() => snip.formatSnip({ title: ' # 工作', body: 'x' })) && !throws(() => snip.formatSnip({ title: '#123', body: 'x' })));
    check('SN6 改、刪一筆照舊：第幾筆跨分類算，分類那幾行不動',
      [snip.editSnip(ct, 2, cs[2].raw, { title: 'SQL2', body: 'select 2' }), snip.deleteSnip(ct, 3, cs[3].raw)],
      [ct.replace('SQL\n\tselect 1', 'SQL2\n\tselect 2'), ct.replace('地址\n\t台北\n', '')]);
    check('SN6 新增到分類：放在那一段最後面（下一個分類前面）', snip.addSnip(ct, { title: '新的', body: 'y' }, { cat: 0, raw: '# 工作' }), ct.replace('# 私人', '新的\n\ty\n# 私人'));
    check('SN6 新增到最後一個分類：接在檔案最後面', snip.addSnip(ct, { title: '新的', body: 'y' }, { cat: 1, raw: '# 私人' }), ct + '新的\n\ty\n');
    check('SN6 沒給分類（沒分類那段）：放在第一個分類前面', snip.addSnip(ct, { title: '新的', body: 'y' }), ct.replace('# 工作', '新的\n\ty\n# 工作'));
    check('SN6 新增到空的分類：分類那行後面；沒分類那段是空的：放在最前面',
      [snip.addSnip('# 工作\n# 私人\n', { title: 'A', body: 'x' }, { cat: 0, raw: '# 工作' }), snip.addSnip('# 工作\n', { title: 'A', body: 'x' }, { cat: -1 })],
      ['# 工作\nA\n\tx\n# 私人\n', 'A\n\tx\n# 工作\n']);
    ok('SN6 新增時分類那行對不上、沒有那個分類 → 丟 Conflict 不寫',
      conflict(() => snip.addSnip(ct, { title: 'a', body: 'b' }, { cat: 0, raw: '# 改過' })) && conflict(() => snip.addSnip(ct, { title: 'a', body: 'b' }, { cat: 2, raw: '# 工作' })));
    check('SN6 搬到別的分類的中間：插在那一張前面', snip.moveSnip(ct, 0, cs[0].raw, { cat: 0, raw: '# 工作', at: 1 }),
      '# 工作\n回信開頭\n\t您好，\n\n簽名\n\t[{yyyy.MM.dd HH:mm} cm8]\nSQL\n\tselect 1\n# 私人\n地址\n\t台北\n');
    check('SN6 搬到別的分類的最後面：接在那一段最後一張後面（下一個分類前面）', snip.moveSnip(ct, 3, cs[3].raw, { cat: 0, raw: '# 工作', at: 2 }),
      '簽名\n\t[{yyyy.MM.dd HH:mm} cm8]\n# 工作\n回信開頭\n\t您好，\n\nSQL\n\tselect 1\n地址\n\t台北\n# 私人\n');
    check('SN6 搬到空的沒分類那段（最前面）、搬進空的分類（分類那行後面）、搬到分類最前面沒標題那筆的後面',
      [snip.moveSnip('# 工作\nA\n\tx\n', 0, 'A\n\tx', top(0)), snip.moveSnip('A\n\tx\n# 工作\n', 0, 'A\n\tx', { cat: 0, raw: '# 工作', at: 0 }),
        snip.moveSnip('A\n\tx\n# 工作\n\t孤兒\n', 0, 'A\n\tx', { cat: 0, raw: '# 工作', at: 1 })],
      ['A\n\tx\n# 工作\n', '# 工作\nA\n\tx\n', '# 工作\n\t孤兒\nA\n\tx\n']);
    ok('SN6 搬的時候分類那行對不上 → 丟 Conflict；那一段沒有那個位置、搬到分類最前面沒標題那筆的前面 → 報錯',
      conflict(() => snip.moveSnip(ct, 0, cs[0].raw, { cat: 0, raw: '# 改過', at: 0 }))
      && throws(() => snip.moveSnip(ct, 0, cs[0].raw, { cat: 1, raw: '# 私人', at: 2 }))
      && throws(() => snip.moveSnip('A\n\tx\n# 工作\n\t孤兒\n', 0, 'A\n\tx', { cat: 0, raw: '# 工作', at: 0 })));

    check('SN7 新增分類：「# 名稱」接在檔案最後面（結尾的空行收掉、名稱去頭尾空白）；空的檔', [snip.addSnipCat('A\n\tx\n\n', ' 工作 '), snip.addSnipCat('', '工作')], ['A\n\tx\n# 工作\n', '# 工作\n']);
    ok('SN7 分類名稱空白、跟別的分類同名（新增、改名）→ 報錯', throws(() => snip.addSnipCat(ct, '  ')) && throws(() => snip.addSnipCat(ct, '工作')) && throws(() => snip.renameSnipCat(ct, 0, '# 工作', '私人')));
    check('SN7 改名：只換那一行；跟自己原本的名字一樣不算撞名', [snip.renameSnipCat(ct, 1, '# 私人', '家裡'), snip.renameSnipCat(ct, 0, '# 工作', '工作')], [ct.replace('# 私人', '# 家裡'), ct]);
    check('SN7 刪分類：卡片（中間的空行跟著）搬到沒分類那段最後面、分類那行拿掉', snip.deleteSnipCat(ct, 0, '# 工作'),
      '簽名\n\t[{yyyy.MM.dd HH:mm} cm8]\n回信開頭\n\t您好，\n\nSQL\n\tselect 1\n# 私人\n地址\n\t台北\n');
    check('SN7 刪最後一個分類：卡片接在沒分類那段後面（別的分類前面）', snip.deleteSnipCat(ct, 1, '# 私人'),
      '簽名\n\t[{yyyy.MM.dd HH:mm} cm8]\n地址\n\t台北\n# 工作\n回信開頭\n\t您好，\n\nSQL\n\tselect 1\n');
    check('SN7 刪空的分類；沒分類那段是空的、分類那行後面有空行', [snip.deleteSnipCat('A\n\tx\n# 工作\n', 0, '# 工作'), snip.deleteSnipCat('# 工作\n\nA\n\tx\n', 0, '# 工作')], ['A\n\tx\n', 'A\n\tx\n']);
    ok('SN7 分類那行對不上、沒有那個分類 → 丟 Conflict；分類最前面是沒標題那筆 → 報錯（刪了它的內文會接到別筆底下）',
      conflict(() => snip.renameSnipCat(ct, 0, '# 私人', 'x')) && conflict(() => snip.deleteSnipCat(ct, 2, '# 工作')) && conflict(() => snip.deleteSnipCat(ct, -1))
      && throws(() => snip.deleteSnipCat('# 工作\n\t孤兒\n', 0, '# 工作')));

    // 分類調順序（見 開發筆記 D200）：整段（分類那行到最後一張）搬成第 to 個，段跟段中間的空行留在原地
    const swapped = '簽名\n\t[{yyyy.MM.dd HH:mm} cm8]\n# 私人\n地址\n\t台北\n# 工作\n回信開頭\n\t您好，\n\nSQL\n\tselect 1\n';
    check('SN8 分類調順序：最後一個搬到最前面（插在第一個分類那行前面）、第一個搬到最後面（接在最後一段後面）一樣；沒分類那段不動',
      [snip.moveSnipCat(ct, 1, '# 私人', 0), snip.moveSnipCat(ct, 0, '# 工作', 1)], [swapped, swapped]);
    check('SN8 讀回來：每張卡片照舊在原本的分類、分類的先後換了',
      [snip.listSnips(swapped).map(s => [s.title, s.cat]), snip.listSnipCats(swapped).map(c => c.name)],
      [[['簽名', -1], ['地址', 0], ['回信開頭', 1], ['SQL', 1]], ['私人', '工作']]);
    const c3 = '# A\na\n\tx\n# B\n# C\nc\n\tz\n';
    check('SN8 三個分類：搬到中間、最後一個搬到最前面、空的分類搬到最後面',
      [snip.moveSnipCat(c3, 0, '# A', 1), snip.moveSnipCat(c3, 2, '# C', 0), snip.moveSnipCat(c3, 1, '# B', 2)],
      ['# B\n# A\na\n\tx\n# C\nc\n\tz\n', '# C\nc\n\tz\n# A\na\n\tx\n# B\n', '# A\na\n\tx\n# C\nc\n\tz\n# B\n']);
    check('SN8 分類最前面是沒標題那筆：跟著它的分類那行走（讀回來還在那個分類）',
      snip.listSnips(snip.moveSnipCat('# 工作\n\t孤兒\nA\n\tx\n# 私人\nB\n\ty\n', 0, '# 工作', 1)).map(s => [s.title, s.body, s.cat]),
      [['B', ['y'], 0], ['', ['孤兒'], 1], ['A', ['x'], 1]]);
    check('SN8 段跟段中間的空行留在原地', snip.moveSnipCat('A\n\tx\n\n# 工作\nB\n\ty\n\n# 私人\nC\n\tz\n', 1, '# 私人', 0),
      'A\n\tx\n\n# 私人\nC\n\tz\n# 工作\nB\n\ty\n\n');
    ok('SN8 分類那行對不上、沒有那個分類 → 丟 Conflict；位置負的、超過、不是整數、沒給 → 報錯',
      conflict(() => snip.moveSnipCat(ct, 0, '# 私人', 1)) && conflict(() => snip.moveSnipCat(ct, 2, '# 工作', 0))
      && [-1, 2, 0.5, undefined].every(to => throws(() => snip.moveSnipCat(ct, 0, '# 工作', to))));
  }

  /* ---------- 常用的清單和分類（見 開發筆記 D134、D226）：設定檔的 launch、launchCats ↔ { items, cats } ---------- */
  {
    const old = [{ name: 'a', target: 'A' }, { name: 'b', target: 'B' }];
    check('LP1 沒有分類的舊設定：讀成沒分類、寫回去一模一樣', [lp.fromSet(old, undefined), lp.toSet(lp.fromSet(old, undefined)), lp.fromSet(undefined, undefined)],
      [{ items: [{ name: 'a', target: 'A', cat: -1 }, { name: 'b', target: 'B', cat: -1 }], cats: [] }, { launch: old, launchCats: [] }, { items: [], cats: [] }]);
    // 沒照分類排的（舊版 daybook 搬過的）、分類清單裡沒有的名稱（手改的）、重複和空的分類名稱
    const mixed = lp.fromSet([{ name: 'c', target: 'C', cat: '私人' }, ...old, { name: 'd', target: 'D', cat: '工作' }, { name: 'x', target: 'X', cat: '沒有的' }, { name: 'e', target: 'E', cat: '私人' }], ['工作', '私人', '工作', ' ', 3]);
    const show = st => [st.items.map(x => (x.cat < 0 ? '' : st.cats[x.cat] + '/') + x.name).join(' '), st.cats.join(' ')];
    check('LP1 讀：照分類一段一段排好（同一段照原本的先後）；分類清單裡沒有的名稱當沒分類；重複、空白、不是字的分類不算', show(mixed), ['a b x 工作/d 私人/c 私人/e', '工作 私人']);
    check('LP1 寫：有分類的多一個 cat（名稱），沒分類的沒有這一格；再讀回來一樣',
      [lp.toSet(mixed).launch.slice(2, 4), same(lp.fromSet(lp.toSet(mixed).launch, lp.toSet(mixed).launchCats), mixed)], [[{ name: 'x', target: 'X' }, { name: 'd', target: 'D', cat: '工作' }], true]);

    const W = { cat: 0, raw: '工作' }, P = { cat: 1, raw: '私人' }, N = { name: 'n', target: 'N' }, bad = fn => { try { fn(); return ''; } catch (e) { return e.message; } };
    const before = JSON.stringify(mixed), CHG = '常用的清單變了，請再按一次';
    check('LP2 加：放那一段的最後面（沒給是沒分類那段）', [lp.add(mixed, N), lp.add(mixed, N, W), lp.add(mixed, N, P)].map(st => show(st)[0]),
      ['a b x n 工作/d 私人/c 私人/e', 'a b x 工作/d 工作/n 私人/c 私人/e', 'a b x 工作/d 私人/c 私人/e 私人/n']);
    check('LP2 改（留在原本的分類）、拿掉', [show(lp.edit(mixed, 4, 'C', { name: 'c2', target: 'C2' }))[0], lp.edit(mixed, 4, 'C', { name: 'c2', target: 'C2' }).items[4], show(lp.remove(mixed, 3, 'D'))[0]],
      ['a b x 工作/d 私人/c2 私人/e', { name: 'c2', target: 'C2', cat: 1 }, 'a b x 私人/c 私人/e']);
    check('LP2 搬：同一段、換到別的分類的中間和最後面、換回沒分類', [lp.move(mixed, 0, 'A', { cat: -1, at: 2 }), lp.move(mixed, 0, 'A', { ...P, at: 1 }), lp.move(mixed, 0, 'A', { ...W, at: 1 }), lp.move(mixed, 5, 'E', { cat: -1, at: 0 })].map(st => show(st)[0]),
      ['b x a 工作/d 私人/c 私人/e', 'b x 工作/d 私人/c 私人/a 私人/e', 'b x 工作/d 工作/a 私人/c 私人/e', 'e a b x 工作/d 私人/c']);
    check('LP2 第幾筆、target、分類對不上，沒有那個位置 → 報錯', [() => lp.at(mixed, 0, 'B'), () => lp.at(mixed, 9, 'A'), () => lp.at(mixed, 1.5, 'B'), () => lp.edit(mixed, 0, 'B', N), () => lp.remove(mixed, 0, 'B'),
      () => lp.add(mixed, N, { cat: 0, raw: '私人' }), () => lp.add(mixed, N, { cat: 2, raw: '工作' }), () => lp.move(mixed, 0, 'A', { ...W, at: 2 }), () => lp.move(mixed, 0, 'A', { ...W, at: -1 }), () => lp.move(mixed, 0, 'A', W), () => lp.move(mixed, 0, 'A')].map(bad), Array(11).fill(CHG));

    check('LP3 分類：加在最後面、改名（名稱去頭尾空白，底下的跟著）、改成自己原本的名字', [lp.addCat(mixed, ' 新 '), lp.renameCat(mixed, W, '上班'), lp.renameCat(mixed, W, '工作')].map(show),
      [['a b x 工作/d 私人/c 私人/e', '工作 私人 新'], ['a b x 上班/d 私人/c 私人/e', '上班 私人'], show(mixed)]);
    check('LP3 刪分類：底下的搬到沒分類那段的最後面，後面的分類往前遞補', [lp.deleteCat(mixed, W), lp.deleteCat(mixed, P), lp.deleteCat(lp.addCat(mixed, '空的'), { cat: 2, raw: '空的' })].map(show),
      [['a b x d 私人/c 私人/e', '私人'], ['a b x c e 工作/d', '工作'], show(mixed)]);
    const three = lp.addCat(mixed, '空的');
    check('LP3 分類調順序：整段一起搬，沒分類那段不動', [lp.moveCat(three, W, 2), lp.moveCat(three, { cat: 2, raw: '空的' }, 0), lp.moveCat(three, P, 0)].map(show),
      [['a b x 私人/c 私人/e 工作/d', '私人 空的 工作'], ['a b x 工作/d 私人/c 私人/e', '空的 工作 私人'], ['a b x 私人/c 私人/e 工作/d', '私人 工作 空的']]);
    check('LP3 名稱空白、跟別的分類同名 → 報錯（跟剪貼簿同一套）；分類對不上、是沒分類那段、沒有那個位置 → 報錯', [() => lp.addCat(mixed, '  '), () => lp.addCat(mixed, '工作'), () => lp.renameCat(mixed, W, '私人'),
      () => lp.renameCat(mixed, { cat: 0, raw: '私人' }, 'x'), () => lp.deleteCat(mixed, { cat: -1 }), () => lp.deleteCat(mixed), () => lp.moveCat(mixed, W, 2), () => lp.moveCat(mixed, W, -1), () => lp.moveCat(mixed, W)].map(bad),
      ['分類名稱不能空白', '已經有「工作」這個分類', '已經有「私人」這個分類', CHG, CHG, CHG, CHG, CHG, CHG]);
    ok('LP3 每一支都回新的，原本那份沒動（復原要用）', JSON.stringify(mixed) === before);
  }

  /* ---------- 記事本的名稱、讀檔（見 開發筆記 D102） ---------- */
  {
    check('NT1 檔名 → 名稱：只認 .txt（大小寫都算）', ['會議.txt', 'A.TXT', '.txt', 'x.md', 'x.txt.tmp'].map(notes.nameOf), ['會議', 'A', null, null, null]);
    check('NT2 新增的名稱：新記事 N，從 1 找沒用過的（不分大小寫）',
      [notes.newName([]), notes.newName(['新記事 1', '新記事 3']), notes.newName(['新記事 1', '新記事 2'])], ['新記事 1', '新記事 2', '新記事 3']);
    check('NT3 名稱頭尾空白去掉', notes.checkName('  週會 1029 ', []), '週會 1029');
    ok('NT3 不行的名稱 → 報錯：空白、Windows 不能用的字、. 結尾、保留名稱、太長、跟別份同名（不分大小寫）',
      ['', '   ', 'a/b', 'a\\b', 'a:b', 'a*b', 'a?b', 'a"b', 'a<b', 'a|b', 'a\tb', 'a.', '..', 'CON', 'com1', 'x'.repeat(101)].every(n => throws(() => notes.checkName(n, [])))
      && throws(() => notes.checkName('abc', ['ABC'])));
    check('NT3 改成只差大小寫（自己不算在 others 裡）、中文、空白、括號都可以', ['ABC', '週會 (10-29)', 'con2'].map(n => notes.checkName(n, ['別份'])), ['ABC', '週會 (10-29)', 'con2']);
    check('NT4 讀檔：UTF-8 有沒有 BOM、UTF-16（FF FE）、CRLF 都變成 \\n',
      [Buffer.from('a\r\nb'), Buffer.from('﻿中\r\n文\n'), Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('舊\r\n記事本', 'utf16le')])].map(b => notes.decode(b)),
      ['a\nb', '中\n文\n', '舊\n記事本']);
    // 記事本用的 strict（見 開發筆記 D139）：UTF-8、BOM、UTF-16 LE 照讀；Big5（「中文」）、UTF-16 BE 回 null，不硬讀成亂碼
    const big5 = Buffer.from([0xa4, 0xa4, 0xa4, 0xe5, 0x0d, 0x0a]);
    check('NT5 記事本讀檔（strict）：UTF-8、有 BOM、UTF-16 LE 照讀；Big5、UTF-16 BE 回 null',
      [Buffer.from('a\r\nb'), Buffer.from('﻿中\r\n文\n'), Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('舊\r\n記事本', 'utf16le')]),
        big5, Buffer.from([0xfe, 0xff, 0x4e, 0x2d])].map(b => notes.decode(b, true)),
      ['a\nb', '中\n文\n', '舊\n記事本', null, null]);
    check('NT5 文件檢視（不 strict）照舊硬讀', notes.decode(big5).includes('�'), true);
    // 資料夾（見 開發筆記 D116）：相對路徑 / 隔開
    check('NT5 相對路徑：在哪個資料夾（最上層是空的）、最後一段的名稱、接起來',
      [notes.parentOf('週會'), notes.parentOf('工作/週會'), notes.parentOf('a/b/c'), notes.baseOf('週會'), notes.baseOf('a/b/c'), notes.joinRel('', 'x'), notes.joinRel('a/b', 'x')],
      ['', '工作', 'a/b', '週會', 'c', 'x', 'a/b/x']);
    check('NT5 within：自己、底下的都算（不分大小寫）；名稱開頭一樣的、上一層的不算',
      [notes.within('a', 'a'), notes.within('A/b', 'a'), notes.within('a/b/c', 'a/B'), notes.within('ab', 'a'), notes.within('a', 'a/b')], [true, true, true, false, false]);
    check('NT6 要建的路徑：每一段都能用就照原樣', ['', '工作', '工作/2026 Q4'].map(notes.checkPath), ['', '工作', '工作/2026 Q4']);
    ok('NT6 不行的路徑 → 報錯：. 和 ..、空的一段、頭尾空白、Windows 不能用的字（指不到 記事本\\ 外面）',
      ['..', 'a/..', './a', 'a//b', '/a', ' a', 'a/b ', 'a\\b', 'C:', 'a/CON'].every(p => throws(() => notes.checkPath(p))));
    // 搜全部記事（見 開發筆記 D199）：一行一筆、行號從 1 起、位置是那一行裡的；跟找字一樣不分大小寫、照字面（. ( 不是正規表示式）
    check('NT7 搜全部記事：一行一筆（同一行好幾個都列）、不分大小寫、行號從 1 起、位置在那一行裡',
      notes.findLines('Apple pie\n\tno\napple APPLE\n', 'apple'),
      [{ line: 1, text: 'Apple pie', at: [[0, 5]] }, { line: 3, text: 'apple APPLE', at: [[0, 5], [6, 11]] }]);
    check('NT7 照字面：. ( 不當正規表示式；空的字、找不到回 []',
      [notes.findLines('a.b\naxb\nf(x)', '.'), notes.findLines('f(x)', '(x'), notes.findLines('abc', ''), notes.findLines('abc', 'z')],
      [[{ line: 1, text: 'a.b', at: [[1, 2]] }], [{ line: 1, text: 'f(x)', at: [[1, 3]] }], [], []]);
  }

  /* ---------- 截圖的編號、日期、路徑（見 開發筆記 D129） ---------- */
  {
    const sh = require(path.join(ROOT, 'src/shared/shots.js'));
    check('SH1 檔名 → 編號：只認純數字的 .png（大小寫都算、前面補零的照數字）',
      ['639.png', '7.PNG', '0640.png', 'a1.png', '1.jpg', '1.png.tmp', '-1.png', '1 .png', '.png'].map(sh.numOf), [639, 7, 640, null, null, null, null, null, null]);
    check('SH2 下一號：資料夾裡最大的、記著的用過的最大號，比較大的 +1；都沒有從 1 開始；不是編號的不算',
      [sh.nextNo(['400.png', '638.png', 'x.png', '保留'], 0), sh.nextNo(['5.png'], 638), sh.nextNo([], 0), sh.nextNo([], undefined), sh.nextNo(['999.jpg'], 3), sh.nextNo(['0640.png'], 639)],
      [639, 639, 1, 1, 4, 641]);
    check('SH3 清掉 N 天前的：today 往前 N 天那天（跨月、跨年、閏年）；0 是今天',
      [sh.cutoffDay('2026-11-02', 7), sh.cutoffDay('2026-11-02', 1), sh.cutoffDay('2026-11-02', 0), sh.cutoffDay('2026-01-03', 5), sh.cutoffDay('2028-03-01', 1)],
      ['2026-10-26', '2026-11-01', '2026-11-02', '2025-12-29', '2028-02-29']);
    ok('SH3 天數不對 → 報錯：負的、小數、不是數字、超過 3650、沒給',
      [-1, 1.5, 'x', 3651, undefined, NaN].every(n => throws(() => sh.cutoffDay('2026-11-02', n))));
    check('SH4 修改時間 → 那一天（這台電腦的時區）', [sh.dayOf(new Date(2026, 10, 2, 0, 0, 1).getTime()), sh.dayOf(new Date(2026, 10, 1, 23, 59, 59).getTime())], ['2026-11-02', '2026-11-01']);
    check('SH5 畫面傳來的相對路徑：最上層的編號截圖、保留/ 裡的 .png 才認',
      ['639.png', '保留/撥入單 錯誤.png', '保留/A.PNG'].map(sh.checkRel), [['639.png'], ['保留', '撥入單 錯誤.png'], ['保留', 'A.PNG']]);
    ok('SH5 其他的 → null：不是編號、別的副檔名、子資料夾、往上一層、保留/ 裡的子資料夾、不能用的字、只有點、空的',
      ['a.png', '639.jpg', 'x/639.png', '../639.png', '..', '保留/../a.png', '保留/a/b.png', '保留/a:b.png', '保留/..png', '保留/.png', '保留/', '保留', '', null, '別的/a.png']
        .every(r => sh.checkRel(r) === null));
  }

  /* ---------- 文件檢視（原本叫 MD 檢視，見 開發筆記 D118、D122）：列 .md、.html，.md 轉成 HTML（marked，D119），.html 的 docview 網址 ---------- */
  {
    const mdv = require('../src/main/md-view.js');
    const d = tmpDir();
    for (const f of ['a.md', 'B.MD', 'x.txt', 'r.html', 'S.HTM', 'p.html.bak', '子/c.md', '子/孫/d.md', '空的/e.txt', 'node_modules/p/README.md', 'Node_Modules/q.md', '.git/x.md', '.claude/s.md']) {
      fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true });
      fs.writeFileSync(path.join(d, f), '');
    }
    check('MV1 列 .md、.html、.htm：幾層都進去、副檔名不分大小寫、相對路徑 / 隔開；node_modules、.git（不分大小寫）不進去，其他 . 開頭的照列',
      (await mdv.listDocs(d)).sort(), ['.claude/s.md', 'B.MD', 'S.HTM', 'a.md', 'r.html', '子/c.md', '子/孫/d.md']);
    check('MV1 資料夾不在：空的（不丟錯）', await mdv.listDocs(path.join(d, '沒有')), []);
    check('MV1 skipped：路徑裡有 node_modules、.git 那一層才算', ['node_modules\\a.md', 'a/.GIT/b.md', 'a\\b.md', 'my_node_modules/a.md', '.github/a.md'].map(mdv.skipped), [true, true, false, false, false]);
    const h = mdv.render('# 標題 <b>x</b>\n\n| a | b |\n|---|---|\n| 1<br>2 | <script>alert(1)</script> |\n\n- [x] 好\n- [ ] 沒\n\n<!-- 註解 -->\n\n<div onclick="x()">\nhi\n</div>\n\n![圖說](a.png) ~~刪~~');
    check('MV2 轉 HTML：標題、表格、核取清單（不能勾）、刪除線照 GFM',
      ['<h1 data-anchor="標題-x">', '<table>', '<td>1<br>2</td>', '<input checked="" disabled="" type="checkbox">', '<del>刪</del>'].map(s => h.includes(s)), [true, true, true, true, true]);
    check('MV2 檔案裡的 HTML 照原字（只有 <br> 換行）、註解不顯示、圖片換成字',
      [h.includes('標題 &lt;b&gt;x&lt;/b&gt;'), h.includes('&lt;script&gt;alert(1)&lt;/script&gt;'), h.includes('<p class="mdRaw">&lt;div onclick=&quot;x()&quot;&gt;\nhi\n&lt;/div&gt;</p>'),
        h.includes('註解'), /<(script|img|div)\b/i.test(h), h.includes('<span class="mdImg">〔圖：圖說〕</span>')], [true, true, true, false, false, true]);
    // 標題的錨點（D159）：照 GitHub（github-slugger）——小寫、拿掉標點符號（留字母、數字、_、-、空白）、每個空白換成 -；看得到的字才算（**、`、[連結]、檔案裡的 HTML 標籤不算）；
    // 重複的接 -1、-2（接過的又撞到再往下接）；每一份重新算；放 data-anchor 不放 id（標題叫 help 不會跟畫面的 #help 撞）
    const anchors = t => [...mdv.render(t).matchAll(/<h\d data-anchor="([^"]*)">/g)].map(m => m[1]);
    check('MV4 標題的錨點照 GitHub 的算法',
      anchors('# Hello, World!  再見\n## A `code` **粗** [連結](x.md) & 1.2 版\n### 一、說明（含「引號」）🙂 snake_case\n#### 週報 <b>粗</b>\n\nSetext 標題\n---\n## Help'),
      ['hello-world--再見', 'a-code-粗-連結--12-版', '一說明含引號-snake_case', '週報-粗', 'setext-標題', 'help']);
    check('MV4 重複的接 -1、-2；接過的又撞到再往下接；換一份重新算',
      [anchors('# 段\n# 段\n# 段-1\n# 段'), anchors('# 段')], [['段', '段-1', '段-1-1', '段-2'], ['段']]);
    check('MV4 標題不放 id', /<h\d[^>]*\bid=/.test(mdv.render('# Help\n## q')), false);
    // .html（D122）：docview://local/<路徑>，空白、中文、# 照 file: 網址編碼；換回路徑時 ?、# 後面不算；別的網址、別的 host 回 null
    const f = 'C:\\資料 夾\\報告#1.html', u = mdv.docUrl(f, '123-4');
    check('MV3 .html 的網址：docview://local/ 開頭、帶版本；換回來是原本的路徑',
      [u, mdv.docFile(u), mdv.docFile('docview://local/C:/x/img/a%20b.png#frag')],
      ['docview://local/C:/%E8%B3%87%E6%96%99%20%E5%A4%BE/%E5%A0%B1%E5%91%8A%231.html?v=123-4', f, 'C:\\x\\img\\a b.png']);
    check('MV3 不是 docview://local/ 的、壞掉的：null', ['https://x/y', 'docview://other/C:/x', 'file:///C:/x.html', '::'].map(mdv.docFile), [null, null, null, null]);
    check('MV3 檔案類型：網頁不帶 charset（照檔案裡的 meta）、圖、css、字型、程式（D148）；不認得的是二進位',
      ['a.HTML', 'b.htm', 'c.png', 'd.JPG', 'e.css', 'f.woff2', 'h.js', 'i.MJS', 'g.xyz'].map(mdv.mimeOf),
      ['text/html', 'text/html', 'image/png', 'image/jpeg', 'text/css', 'font/woff2', 'text/javascript', 'text/javascript', 'application/octet-stream']);
    check('MV3 .html 的 CSP：預設全擋；程式只認網頁裡寫的、docview 的（D148）；沒有網址、沒有 *（不連網）',
      [mdv.DOC_CSP.startsWith("default-src 'none'"), /script-src 'unsafe-inline' docview:;/.test(mdv.DOC_CSP), /https?:|\*|connect-src/.test(mdv.DOC_CSP)], [true, true, false]);
  }

  /* ---------- 文件檢視找字的比對規則（見 開發筆記 D149；shared/docfind.js，.md、.html 共用） ---------- */
  {
    const { pattern, SEP } = require(path.join(ROOT, 'src/shared/docfind.js'));
    const hits = (q, text) => (text.match(pattern(q)) || []).length;
    check('FD1 打的空白對到一段空白：原始檔的換行加縮排、&nbsp;、全形空白、好幾個空白都算；沒有空白、隔著區塊（SEP）不算',
      ['foo\n   bar', 'foo bar', 'foo　bar', 'foo   bar', 'foobar', 'foo' + SEP + 'bar', 'foo ' + SEP + ' bar'].map(t => hits('foo bar', t)), [1, 1, 1, 1, 0, 0, 0]);
    check('FD1 不分大小寫、照字面（. ( ) [ 不是正規表示式的意思）',
      [hits('APPLE', 'apple Apple'), hits('a.b', 'axb a.b'), hits('(x)', '(x) x'), hits('[1', 'a[1]')], [2, 1, 1, 1]);
    check('FD1 整個都是空白：照字面（不會對到每一段空白）', [hits('  ', 'a  b c\nd'), hits(' ', 'a\nb')], [1, 0]);
  }

  /* ---------- 剪貼簿的日期符號（見 開發筆記 D094） ---------- */
  {
    const now = new Date(2026, 0, 5, 9, 7, 3);   // 2026-01-05 09:07:03：月、日、時是一位數，看得出補不補零
    check('DF1 使用者的例子', fillDates('[{yyyy.MM.dd HH:mm} cm8]', now), '[2026.01.05 09:07 cm8]');
    check('DF1 每個符號：補零、不補零、兩碼年、秒', fillDates('{yyyy yy MM M dd d HH H mm ss}', now), '2026 26 01 1 05 5 09 9 07 03');
    check('DF1 中文、數字、標點照原樣；一行好幾個；好幾行', fillDates('{yyyy年M月d日}（{HH:mm}）\n第2行 {M/d}', now), '2026年1月5日（09:07）\n第2行 1/5');
    const keep = ['{0}', 'string.Format("{0} {1}", a, b)', 'public int Id { get; set; }', '{MMM}', '{yyy}', '{m}', '{s}', '{hh:mm}', '{ddd}', '{}', '{ }', '{yyyy', '{yyyy\nMM}', '{{0}}', '{yyyy.MM.dd x}'];
    check('DF2 不是日期符號的照原樣：數字、程式碼的大括號、不認得的（MMM、yyy、m、s、hh、ddd）、空的、沒關起來、跨行、混別的英文字', keep.map(t => fillDates(t, now)), keep);
    check('DF2 大括號包大括號：裡面那層是符號就換', fillDates('{{yyyy}}', now), '{2026}');
    check('DF3 切段：接起來就是原文，符號那段含大括號', dateSegments('[{yyyy.MM.dd HH:mm} cm8] {0}'),
      [{ text: '[', date: false }, { text: '{yyyy.MM.dd HH:mm}', date: true }, { text: ' cm8] {0}', date: false }]);
    check('DF3 沒有符號是一整段；空字串沒有段', [dateSegments('沒有'), dateSegments('')], [[{ text: '沒有', date: false }], []]);
  }

  /* ---------- 搜尋、時間軸、未結（見 開發筆記 D022、D023） ---------- */
  {
    const idx = srch.buildIndex([
      { src: '2026-01-10', text: 'DMMM2040 備料調撥 BUG ^7 [待回覆]\n\t撥出庫別要檢查\n美玲問題：發票作廢 ^8 [完成]\nDMIN501020 銷貨單 [待處理]\n' },
      { src: '2026-01-12', text: 'Dmmm2040 備料調撥 ^7 [完成]\n\t->改好了\n美玲問題：發票作廢 ^8 [待處理]\n\t->又出現\n' },
      { src: 'todo', text: '週報\n-MAIL 志明問題 閃退 ^9\n' },
    ]);
    const key = x => x.src + '#' + x.index;
    check('S1 搜尋：每個詞都要有、不分大小寫、新的在前', srch.search(idx, 'dmmm2040 庫別').map(key), ['2026-01-10#0']);
    check('S1 搜尋：內容也算', srch.search(idx, '又出現').map(key), ['2026-01-12#1']);
    check('S1 搜尋：待辦區也找得到、排最前面', srch.search(idx, '問題').map(key), ['todo#1', '2026-01-12#1', '2026-01-10#1']);
    check('S1 空字串不搜', srch.search(idx, '   '), []);
    check('S2 代號時間軸：大小寫算同一支、舊的在前', srch.timelineByCode(idx, 'dmmm2040').map(key), ['2026-01-10#0', '2026-01-12#0']);
    check('S3 事件時間軸', srch.timelineByEvent(idx, 8).map(key), ['2026-01-10#1', '2026-01-12#1']);
    check('S5 最大事件編號（含待辦區）', srch.maxEvent(idx), 9);
  }
  {
    // 標記清單（見 開發筆記 D072）：行尾有 [標記] 的，舊的在前；帶原文，拿來取消標記對得上
    const text12 = '美玲問題：發票作廢 ^8 [標記]\n\t->又出現\nDMMM2040 先[標記]再說\n';
    const idx = srch.buildIndex([
      { src: '2026-01-12', text: text12 },
      { src: '2026-01-10', text: 'DMMM2040 備料調撥 [標記]\n\t撥出庫別要檢查\nDMIN501020 銷貨單\n' },
      { src: 'todo', text: '週報\n' },
    ]);
    const fl = srch.flaggedItems(idx);
    check('S6 標記清單：只列行尾有 [標記] 的、舊的在前', fl.map(x => [x.src, x.index, x.title, x.flagged]),
      [['2026-01-10', 0, 'DMMM2040 備料調撥', true], ['2026-01-12', 0, '美玲問題：發票作廢', true]]);
    check('S6 帶的原文跟 listEntries 一樣（取消標記用）', fl[1].raw, ent.listEntries(text12)[0].raw);
    check('S6 搜尋結果也帶標記', srch.search(idx, '備料').map(x => x.flagged), [true]);
    check('S6 沒有標記的：空的', srch.flaggedItems(srch.buildIndex([{ src: 'todo', text: '週報\n' }])), []);
    // 分類（見 開發筆記 D076）：清單、搜尋結果都帶 flagCat，未分類是 null
    const idx7 = srch.buildIndex([{ src: '2026-01-12', text: '美玲問題 [標記:等客戶]\nDMMM2040 備料 [標記]\nDMIN501020 銷貨單\n' }]);
    check('S7 標記清單帶分類、未分類是 null', srch.flaggedItems(idx7).map(x => [x.title, x.flagCat]), [['美玲問題', '等客戶'], ['DMMM2040 備料', null]]);
    check('S7 搜尋結果也帶分類', srch.search(idx7, '美玲').map(x => x.flagCat), ['等客戶']);
  }
  {
    // 回顧（見 開發筆記 D087）：from～to（含頭尾）每一天的已處理，舊的在前；範圍外、待辦區不算
    const idx = srch.buildIndex([
      { src: '2026-01-19', text: 'DMMM2040 備料調撥 ^7 [標記:等客戶]\n\t->改好了\n美玲問題\n' },
      { src: '2026-01-12', text: 'DMIN501020 銷貨單\n' },
      { src: '2026-01-25', text: '週日加班\n' },
      { src: '2026-01-26', text: '下週一\n' },
      { src: '2026-01-11', text: '上週日\n' },
      { src: 'todo', text: '週報\n' },
    ]);
    const key = x => x.src + '#' + x.index;
    check('S8 回顧：含頭尾、舊的在前、同一天照順序；範圍外、待辦區不算', srch.rangeItems(idx, '2026-01-12', '2026-01-25').map(key),
      ['2026-01-12#0', '2026-01-19#0', '2026-01-19#1', '2026-01-25#0']);
    check('S8 回顧：起訖同一天', srch.rangeItems(idx, '2026-01-19', '2026-01-19').map(key), ['2026-01-19#0', '2026-01-19#1']);
    check('S8 回顧：每一筆跟搜尋結果一樣（標記分類、事件編號、內容）', srch.rangeItems(idx, '2026-01-19', '2026-01-19')[0], srch.search(idx, '備料')[0]);
    check('S8 回顧：那段沒有紀錄是空的', srch.rangeItems(idx, '2026-01-13', '2026-01-18'), []);
  }
  {
    // 前情（見 開發筆記 D171）：同一個事件編號、排在前面的每一筆，舊的在前；第一筆、沒編號的不帶
    const text12 = 'DMMM2040 備料調撥 ^8\n\t->總務說是排程重送\nDMMM2040 備料調撥 ^8\n\t->同一天第二筆\n';
    const idx = srch.buildIndex([
      { src: '2026-01-20', text: '備料調撥後續 ^8\n\t->改了標題\n只記一次 ^9\n\t內容\n' },
      { src: '2026-01-12', text: text12 },
      { src: '2026-01-10', text: 'DMMM2040  備料調撥 ^8\n\t撥出庫別要檢查\n\t->先不改\n美玲問題\n' },
      { src: 'todo', text: '週報\n' },
    ]);
    const pri = x => (x.prior ? x.prior.map(p => [p.src, p.title, p.body]) : null);
    const day12 = srch.withPrior(idx, srch.rangeItems(idx, '2026-01-12', '2026-01-12'));
    check('S9 同一天第一筆：帶更早那天的；標題只差空白不帶標題；內容照原本的行', pri(day12[0]), [['2026-01-10', null, ['撥出庫別要檢查', '->先不改']]]);
    check('S9 同一天第二筆：連同一天前面那筆也帶、舊的在前', pri(day12[1]).map(p => p[0] + p[2].join('')), ['2026-01-10撥出庫別要檢查->先不改', '2026-01-12->總務說是排程重送']);
    const day20 = srch.withPrior(idx, srch.rangeItems(idx, '2026-01-20', '2026-01-20'));
    check('S9 標題不一樣的：前情帶標題', pri(day20[0]).map(p => p[1]), ['DMMM2040  備料調撥', 'DMMM2040 備料調撥', 'DMMM2040 備料調撥']);
    check('S9 只有一筆的編號：不帶', 'prior' in day20[1], false);
    const day10 = srch.withPrior(idx, srch.rangeItems(idx, '2026-01-10', '2026-01-10'));
    check('S9 第一筆、沒有編號的：不帶', day10.map(x => 'prior' in x), [false, false]);
    const plain = srch.rangeItems(idx, '2026-01-12', '2026-01-12');
    srch.withPrior(idx, plain);
    check('S9 傳進去的不改', plain.map(x => 'prior' in x), [false, false]);
    check('S9 搜尋結果一樣帶', pri(srch.withPrior(idx, srch.search(idx, '同一天第二筆'))[0]), pri(day12[1]));
    // 某一天的卡片（listEntries 補上 src，main.js 的 cards:list）也帶得到，原本的欄位（raw、index）照留
    const cards = srch.withPrior(idx, ent.listEntries(text12).map(c => ({ ...c, src: '2026-01-12' })));
    check('S9 某一天的卡片也帶、raw 照留', [pri(cards[1]), cards[1].raw], [pri(day12[1]), ent.listEntries(text12)[1].raw]);
  }

  /* ---------- 自動補完的候選（見 開發筆記 D031、D032、D054） ---------- */
  {
    const lc = t => leadCodeName(headMeta(t));
    check('A1 代號＋程式名稱', lc('DMIN501020 銷貨單 BUG 修改收件地址'), { code: 'DMIN501020', name: '銷貨單', text: 'DMIN501020 銷貨單' });
    check('A1 括號算名稱、黏在後面的 BUG 去掉', lc('DMCS7223 銷項發票開立作業(甲公司)BUG').text, 'DMCS7223 銷項發票開立作業(甲公司)');
    check('A1 代號和名稱中間的空白（兩個空白、Tab）變一個空白', [lc('FN_Quote_BMailSend  郵件通知報價單寄送函式 新程式撰寫').text, lc('DMIN5010Posting\t單據過帳共用函式').text],
      ['FN_Quote_BMailSend 郵件通知報價單寄送函式', 'DMIN5010Posting 單據過帳共用函式']);
    check('A1 代號和名稱原本黏著的照黏', lc('STAFF手機版 畫面').text, 'STAFF手機版');
    check('A1 後面接類型字：只有代號', lc('DMIN5010Import BB'), { code: 'DMIN5010Import', name: '', text: 'DMIN5010Import' });
    check('A1 後面接「XX問題」：只有代號', lc('PORTAL 美玲問題 作業逾時').name, '');
    check('A1 後面有句讀：只有代號', lc('PORTAL PORTAL登錄、主框架').name, '');
    check('A1 後面是另一支代號：只有代號', lc('DMIN501021 DMIN501022 銷退單').name, '');
    check('A1 行尾標記、事件編號不算名稱', lc('DMMM2040 ^3 [待回覆]').name, '');
    check('A1 行首不是代號：null', lc('看DMIN501010 進貨單'), null);
    check('A1 沒有代號：null', lc('週報'), null);

    const sg = srch.suggestions(srch.buildIndex([
      { src: '2026-01-10', text: 'DMMM2040 備料維護 BUG\n\t欄位 AA20001 要拿掉\nDMIN501020 銷貨單\n秀英問題 進貨單\n' },
      { src: '2026-01-12', text: 'DMMM2040 備料調撥 BUG\n\t->改好了 AA20001\nDMIN5010Import BB\n' },
      { src: 'todo', text: 'DMIN501021 銷退單 先[AA20001]折讓\nDemoTaxApp2026\n' },
    ]));
    const ts = x => x.map(y => y.t);
    check('A2 標題候選：「代號＋程式名稱」和整行標題；一樣多次的新的在前（同一天後面的較新）、待辦區排最後', ts(sg.titles),
      ['DMIN5010Import', 'DMIN5010Import BB', 'DMMM2040 備料調撥', 'DMMM2040 備料調撥 BUG', '秀英問題 進貨單', 'DMIN501020 銷貨單',
        'DMMM2040 備料維護', 'DMMM2040 備料維護 BUG', 'DemoTaxApp2026', 'DMIN501021 銷退單', 'DMIN501021 銷退單 先[AA20001]折讓']);
    const sg2 = srch.suggestions(srch.buildIndex([{ src: '2026-01-10', text: 'DMMM2040 BUG\nDMMM2040 備料維護\nDMIN9011\n' }]));
    check('A2 同一支代號有帶名稱的寫法，就不列光代號（整行標題不只代號的照列）', ts(sg2.titles), ['DMIN9011', 'DMMM2040 備料維護', 'DMMM2040 BUG']);
    const sg3 = srch.suggestions(srch.buildIndex([
      { src: '2026-01-10', text: 'DMMM2040 備料維護 BUG\n週報\n' },
      { src: '2026-01-11', text: 'DMMM2040 備料維護 施工中\n週報 [待回覆]\n' },
      { src: '2026-01-12', text: 'DMMM2040 備料調撥 BUG ^3\n' },
    ]));
    check('A2 用過越多次越前面；行尾標記、事件編號拿掉才算；「代號＋程式名稱」算幾行標題這樣開頭', sg3.titles.map(x => `${x.t}:${x.n}`),
      ['週報:2', 'DMMM2040 備料維護:2', 'DMMM2040 備料調撥:1', 'DMMM2040 備料調撥 BUG:1', 'DMMM2040 備料維護 施工中:1', 'DMMM2040 備料維護 BUG:1']);
    check('A3 搜尋字：代號（含內容）、程式名稱、人名；出現在越多筆越前面，一樣多的新的在前；方括號裡的標題字不算', ts(sg.words),
      ['DMMM2040', 'AA20001', 'DMIN5010Import', '備料調撥', '秀英', '銷貨單', 'DMIN501020', '備料維護', 'DemoTaxApp2026', '銷退單', 'DMIN501021']);
    const sg4 = srch.suggestions(srch.buildIndex([
      { src: '2026-01-10', text: 'DMMM2040 備料維護\n\t1.新程式\n\t->已上版\n' },
      { src: '2026-01-11', text: 'DMIN501020 銷貨單\n\t->已上版\n\t1.新程式\n' },
      { src: '2026-01-12', text: 'DMIN501020  銷貨單\n\t->已上版\n\tTB2ITEM\t品項資料檔\n' },
    ]));
    check('A4 內文候選：一行一行、用過越多次越前面；記下寫在哪些標題底下；空白變一個空白', sg4.lines,
      [{ t: '->已上版', n: 3, heads: ['DMIN501020 銷貨單', 'DMMM2040 備料維護'] },
        { t: '1.新程式', n: 2, heads: ['DMIN501020 銷貨單', 'DMMM2040 備料維護'] },
        { t: 'TB2ITEM 品項資料檔', n: 1, heads: ['DMIN501020 銷貨單'] }]);
  }

  /* ---------- 版本號（見 開發筆記 D039）：x.y.z，package.json 跟 package-lock.json 兩處一致 ---------- */
  {
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
    const lock = JSON.parse(fs.readFileSync(path.join(ROOT, 'package-lock.json'), 'utf8'));
    ok('V1 版本號是 x.y.z', /^\d+\.\d+\.\d+$/.test(pkg.version), pkg.version);
    check('V1 package-lock.json 兩處跟 package.json 一樣', [lock.version, lock.packages[''].version], [pkg.version, pkg.version]);
  }

  /* ---------- 改版本號的工具（見 開發筆記 D123）：tools/bump.cjs ---------- */
  {
    const bp = require(path.join(ROOT, 'tools/bump.cjs'));
    const errOf = fn => { try { fn(); return null; } catch (e) { return e.message; } };
    check('V2 下一版：patch、minor、major', ['patch', 'minor', 'major'].map(l => bp.next('1.9.9', l)), ['1.9.10', '1.10.0', '2.0.0']);
    ok('V2 跳哪一碼寫錯、版本號不是 x.y.z 都丟錯', throws(() => bp.next('1.0.0', 'mnior')) && throws(() => bp.next('1.0', 'patch')));
    // 一行的物件（整份重寫會被拆開，D119）、跟 app 同版本號的套件、README 內文另一個「版本：**」都不能動
    const pkgT = v => `{\n  "name": "t",\n  "version": "${v}",\n  "build": { "nsis": { "artifactName": "t-\${version}.exe" } }\n}\n`;
    const lockT = (v, root = v) => `{\n  "name": "t",\n  "version": "${v}",\n  "lockfileVersion": 3,\n  "packages": {\n    "": {\n      "name": "t",\n      "version": "${root}"\n    },\n    "node_modules/x": {\n      "version": "1.2.3"\n    }\n  }\n}\n`;
    const readT = v => `# t\n\n> 版本：**${v}**（說明）\n\n內文的 版本：**1.2.3** 不動\n`;
    let r = {};
    const err = errOf(() => { r = bp.bump({ pkg: pkgT('1.2.3'), lock: lockT('1.2.3'), readme: readT('1.2.3') }, 'minor'); });
    check('V2 改四個地方，其他字原封不動', [err, r.from, r.to, r.pkg, r.lock, r.readme], [null, '1.2.3', '1.3.0', pkgT('1.3.0'), lockT('1.3.0'), readT('1.3.0')]);
    const bad = errOf(() => bp.bump({ pkg: pkgT('1.2.3'), lock: lockT('1.2.3', '1.2.2'), readme: readT('1.2.3') }, 'patch'));
    ok('V2 四個地方不一樣就丟錯，講出哪一個是什麼', bad && bad.includes('packages[""].version：1.2.2'), bad);
    const noReadme = errOf(() => bp.bump({ pkg: pkgT('1.2.3'), lock: lockT('1.2.3'), readme: '# t\n' }, 'patch'));
    ok('V2 README 開頭找不到版本號就丟錯', noReadme && noReadme.includes('（找不到）'), noReadme);
    const real = {};
    for (const [k, f] of [['pkg', 'package.json'], ['lock', 'package-lock.json'], ['readme', 'README.md']]) real[k] = fs.readFileSync(path.join(ROOT, f), 'utf8');
    const realErr = errOf(() => bp.bump(real, 'patch'));
    ok('V2 專案真的三個檔改得了（四個地方一樣、認得出來；只試算不寫回）', realErr === null, realErr);
  }

  /* ---------- 壓原始碼的工具（見 開發筆記 D128）：tools/srczip.cjs 挑哪些檔 ---------- */
  {
    const { pickFiles } = require(path.join(ROOT, 'tools/srczip.cjs'));
    check('V3 git 管的＋沒被排除的新檔，扣掉硬碟上刪掉的；中文檔名照原字',
      pickFiles('a.js\0開發筆記/x.md\0gone.txt\0', '新檔.txt\0', 'gone.txt\0'), ['a.js', '開發筆記/x.md', '新檔.txt']);
    check('V3 同一個檔出現好幾次（合併衝突）只放一次；都沒有就是空的', [pickFiles('a\0a\0a\0', '', ''), pickFiles('', '', '')], [['a'], []]);
  }

  /* ---------- 介面語言（見 開發筆記 D131）：shared/i18n.js 的 L()、tools/i18n-keys.cjs 收字、main/locales.js 的語言檔 ---------- */
  {
    const i18n = require(path.join(ROOT, 'src/shared/i18n.js'));
    const { L } = i18n;
    check('LN1 沒有字典：照原文、填 {名稱}（數字、0 也行）；params 沒給的照留',
      [L('已隱藏 {n} 筆', { n: 3 }), L('{a} 和 {b}', { a: 'x' }), L('沒有大括號'), L('{yyyy.MM.dd} {n}', { n: 0 })],
      ['已隱藏 3 筆', 'x 和 {b}', '沒有大括號', '{yyyy.MM.dd} 0']);
    i18n.setDict({ '已隱藏 {n} 筆': '{n} hidden', '空的': '', '設定': 'Settings' });
    check('LN1 有字典：換成翻譯、照樣填；翻譯是空的、字典沒有的照原文',
      [L('已隱藏 {n} 筆', { n: 2 }), L('空的'), L('沒翻'), L('設定')], ['2 hidden', '空的', '沒翻', 'Settings']);
    i18n.setDict(null);
    check('LN1 字典拿掉就回到原文', L('設定'), '設定');

    const kt = require(path.join(ROOT, 'tools/i18n-keys.cjs'));
    const col = kt.collect();
    check('LN2 專案收字沒有錯（L() 裡沒有 ${}、原文頭尾沒有空白、代號不撞）', col.errors, []);
    ok('LN2 src/shared/i18n-keys.json 是最新的（不是的話跑 node tools/i18n-keys.cjs；CRLF 也算一樣）', kt.isCurrent(col.keys));
    const jsf = path.join(tmpDir(), 'a.js');
    fs.writeFileSync(jsf, [
      "/* L('註解') */ const a = /L\\('規則'\\)/;",
      "b = L('甲'); c = `${L('乙 {n}', { n })}丙`;",
      "d = LK('丁'); e = x.L('戊');",
      "f = '己';   // 不翻：資料",
      '// 不翻開始', "g = '庚';", '// 不翻結束',
      "h = '辛' + L(`壬`);",
      'i = L(`癸 ${n}`);',
    ].join('\n'));
    const sj = kt.scanJs(jsf);
    check('LN2 JS：收 L()、LK() 的原文（template 裡的、沒有 ${} 的 `…` 也算）；註解、regex、別人的 .L() 不算；' +
      '沒包的中文字串列出來，行內寫「不翻」、不翻開始～結束之間的不列；L() 裡用 ${} 報錯',
      [sj.keys, sj.loose.map(x => [x.line, x.text]), sj.errors.map(e => /a\.js:9 L\(\) 的原文不能用/.test(e))],
      [['甲', '乙 {n}', '丁', '壬'], [[2, "`${L('乙 {n}', { n })}丙`"], [3, "'戊'"], [8, "'辛'"]], [true]]);
    const htf = path.join(tmpDir(), 'a.html');
    fs.writeFileSync(htf, '<html><head><title>標題</title><script>var s = "腳本<b>";</script></head><body>\n'
      + '  <p title="提示  兩個空白">一段\n    話<b>粗體</b>接著<!-- 註解 -->後面</p>\n'
      + '  <code>記事本\\</code><kbd>Ctrl＋F</kbd><span translate="no" title="不翻的屬性">不翻的字<i>裡面</i></span>\n'
      + '  <input placeholder="找 &amp; 篩"><br><img alt="圖"><template><i title="樣板提示">樣板裡</i></template><p>English only ✕</p></body></html>');
    check('LN2 HTML：文字節點、title／placeholder／alt（空白縮成一個、實體照 DOM 解開）；script、code、kbd、translate="no" 裡的不算；' +
      '註解把文字切開；template 裡的也算；沒有中文的不算',
      kt.scanHtml(htf).keys, ['標題', '提示 兩個空白', '一段 話', '粗體', '接著', '後面', '找 & 篩', '圖', '樣板提示', '樣板裡']);

    const loc = require(path.join(ROOT, 'src/main/locales.js'));
    const keys = loc.allKeys();
    ok('LN3 i18n-keys.json 收到畫面和主程序的字', keys.length > 500 && keys.includes('設定') && Object.keys(require(kt.OUT)).includes('src/main/main.js'), keys.length);
    const plain = keys.filter(k => !/[{}<>\n]/.test(k));
    const [k1, k2, k3, k4, k5, k6] = plain;
    const kAngle = '<每一版不同的名稱>';   // 說明用的角括號，不是 HTML 標籤（扮外部 AI 實測翻成 <a different name…> 被擋，D131）
    const kp = keys.find(k => (k.match(/\{\w+\}/g) || []).length >= 2);
    const ph = kp.match(/\{\w+\}/g);
    let bogus = 'abc123';
    while (keys.some(k => loc.idOf(k) === bogus)) bogus = (parseInt(bogus, 16) + 1).toString(16);
    const d = tmpDir();
    const reply = ['好的，下面是翻譯：', '```', '@lang en-US',
      `${loc.idOf(k1)} One`,
      `- \`${loc.idOf(k2)}\`: Two`,
      `${loc.idOf(k3)}：Three↵line`,
      `${loc.idOf(kp)} has ${[...ph].reverse().join(' and ')}`,
      `${bogus} 不是這版的`,
      `${loc.idOf(k4)} Four {x}`,
      `${loc.idOf(k5)} Five <b>x</b>`,
      `${loc.idOf(k6)} ␣Six and␣`,
      `${loc.idOf(kAngle)} <a different name for each version>`,
      '```', '還有 5 條，說「繼續」接著翻'].join('\r\n');
    ok('LN3 （前提）專案有說明用角括號的那條', keys.includes(kAngle));
    const r = loc.checkReply(d, reply, 'Test: 語言?');
    check('LN3 檢查：程式碼區塊、清單符號、`代號`、冒號都認；↵ 是換行、␣ 是頭尾的空白；大括號換了順序也收；說明用的角括號不算標籤；' +
      '翻譯裡有 <b> 照收（一律當字放）；代號對不上、多了大括號的不收、寫原因；說明行略過',
      [r.name, r.lang, r.n, r.good[k1], r.good[k2], r.good[k3], r.good[kp], r.good[k5], r.good[k6], r.good[kAngle], r.problems.map(p => [p.id, p.key]), r.missing, r.total, r.merge],
      ['Test: 語言?', 'en-US', 7, 'One', 'Two', 'Three\nline', `has ${[...ph].reverse().join(' and ')}`, 'Five <b>x</b>', ' Six and ', '<a different name for each version>',
        [[bogus, null], [loc.idOf(k4), k4]], keys.length - 7, keys.length, null]);
    ok('LN3 有問題的原因：代號對不上、原文沒有大括號', /代號對不上/.test(r.problems[0].why) && /原文沒有大括號/.test(r.problems[1].why),
      r.problems.map(p => p.why).join('｜'));
    const fb = loc.buildFeedback(r);
    ok('LN3 複製給 AI：每條有問題的寫代號、原文、回的、原因', fb.includes(`${loc.idOf(k4)} ${k4}`) && fb.includes('你回的：Four {x}') && fb.includes(`${bogus} 不是這版的`), fb);
    ok('LN3 沒填語言、名稱只有符號：丟錯', throws(() => loc.checkReply(d, reply, '  ')) && throws(() => loc.checkReply(d, reply, ':?')) && throws(() => loc.buildPrompt(d, '')));

    const id = loc.install(d, r);
    const file = path.join(d, id + '.json');
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
    check('LN4 安裝：檔名拿掉 Windows 不能用的字；daybookLocale、名稱、lang；strings 照 i18n-keys.json 的順序',
      [id, saved.daybookLocale, saved.name, saved.lang, Object.keys(saved.strings)], ['Test 語言', 1, 'Test: 語言?', 'en-US', keys.filter(k => [k1, k2, k3, kp, k5, k6, kAngle].includes(k))]);
    check('LN4 清單、讀回來', [loc.scan(d), loc.load(d, id)],
      [[{ id, name: 'Test: 語言?', lang: 'en-US', done: 7, missing: keys.length - 7, total: keys.length, state: 'ok', reason: '' }], { lang: 'en-US', dict: saved.strings }]);
    const p2 = loc.buildPrompt(d, 'test: 語言?');
    ok('LN4 同名（不分大小寫）的已經裝了：prompt 只列缺的', p2.includes(`共 ${keys.length - 7} 條`) && p2.includes('之前已經翻了一部分') && p2.includes(loc.idOf(k4) + ' ') && !p2.includes(loc.idOf(k1) + ' '));
    const p1 = loc.buildPrompt(d, 'Klingon');
    ok('LN4 新的語言：prompt 列全部、照檔分段，寫要翻成什麼', p1.includes(`共 ${keys.length} 條`) && p1.includes('翻成「Klingon」') && p1.includes(`${loc.idOf(k1)} ${k1}`)
      && p1.includes('# 主視窗的固定文字') && !p1.includes('之前已經翻了一部分'));
    const r2 = loc.checkReply(d, `${loc.idOf(k1)} Uno\n${loc.idOf(k4)} Four`, 'test: 語言?');
    check('LN4 再貼一段給同名的：寫要合併進哪個、裝了還缺幾條（原本有的算進去）', [r2.merge, r2.lang, r2.n, r2.missing], ['Test: 語言?', 'en-US', 2, keys.length - 8]);
    loc.install(d, r2);
    const s2 = JSON.parse(fs.readFileSync(file, 'utf8'));
    check('LN4 合併：新的蓋過、原本的留著、lang 沒給照舊、還是同一個檔', [s2.name, s2.lang, s2.strings[k1], s2.strings[k2], s2.strings[k4], fs.readdirSync(d)],
      ['Test: 語言?', 'en-US', 'Uno', 'Two', 'Four', ['Test 語言.json']]);
    fs.writeFileSync(path.join(d, 'a-bad.json'), '{');
    fs.writeFileSync(path.join(d, 'b-nolocale.json'), JSON.stringify({ name: 'x', strings: {} }));
    fs.writeFileSync(path.join(d, 'c-lang.json'), JSON.stringify({ daybookLocale: 1, name: 'y', lang: 'english!', strings: {} }));
    fs.writeFileSync(path.join(d, 'd-nostr.json'), '\uFEFF' + JSON.stringify({ daybookLocale: 1, name: 'z' }));
    fs.writeFileSync(path.join(d, 'readme.txt'), 'x');
    const sc = loc.scan(d);
    const want5 = [['Test 語言', ''], ['a-bad', '不是正確的 JSON'], ['b-nolocale', '不是 daybook 的語言檔'], ['c-lang', 'lang 要是語言代碼'], ['d-nostr', '少了 strings']];
    check('LN5 壞掉的語言檔：照檔名排（跟外觀包一樣用 sort，大寫在前）、.json 以外不算、寫原因（帶 BOM 的照讀）',
      sc.map((x, i) => [x.id, x.state, want5[i] && x.reason.startsWith(want5[i][1])]),
      want5.map(([f, why]) => [f, why ? 'broken' : 'ok', true]));
    check('LN5 讀不到的回 null：壞掉的、沒有的、繁體中文（null）、跑到資料夾外面的', [loc.load(d, 'a-bad'), loc.load(d, 'nope'), loc.load(d, null), loc.load(d, '../x')], [null, null, null, null]);
    const before = fs.readFileSync(path.join(d, 'a-bad.json'), 'utf8');
    let ins = null;
    try { loc.install(d, loc.checkReply(d, `${loc.idOf(k1)} One`, 'a-bad')); } catch (e) { ins = e.message; }
    ok('LN5 同檔名的檔在但讀不出來：不蓋掉、丟錯寫檔名', ins && ins.includes('a-bad.json') && fs.readFileSync(path.join(d, 'a-bad.json'), 'utf8') === before, ins);
  }

  /* ---------- 匯出 Markdown（見 開發筆記 D035） ---------- */
  {
    const md = exp.toMarkdown({
      title: '工作紀錄 T',
      days: [
        { date: '2026-01-21', text: 'DMIN501021 銷退單 BUG ^3\n\t參數未勾\n\t\t子項目\n美玲問題：發票作廢 [待回覆]\n\t->美玲問總務看看\n' },
        { date: '2026-01-22', text: '\n' },
        { date: '2026-01-23', text: 'TX_A\nTX_B\n\t共用內容\n\t1. 第一點\n\t1.控管\n\t- 不是清單\n' },
      ],
      todo: '週報 [隱藏] [待回覆]\n-MAIL 志明問題\n',
    });
    check('X1 日期標題帶星期、每行標題是一個小標題（原文，^編號、狀態照寫）、內容是清單；多的 Tab 變下一層、其他字原樣（-> 不改、不跳脫）；' +
      '沒寫東西的日子不列；共用內容的標題連著寫；全部的最後接待處理（含隱藏）', md.split('\n'), [
      '# 工作紀錄 T', '',
      '## 2026-01-21（三）', '',
      '### DMIN501021 銷退單 BUG ^3', '', '- 參數未勾', '  - 子項目', '',
      '### 美玲問題：發票作廢 [待回覆]', '', '- ->美玲問總務看看', '',
      '## 2026-01-23（五）', '',
      '### TX_A', '### TX_B', '', '- 共用內容', '- 1. 第一點', '- 1.控管', '- - 不是清單', '',
      '## 待處理', '',
      '### 週報 [隱藏] [待回覆]', '',
      '### -MAIL 志明問題', '',
    ]);
    check('X1 沒給待辦區就不接', exp.toMarkdown({ title: 'T', days: [{ date: '2026-01-21', text: 'A程式\n' }] }), '# T\n\n## 2026-01-21（三）\n\n### A程式\n');
    check('X1 前面沒有標題的內容：直接列在日期底下', exp.toMarkdown({ title: 'T', days: [{ date: '2026-01-21', text: '\t沒有標題的內容\n' }] }),
      '# T\n\n## 2026-01-21（三）\n\n- 沒有標題的內容\n');
    check('X1 待處理是空的', exp.toMarkdown({ title: 'T', days: [], todo: '' }), '# T\n\n## 待處理\n\n（沒有）\n');
  }
  /* 匯出再匯回（見 開發筆記 D046）：卡片一模一樣；空白縮排變 Tab、內容中間的空行拿掉 */
  {
    const days = [
      // 前面沒有標題的內容、^編號、隱藏＋狀態、-> 前後的空白、多層 Tab、Tab 後面接空白、空白縮排（D008）、沒縮排的「1.」內容（D008）
      { date: '2026-01-21', text: '\t沒有標題的內容\n\nDMIN501021 銷退單 BUG ^3 [待回覆]\n\t->改好了\n\t -> 施工中\n\t\t子項目\n\t\t\t孫項目\n\t  兩個空白\n    空白縮排\n1. 沒縮排的內容\n\n\t中間空一行\n' },
      // 共用內容（光頭連著）、不共用（不是光頭）、空行隔開的光頭、內容開頭像 Markdown 語法或反斜線、標題裡有 / 和 #
      { date: '2026-01-23', text: 'TX_A\nTX_B\n\t共用內容\neEXP4050 其他費用申請 BUG\nDMIN501021 銷退單 BUG\n\t只屬於最後一行\nTX_C\n\nTX_D\n\t只屬於 TX_D\n#主題 A / B ### C\n\t- 不是清單\n\t# 不是標題\n\t\\\\server\\share\n\t1\\. 原本就有反斜線\n\t→ 原本就是箭頭\n' },
      { date: '2026-01-24', text: 'A沒內容\nB也沒內容\n' },
    ];
    const todo = '週報 [隱藏] [待回覆]\n-MAIL 志明問題\n\t->問過了\n';
    const md = exp.toMarkdown({ title: 'T', days, todo });
    const back = exp.parse(md);
    check('X2 匯回的日子跟匯出的一樣', back.days.map(d => d.date), days.map(d => d.date));
    for (const d of days) check(`X2 ${d.date} 匯回後卡片一模一樣`, cardsOf(back.days.find(x => x.date === d.date).text), cardsOf(d.text));
    check('X2 待處理匯回後卡片一模一樣', cardsOf(back.todo), cardsOf(todo));
    check('X2 匯回的檔再匯出一次，跟第一次匯出的一字不差', exp.toMarkdown({ title: 'T', days: back.days, todo: back.todo }), md);
    check('X2 待處理是空的：匯回沒有待處理', exp.parse(exp.toMarkdown({ title: 'T', days, todo: '' })).todo, null);
    check('X2 CRLF 也認得', exp.parse(md.replace(/\n/g, '\r\n')), back);
  }
  /* daybook Markdown 匯入：認不得就報錯，寫第幾行（不猜，見 開發筆記 D046） */
  {
    const err = fn => { try { fn(); return null; } catch (e) { return e.message; } };
    ok('X3 認不得的行 → 報錯、寫第幾行', /^第 4 行/.test(err(() => exp.parse('# T\n\n## 2026-01-21（三）\n亂寫的一行\n')) || ''));
    ok('X3 第一個日期之前就有內容 → 報錯', !!err(() => exp.parse('# T\n### A\n## 2026-01-21\n')));
    ok('X3 同一天出現兩次 → 報錯', !!err(() => exp.parse('# T\n## 2026-01-21\n### A\n## 2026-01-21\n### B\n')));
    ok('X3 不存在的日期 → 報錯', !!err(() => exp.parse('# T\n## 2026-02-30\n### A\n')));
    ok('X3 「## 待處理」兩次 → 報錯', !!err(() => exp.parse('# T\n## 待處理\n### A\n## 待處理\n')));
    ok('X3 標題是「數字＋.」開頭（會被當成內容）→ 報錯', !!err(() => exp.parse('# T\n## 2026-01-21\n### 1. A\n')));
    ok('X3 清單沒有字 → 報錯', !!err(() => exp.parse('# T\n## 2026-01-21\n### A\n-  \n')));
    check('X3 星期寫錯不管（只看日期）', exp.parse('# T\n## 2026-01-21（日）\n### A\n').days, [{ date: '2026-01-21', text: 'A\n' }]);
  }
  /* 匯入時認格式（見 開發筆記 D047）：只有一種認得才用它 */
  {
    const md = exp.toMarkdown({ title: 'T', days: [{ date: '2026-01-21', text: 'A\n\tx\n' }], todo: '週報\n' });
    check('F1 內建的匯入格式只有 daybook Markdown（其他都是擴充，D084）', fmts.FORMATS.map(f => f.label), ['daybook Markdown']);
    check('F1 匯出檔認成 daybook Markdown', fmts.pickFormat(md).label, 'daybook Markdown');
    ok('F1 舊記事本沒裝擴充 → 認不出（D084）', (() => { try { fmts.pickFormat('---2026---\n1/5\nA\n'); return false; } catch (e) { return e.unknownFormat === true; } })());
    ok('F1 認不出 → 報錯、列出能匯入的格式', (() => { try { fmts.pickFormat('隨便寫的\n'); return false; } catch (e) { return e.message.includes('daybook Markdown'); } })());
    ok('F1 每個格式都有名稱、說明、副檔名、detect、parse', fmts.FORMATS.every(f => f.label && f.hint && f.extensions.length && typeof f.detect === 'function' && typeof f.parse === 'function'));
  }
  /* 匯出格式拿到的資料（見 開發筆記 D078） */
  {
    const src = {
      title: 'T', from: '2026-01-21', to: '2026-01-23', all: true,
      days: [
        { date: '2026-01-21', text: 'DMIN501021 銷退單 BUG ^3 [標記:等客戶]\n\t參數未勾\n\t\t子項目\n    空白縮排\n美玲問題：發票作廢 [待回覆]\n\t->問總務\n' },
        { date: '2026-01-22', text: '\n' },
        { date: '2026-01-23', text: 'TX_A\nTX_B\n\t共用內容\n' },
      ],
      todo: '週報 [隱藏] [待回覆]\n',
    };
    const d = fmts.exportData(src);
    check('EX1 title、from、to、all 照給的；沒寫東西的日子不列；每天帶星期、原文', [d.title, d.from, d.to, d.all, d.days.map(x => [x.date, x.weekday, x.text])],
      ['T', '2026-01-21', '2026-01-23', true, [['2026-01-21', '三', src.days[0].text], ['2026-01-23', '五', src.days[2].text]]]);
    const e0 = d.days[0].entries[0];
    check('EX1 每一筆：標題原文、標題（不含行尾標記和 ^編號）、內容（第一層縮排拿掉、更深的留 Tab、空白縮排也拿掉）、標記、分類、事件、代號、類型',
      [e0.heads, e0.title, e0.body, e0.status, e0.hidden, e0.flagged, e0.flagCat, e0.event, e0.codes, e0.types],
      [['DMIN501021 銷退單 BUG ^3 [標記:等客戶]'], 'DMIN501021 銷退單 BUG', ['參數未勾', '\t子項目', '空白縮排'], null, false, true, '等客戶', 3, ['DMIN501021'], ['BUG']]);
    check('EX1 狀態、人名；共用內容的標題是一筆、標題用 \\n 接', [d.days[0].entries[1].status, d.days[0].entries[1].people, d.days[1].entries.map(e => [e.heads, e.title, e.body])],
      ['待回覆', ['美玲'], [[['TX_A', 'TX_B'], 'TX_A\nTX_B', ['共用內容']]]]);
    check('EX1 待處理：原文和拆好的（隱藏、狀態）', [d.todo.text, d.todo.entries.map(e => [e.title, e.hidden, e.status])], [src.todo, [['週報', true, '待回覆']]]);
    check('EX1 沒給待處理是 null、all 是 false', [fmts.exportData({ ...src, all: undefined, todo: null }).todo, fmts.exportData({ ...src, all: undefined, todo: null }).all], [null, false]);
    ok('EX1 每一筆只有說好的欄位（AI 的 prompt 照這個寫，D079）', d.days.flatMap(x => x.entries).every(e =>
      same(Object.keys(e), ['heads', 'title', 'body', 'status', 'hidden', 'flagged', 'flagCat', 'event', 'codes', 'types', 'people', 'tickets', 'topics'])), JSON.stringify(Object.keys(e0)));

    // X4：Markdown 改走匯出格式的介面，排出來跟原本的 toMarkdown 一字不差
    const md = fmts.EXPORT_FORMATS.find(f => f.id === 'daybook-md');
    check('X4 daybook Markdown 的 write＝toMarkdown（含空的日子、待處理）', md.write(d), exp.toMarkdown(src));
    check('X4 沒有待處理也一樣', md.write(fmts.exportData({ ...src, todo: null })), exp.toMarkdown({ ...src, todo: null }));
    ok('X4 每個匯出格式都有 id、名稱、說明、副檔名（不含「.」）、write', fmts.EXPORT_FORMATS.every(f => f.id && f.label && f.hint && /^[a-z0-9]+$/i.test(f.extension) && typeof f.write === 'function'));
    check('X4 第一個是 daybook Markdown（下拉選單沒選過時的預設）', fmts.EXPORT_FORMATS.map(f => f.id), ['daybook-md', 'xlsx']);

    // XL1：Excel。zip 自己拆（只存不壓縮），CRC 用 node 的 zlib.crc32 驗，不拿 xlsx.js 自己的算法
    const unzip = bytes => {
      const b = Buffer.from(bytes), out = {};
      let at = 0;
      while (b.readUInt32LE(at) === 0x04034b50) {
        const method = b.readUInt16LE(at + 8), crc = b.readUInt32LE(at + 14), size = b.readUInt32LE(at + 18), nl = b.readUInt16LE(at + 26), xl = b.readUInt16LE(at + 28);
        const name = b.toString('utf8', at + 30, at + 30 + nl), data = b.subarray(at + 30 + nl + xl, at + 30 + nl + xl + size);
        out[name] = { method, crcOk: require('zlib').crc32(data) === crc, text: data.toString('utf8') };
        at += 30 + nl + xl + size;
      }
      const eocd = b.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
      return { files: out, count: eocd >= 0 ? b.readUInt16LE(eocd + 10) : -1, cdAt: eocd >= 0 ? b.readUInt32LE(eocd + 16) : -1, localEnd: at };
    };
    const unxml = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
    const cells = xml => Object.fromEntries([...xml.matchAll(/<c r="([A-Z]+\d+)"[^>]*>(?:<v>([^<]*)<\/v>|<is><t[^>]*>([^<]*)<\/t><\/is>)<\/c>/g)].map(m => [m[1], m[2] != null ? Number(m[2]) : unxml(m[3])]));
    const xl = fmts.EXPORT_FORMATS.find(f => f.id === 'xlsx');
    const ctl = fmts.exportData({ ...src, days: [{ date: '2026-01-21', text: '標題 <a> & "b"\n\t控制\u0001字元\n' }], todo: null });
    const z = unzip(xl.write(d));
    const names = ['[Content_Types].xml', '_rels/.rels', 'xl/workbook.xml', 'xl/_rels/workbook.xml.rels', 'xl/styles.xml', 'xl/worksheets/sheet1.xml', 'xl/worksheets/sheet2.xml'];
    check('XL1 zip：該有的檔都在、只存不壓縮、CRC 對、中央目錄筆數對、接在最後一個檔後面',
      [Object.keys(z.files).sort(), Object.values(z.files).every(f => f.method === 0 && f.crcOk), z.count, z.cdAt === z.localEnd], [names.slice().sort(), true, 7, true]);
    const c1 = cells(z.files['xl/worksheets/sheet1.xml'].text);
    check('XL1 工作紀錄：第一列欄名', ['A1', 'B1', 'C1', 'D1', 'E1', 'F1', 'G1', 'H1'].map(r => c1[r]), ['日期', '星期', '標題', '內容', '狀態', '標記', '事件', '代號']);
    check('XL1 一筆一列：日期是 Excel 的日期（2026-01-21＝46043）、星期、標題不含行尾標記、內容多行（更深一層兩個空白）、分類、事件編號是數字、代號',
      ['A2', 'B2', 'C2', 'D2', 'E2', 'F2', 'G2', 'H2'].map(r => c1[r]), [46043, '三', 'DMIN501021 銷退單 BUG', '參數未勾\n  子項目\n空白縮排', undefined, '等客戶', 3, 'DMIN501021']);
    check('XL1 狀態；空的日子不列；共用內容的標題放同一格', [c1.E3, c1.A4, c1.C4, c1.D4, c1.A5], ['待回覆', 46045, 'TX_A\nTX_B', '共用內容', undefined]);
    const sh1 = z.files['xl/worksheets/sheet1.xml'].text, sty = z.files['xl/styles.xml'].text;
    ok('XL1 日期那格套日期格式、內容那格自動換行；第一列凍結、可以篩選', sh1.includes('<c r="A2" s="3">') && sty.includes('<xf numFmtId="164"') && sty.includes('formatCode="yyyy-mm-dd"')
      && sh1.includes('<c r="D2" t="inlineStr" s="2">') && sty.includes('<alignment vertical="top" wrapText="1"/>') && sh1.includes('state="frozen"') && sh1.includes('<autoFilter ref="A1:H4"/>'));
    const c2 = cells(z.files['xl/worksheets/sheet2.xml'].text);
    check('XL1 待處理另一張：欄名、隱藏寫「是」、狀態', [['A1', 'B1', 'C1', 'D1'].map(r => c2[r]), c2.A2, c2.C2, c2.D2], [['標題', '內容', '狀態', '隱藏'], '週報', '待回覆', '是']);
    ok('XL1 工作表名稱照順序', /<sheet name="工作紀錄" sheetId="1" r:id="rId1"\/><sheet name="待處理" sheetId="2" r:id="rId2"\/>/.test(z.files['xl/workbook.xml'].text));
    const zc = unzip(xl.write(ctl));
    check('XL1 沒有待處理：只有一張工作表', [Object.keys(zc.files).includes('xl/worksheets/sheet2.xml'), (zc.files['xl/workbook.xml'].text.match(/<sheet /g) || []).length], [false, 1]);
    check('XL1 & < > " 照原字、XML 不能有的控制字元拿掉', [cells(zc.files['xl/worksheets/sheet1.xml'].text).C2, cells(zc.files['xl/worksheets/sheet1.xml'].text).D2], ['標題 <a> & "b"', '控制字元']);
    check('XL1 同樣的紀錄匯出兩次一個 byte 都不差', Buffer.from(xl.write(d)).equals(Buffer.from(xl.write(d))), true);

    // XL2：擴充回 { sheets }，用內建的 Excel 組（見 開發筆記 D086）——欄數不限、名稱有特殊字、一列可以比欄少
    const wide = Array.from({ length: 28 }, (_, i) => ['欄' + (i + 1), 8]);
    const zs = unzip(xl.fromSheets([
      { name: 'A&B "週" 它\'s', columns: wide, rows: [Array.from({ length: 28 }, (_, i) => i), [{ date: '2026-01-21' }, '短的一列', null, '']] },
      { name: '空的', columns: [['x', 5]], rows: [] },
    ]));
    const s1x = zs.files['xl/worksheets/sheet1.xml'].text, cs = cells(s1x), wb = zs.files['xl/workbook.xml'].text;
    check('XL2 28 欄：第 27、28 欄是 AA、AB；欄名、數字、日期、文字；空的格不寫；一列比欄少',
      [cs.Z1, cs.AA1, cs.AB1, cs.A2, cs.AB2, cs.A3, cs.B3, 'C3' in cs, 'D3' in cs, (s1x.match(/<col /g) || []).length], ['欄26', '欄27', '欄28', 0, 27, 46043, '短的一列', false, false, 28]);
    ok('XL2 篩選範圍到 AB、第一列粗體凍結、日期套日期格式', s1x.includes('<autoFilter ref="A1:AB3"/>') && s1x.includes('<c r="AA1" t="inlineStr" s="1">')
      && s1x.includes('state="frozen"') && s1x.includes('<c r="A3" s="3">'), s1x.slice(0, 300));
    ok('XL2 工作表名稱跳脫（& " 照原字、公式裡 \' 寫兩次）、沒有資料的工作表只有欄名',
      wb.includes('<sheet name="A&amp;B &quot;週&quot; 它\'s" sheetId="1"') && wb.includes("'A&amp;B &quot;週&quot; 它''s'!$A$1:$AB$3")
      && wb.includes("'空的'!$A$1:$A$1") && zs.files['xl/worksheets/sheet2.xml'].text.includes('<sheetData><row r="1"><c r="A1"'), wb);
    check('XL2 zip 一樣完整', [Object.values(zs.files).every(f => f.method === 0 && f.crcOk), zs.count], [true, 7]);
    const sh = (over, rows) => [{ name: 'S', columns: [['a', 5], ['b', 5]], rows: rows || [], ...over }];
    for (const [name, sheets, want] of [
      ['不是陣列', { name: 'S' }, 'sheets 要是陣列，至少一張工作表'],
      ['空陣列', [], 'sheets 要是陣列，至少一張工作表'],
      ['名稱有 /', sh({ name: '1/2' }), 'sheets 第 1 張工作表的 name "1/2" 不行'],
      ['名稱超過 31 字', sh({ name: 'x'.repeat(32) }), '要 1～31 個字'],
      ['名稱空的', sh({ name: '' }), 'sheets 第 1 張工作表的 name "" 不行'],
      ['名稱頭是 \'', sh({ name: "'S" }), "頭尾不能是 '"],
      ['名稱重複（大小寫不同）', [...sh({ name: 'Ab' }), ...sh({ name: 'aB' })], 'sheets 第 2 張工作表的 name「aB」跟前面重複'],
      ['沒有欄', sh({ columns: [] }), '工作表「S」的 columns 要是 [[欄名, 欄寬], …]'],
      ['欄寬不是數字', sh({ columns: [['a', '5']] }), '工作表「S」的 columns 要是'],
      ['欄寬 0', sh({ columns: [['a', 0]] }), '工作表「S」的 columns 要是'],
      ['rows 不是陣列', sh({ rows: 'x' }), '工作表「S」的 rows 要是陣列'],
      ['一列太多格', sh({}, [['1', '2', '3']]), '工作表「S」rows 的第 1 列要是陣列，最多 2 格'],
      ['一格是 true', sh({}, [['1'], [true]]), '工作表「S」rows 的第 2 列第 1 格是 true'],
      ['一格是 NaN', sh({}, [['1', NaN]]), '第 1 列第 2 格是 NaN'],
      ['一格是 {}', sh({}, [[{}]]), '第 1 列第 1 格是 {}'],
      ['不存在的日期', sh({}, [[{ date: '2026-02-30' }]]), '第 1 列第 1 格是 {"date":"2026-02-30"}'],
      ['一格是陣列', sh({}, [[['a']]]), '第 1 列第 1 格是 ["a"]'],
    ]) {
      let m = null;
      try { xl.fromSheets(sheets); } catch (e) { m = e.message; }
      ok('XL2 ' + name + ' → 丟錯', !!m && m.includes(want), m);
    }
  }

  /* ---------- 可攜版留下的解壓資料夾（見 開發筆記 D050）：只清認得出來、沒在用的 ---------- */
  {
    const { cleanPortableLeftovers } = require(path.join(ROOT, 'src/main/cleanup.js'));
    const temp = tmpDir();
    const ksuid = c => c.repeat(27);
    const make = (name, files) => {
      const d = path.join(temp, name);
      for (const f of files) { fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true }); fs.writeFileSync(path.join(d, f), 'x'); }
      return d;
    };
    const app = ['daybook.exe', 'resources/app.asar', 'locales/zh-TW.pak', 'LICENSE.electron.txt'];
    const left1 = make(ksuid('A'), app), left2 = make(ksuid('B'), app);
    const own = make(ksuid('C'), app);
    const busy = make(ksuid('D'), ['resources/app.asar', 'locales/zh-TW.pak']);
    const named = make('daybook-自己放的', app);
    const other = make(ksuid('E'), ['someapp.exe', 'resources/app.asar']);
    const noAsar = make(ksuid('F'), ['daybook.exe']);
    // 正在跑的：拿 Windows 的 PING.EXE 改名成 daybook.exe 跑起來（跑著的 exe 用寫入模式打不開）
    const busyExe = path.join(busy, 'daybook.exe');
    fs.copyFileSync(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'PING.EXE'), busyExe);
    const proc = require('child_process').spawn(busyExe, ['-n', '30', '127.0.0.1'], { stdio: 'ignore' });
    const t0 = Date.now();
    while (Date.now() - t0 < 5000) { try { fs.closeSync(fs.openSync(busyExe, 'r+')); } catch { break; } }   // 等它真的跑起來
    try {
      const removed = cleanPortableLeftovers(temp, own, fs);
      check('C1 刪掉的是那兩個殘留', removed.sort(), [ksuid('A'), ksuid('B')]);
      ok('C1 殘留整個資料夾都不見了', !fs.existsSync(left1) && !fs.existsSync(left2));
      ok('C1 正在跑的這一份（ownDir）不動', app.every(f => fs.existsSync(path.join(own, f))));
      ok('C1 有 daybook 正從那裡跑著的不動（一個檔都沒少）', ['daybook.exe', 'resources/app.asar', 'locales/zh-TW.pak'].every(f => fs.existsSync(path.join(busy, f))));
      ok('C1 名稱不是 27 碼英數的不動', app.every(f => fs.existsSync(path.join(named, f))));
      ok('C1 別的程式的解壓資料夾（沒有 daybook.exe）不動', fs.existsSync(path.join(other, 'someapp.exe')) && fs.existsSync(path.join(other, 'resources/app.asar')));
      ok('C1 沒有 resources\\app.asar 的不動', fs.existsSync(path.join(noAsar, 'daybook.exe')));
      check('C1 暫存區不存在：不出錯、什麼都不刪', cleanPortableLeftovers(path.join(temp, '沒有這個'), null, fs), []);
    } finally {
      proc.kill();
      const t1 = Date.now();
      while (Date.now() - t1 < 5000) { try { fs.closeSync(fs.openSync(busyExe, 'r+')); break; } catch { /* 等它結束 */ } }
    }
  }

  /* ---------- 視窗大小、位置、最大化（見 開發筆記 D082）：記的位置看不到就照預設 ---------- */
  {
    const { restore } = require(path.join(ROOT, 'src/main/window-state.js'));
    const areas = [{ x: 0, y: 0, width: 1920, height: 1040 }, { x: 1920, y: -200, width: 1280, height: 984 }];   // 主螢幕＋右邊一個比較高的
    const b = { x: 100, y: 80, width: 1000, height: 700 };
    const at = (x, y) => restore({ x, y, width: 1000, height: 700 }, areas).bounds;
    check('W1 在主螢幕：照記的開', restore({ ...b, maximized: false }, areas), { bounds: b, maximized: false });
    check('W1 最大化：照記的大小位置開、要放大', restore({ ...b, maximized: true }, areas), { bounds: b, maximized: true });
    check('W1 在第二個螢幕（y 是負的）：照記的開', at(2000, -150), { x: 2000, y: -150, width: 1000, height: 700 });
    check('W1 那個螢幕拔掉了：照預設；最大化照記的', restore({ x: 3500, y: 100, width: 800, height: 600, maximized: true }, areas), { bounds: null, maximized: true });
    check('W1 大半在左邊外面、標題列還露 100 寬：照記的；露 99 寬：照預設', [!!at(-900, 80), at(-901, 80)], [true, null]);
    check('W1 貼齊上緣（邊框算進去，y 是 -7）：照記的', !!at(-7, -7), true);
    check('W1 標題列露一半在螢幕底下：照記的；不到一半：照預設', [!!at(100, 1025), at(100, 1026)], [true, null]);
    check('W1 標題列在螢幕上面外面：照預設', at(100, -300), null);
    check('W1 沒記過、不是物件、少欄位、不是數字、寬是 0：照預設、不放大',
      [undefined, 'x', { x: 1, y: 1, width: 500 }, { x: '1', y: 1, width: 500, height: 400 }, { x: 1, y: 1, width: 0, height: 400, maximized: 'true' }].map(s => restore(s, areas)),
      Array(5).fill({ bounds: null, maximized: false }));
  }

  /* ---------- 匯入層 ---------- */
  /* 畫面上的匯入要寫哪些（見 開發筆記 D044）：內建只剩 daybook Markdown（D084），用它測；擴充見 M2 */
  {
    const none = () => false;
    const md = exp.toMarkdown({ title: 'T', days: [{ date: '2026-01-05', text: 'A ^2\n\tx\n' }, { date: '2026-01-06', text: 'B\n' }], todo: '週報\n' });
    const p0 = await impUI.planImport('﻿' + md, none);
    check('M1 開頭的 BOM 不算內容：認成 daybook Markdown、每天和待處理都拆出來', [p0.format, p0.write.map(d => d.date), p0.todo, p0.todoExisting],
      ['daybook Markdown', ['2026-01-05', '2026-01-06'], '週報\n', false]);
    const p4 = await impUI.planImport('﻿' + md, rel => rel === dayPath('2026-01-05') || rel === TODO_FILE);
    check('M1 資料夾裡已經有的日子分出來（加進去還是略過由畫面問，D063）、待辦.md 已經有內容標出來，待處理照樣拆出來（加進去要用）',
      [p4.format, p4.write, p4.existing.map(d => d.date), p4.todo, p4.todoExisting],
      ['daybook Markdown', [{ date: '2026-01-06', text: 'B\n' }], ['2026-01-05'], '週報\n', true]);
    const p3 = await impUI.planImport(exp.toMarkdown({ title: 'T', days: [{ date: '2026-01-05', text: 'A\n' }], todo: '' }), rel => rel === TODO_FILE);
    check('M1 沒有待處理：待辦.md 有內容也不標', [p3.todo, p3.todoExisting], [null, false]);
    ok('M1 認不出格式 → 報錯', !!(await rejects(() => impUI.planImport('隨便寫的\n', none))));
  }
  /* 「加進去」：一筆一筆比，一模一樣的不再加（見 開發筆記 D063） */
  {
    const merge = impUI.mergeEntries;
    // 匯入的那天拆成 4 筆，第 3 筆是 FN_Cancel… 標題＋內容（第 3、4 行）；資料夾裡那天也有一模一樣的這筆
    const s15 = ['VTX7221 進項發票建立作業 明細頁面，當單據已結案、或已列印過、或有附件時，將「數量」「單價」灰階。',
      '更新3.2.SP2的PrintBridge', 'FN_CancelOrderMailSend FN_CancelQuote_BMailSend', '\t通知設定調整過 測過正常', 'Q1新人教育訓練測驗'];
    const have15 = 'DMIN501021 銷退單 BUG\n\t參數未勾自動通知\n' + s15.slice(2, 4).join('\n') + '\n';
    check('M4 前提：兩邊各自拆出來的筆', [parseDay(s15.join('\n')).length, parseDay(have15).length], [4, 2]);
    const r1 = merge(have15, s15.join('\n') + '\n', '2026-01-15');
    check('M4 一模一樣的那筆不加，其他照順序接在最後面', r1, { text: have15 + [s15[0], s15[1], s15[4]].join('\n') + '\n', added: 3, dup: 1 });
    check('M4 再加一次：一筆都不加、文字不變', merge(r1.text, s15.join('\n') + '\n', '2026-01-15'), { text: r1.text, added: 0, dup: 4 });
    const spaced = 'DMIN501021 銷退單 BUG  \n\tx \n';
    check('M4 行尾的空白不算', merge(spaced, 'DMIN501021 銷退單 BUG\n\tx\n', 'd'), { text: spaced, added: 0, dup: 1 });
    check('M4 同樣的兩筆、資料夾裡只有一筆：加一筆', merge('Q1新人教育訓練測驗\n', 'Q1新人教育訓練測驗\nQ1新人教育訓練測驗\n', 'd'),
      { text: 'Q1新人教育訓練測驗\nQ1新人教育訓練測驗\n', added: 1, dup: 1 });
    // 前一筆只有光頭標題、要加的是光頭標題＋內容：直接接會變成共用內容（D009），要隔一行空行
    ok('M4 前提：光頭標題直接接光頭標題＋內容，會拆成一筆', parseDay('DMIN501020 銷貨單\nDMIN501021 銷退單\n\t權限說明\n').length === 1);
    check('M4 前一筆只有光頭標題：隔一行空行，還是各自一筆', merge('DMIN501020 銷貨單\n', 'DMIN501021 銷退單\n\t權限說明\n', 'd').text, 'DMIN501020 銷貨單\n\nDMIN501021 銷退單\n\t權限說明\n');
    check('M4 前一筆不是光頭（有 BUG 類型字）：不隔空行', merge('eEXP4050 其他費用申請 BUG\n', 'DMIN501021 銷退單\n\t權限說明\n', 'd').text, 'eEXP4050 其他費用申請 BUG\nDMIN501021 銷退單\n\t權限說明\n');
    let nh = null;
    try { merge('A程式 BUG\n\tx\n', '\t沒有標題的內容\nB\n', '2026-01-05'); } catch (e) { nh = e.message; }
    ok('M4 開頭的內容沒有標題：接在後面會變成上一筆的內容 → 報錯，寫是哪一天', (nh || '').includes('2026-01-05 加不進去') && nh.includes('沒有標題的內容'), nh);
    check('M4 資料夾裡是空的：照原樣寫', merge('', 'A\n\tx\n', 'd'), { text: 'A\n\tx\n', added: 1, dup: 0 });
  }
  /* 匯入格式的外部擴充（見 開發筆記 D055） */
  {
    const extMod = require(path.join(ROOT, 'src/main/extensions.js'));
    const EXAMPLE = path.join(ROOT, 'examples', 'extensions', 'daybook-example-dated');
    const exPkg = JSON.parse(fs.readFileSync(path.join(EXAMPLE, 'package.json'), 'utf8'));   // 範例的版本、格式照它的 package.json
    const appV = require(path.join(ROOT, 'package.json')).version;
    const none = () => false;
    // 擴充程序：正式是 Electron 的 utilityProcess，這裡用 child_process.fork 開同一支 ext-host.js，包成 utilityProcess 的樣子
    const forkHost = () => {
      const c = require('child_process').fork(path.join(ROOT, 'src/main/ext-host.js'), [], { stdio: ['ignore', 'ignore', 'ignore', 'ipc'] });
      children.push(c);
      return { postMessage: m => c.send(m), on: (e, fn) => c.on(e, fn), kill: () => c.kill() };
    };

    check('K1 engines ^X.Y.Z：第一碼一樣、不比它舊才相容',
      [['^1.10.0', '1.10.0'], ['^1.10.0', '1.12.3'], ['^1.10.0', '2.0.0'], ['^1.10.0', '1.9.9'], ['^1.10.2', '1.10.1'], ['^2.0.0', '1.10.0']].map(([r, v]) => extMod.compatible(r, v)),
      [true, true, false, false, false, false]);

    // K2：讀擴充資料夾——每種壞法都造一個
    const root = tmpDir();
    const mkExt = (folder, pkg, code = '') => {
      const d = path.join(root, folder);
      fs.mkdirSync(d);
      const p = { name: folder, version: '1.0.0', main: 'index.js', engines: { daybook: '^' + appV },
        contributes: { importFormats: [{ id: 'f', label: folder, hint: '說明', extensions: ['txt'] }] }, ...pkg };
      for (const k of Object.keys(p)) if (p[k] === null) delete p[k];
      fs.writeFileSync(path.join(d, 'package.json'), JSON.stringify(p));
      if (code != null) fs.writeFileSync(path.join(d, 'index.js'), code);
    };
    fs.cpSync(EXAMPLE, path.join(root, 'a-example'), { recursive: true });
    mkExt('b-new', { engines: { daybook: `^${Number(appV.split('.')[0]) + 1}.0.0` } });
    fs.mkdirSync(path.join(root, 'c-badjson'));
    fs.writeFileSync(path.join(root, 'c-badjson', 'package.json'), '{ name: ');
    fs.mkdirSync(path.join(root, 'd-nopkg'));
    mkExt('e-nofile', {}, null);
    mkExt('f-dup', { name: 'daybook-example-dated' });
    mkExt('g-noformats', { contributes: null });
    mkExt('h-range', { engines: { daybook: '>=1.0.0' } });
    mkExt('i-bom', {});
    fs.writeFileSync(path.join(root, 'i-bom', 'package.json'), '﻿' + fs.readFileSync(path.join(root, 'i-bom', 'package.json'), 'utf8'));
    mkExt('j-badfmt', { contributes: { importFormats: [{ id: 'f', label: 'x', extensions: ['txt'] }] } });
    // 匯出格式（D078）：副檔名帶「.」、只有匯出、匯出的 id 重複
    mkExt('k-badout', { contributes: { exportFormats: [{ id: 'f', label: 'x', hint: 'h', extension: '.csv' }] } });
    mkExt('l-outonly', { contributes: { exportFormats: [{ id: 'f', label: '只匯出', hint: 'h', extension: 'csv' }] } });
    mkExt('m-outdup', { contributes: { exportFormats: [{ id: 'f', label: 'x', hint: 'h', extension: 'csv' }, { id: 'f', label: 'y', hint: 'h', extension: 'txt' }] } });
    fs.writeFileSync(path.join(root, '不是資料夾.txt'), 'x');
    const s0 = extMod.scan(root, appV, {});
    const st = (list, folder) => { const x = list.find(e => e.folder === folder); return x ? [x.state, x.reason] : null; };
    check('K2 照資料夾名稱排，檔案不算', s0.map(x => x.folder),
      ['a-example', 'b-new', 'c-badjson', 'd-nopkg', 'e-nofile', 'f-dup', 'g-noformats', 'h-range', 'i-bom', 'j-badfmt', 'k-badout', 'l-outonly', 'm-outdup']);
    const ex = s0[0];
    check('K2 範例：未啟用；名稱、版本、匯入和匯出格式、程式檔照 package.json',
      [ex.state, ex.reason, ex.name, ex.displayName, ex.version, ex.formats, ex.exportFormats, ex.file],
      ['disabled', '', 'daybook-example-dated', '範例：日期分隔純文字', exPkg.version,
        [{ id: 'dated-txt', label: '日期分隔純文字', hint: '一行 === 2026-10-27 === 隔開每一天', extensions: ['txt'] }],
        [{ id: 'dated-txt', label: '日期分隔純文字', hint: '一行 === 2026-10-27 === 隔開每一天，可以再匯回來', extension: 'txt' }], path.join(root, 'a-example', 'index.js')]);
    ok('K2 版本不合：寫要哪一版、現在哪一版', st(s0, 'b-new')[0] === 'incompatible' && st(s0, 'b-new')[1].includes(appV), JSON.stringify(st(s0, 'b-new')));
    check('K2 壞掉的：每一種寫原因',
      ['c-badjson', 'd-nopkg', 'e-nofile', 'f-dup', 'g-noformats', 'h-range', 'j-badfmt', 'k-badout', 'm-outdup'].map(f => st(s0, f)),
      [['broken', 'package.json 不是正確的 JSON'], ['broken', '沒有 package.json'], ['broken', '找不到程式檔 index.js'],
        ['broken', 'name 跟資料夾「a-example」的擴充重複'], ['broken', 'package.json 的 contributes 沒有列格式：要有 importFormats（匯入）或 exportFormats（匯出）'],
        ['broken', 'package.json 的 engines.daybook 要寫成 ^版本號，例如 ^1.10.0'], ['broken', 'contributes.importFormats 每一種格式都要有 id、label、hint、extensions'],
        ['broken', 'contributes.exportFormats 每一種格式都要有 id、label、hint、extension（副檔名，只寫英文、數字，不含「.」）'], ['broken', 'contributes.exportFormats 的 id 重複']]);
    check('K2 package.json 開頭有 BOM 也讀得到', st(s0, 'i-bom'), ['disabled', '']);
    const lo = s0.find(x => x.folder === 'l-outonly');
    check('K2 只有匯出格式也是好的擴充：未啟用、沒有匯入格式', [lo.state, lo.formats, lo.exportFormats], ['disabled', [], [{ id: 'f', label: '只匯出', hint: 'h', extension: 'csv' }]]);
    const s1 = extMod.scan(root, appV, { 'daybook-example-dated': exPkg.version });
    check('K2 啟用過、版本一樣：已啟用', st(s1, 'a-example'), ['enabled', '']);
    const s2 = extMod.scan(root, appV, { 'daybook-example-dated': '0.9.0' });
    check('K2 改版了：變回未啟用、寫要再啟用一次', st(s2, 'a-example'), ['disabled', '改版了（啟用的是 0.9.0），要再啟用一次']);
    check('K2 資料夾還沒有：空的', extMod.scan(path.join(root, '沒有'), appV, {}), []);
    check('K2 enabledFormats：只列已啟用的，帶擴充名稱、程式檔', extMod.enabledFormats(s1).map(f => [f.id, f.label, f.ext, f.file]),
      [['dated-txt', '日期分隔純文字', '範例：日期分隔純文字', path.join(root, 'a-example', 'index.js')]]);
    const s3 = extMod.scan(root, appV, { 'daybook-example-dated': exPkg.version, 'l-outonly': '1.0.0' });
    check('K2 enabledExportFormats：只列已啟用的匯出格式，key 是「擴充名稱/格式 id」；只有匯出的不進匯入的清單（D078）',
      [extMod.enabledExportFormats(s3).map(f => [f.key, f.id, f.label, f.extension, f.ext, f.file]), extMod.enabledFormats(s3).map(f => f.ext)],
      [[['daybook-example-dated/dated-txt', 'dated-txt', '日期分隔純文字', 'txt', '範例：日期分隔純文字', path.join(root, 'a-example', 'index.js')],
        ['l-outonly/f', 'f', '只匯出', 'csv', 'l-outonly', path.join(root, 'l-outonly', 'index.js')]], ['範例：日期分隔純文字']]);
    check('K2 enabledExportFormats：都沒啟用是空的', extMod.enabledExportFormats(s0), []);

    // K3：擴充拆出來的結果要先檢查
    const cp = impUI.checkParsed;
    const msg = fn => { try { fn(); return ''; } catch (e) { return e.message; } };
    check('K3 換行一律 \\n、有字的結尾補 \\n、空的不補',
      cp({ days: [{ date: '2026-01-05', text: 'A\r\n\tx' }, { date: '2026-01-06', text: '' }], todo: 'T\rU' }),
      { days: [{ date: '2026-01-05', text: 'A\n\tx\n' }, { date: '2026-01-06', text: '' }], todo: 'T\nU\n' });
    check('K3 todo 沒給、空字串都是 null', [cp({ days: [] }).todo, cp({ days: [], todo: '' }).todo], [null, null]);
    for (const [name, r, want] of [
      ['不是物件', null, '{ days'], ['days 不是陣列', { days: 'x' }, '{ days'],
      ['日期格式不對', { days: [{ date: '2026-1-5', text: '' }] }, '第 1 天的日期 "2026-1-5"'],
      ['不存在的日期', { days: [{ date: '2026-02-30', text: '' }] }, '"2026-02-30"'],
      ['日期不是字串', { days: [{ date: 20260105, text: '' }] }, '20260105'],
      ['同一天兩次', { days: [{ date: '2026-01-05', text: '' }, { date: '2026-01-05', text: '' }] }, '2026-01-05 出現兩次'],
      ['內容不是文字', { days: [{ date: '2026-01-05', text: 1 }] }, '2026-01-05 的內容不是文字'],
      ['todo 不是文字', { days: [], todo: 1 }, 'todo 要是文字'],
    ]) ok('K3 ' + name + ' → 報錯', msg(() => cp(r)).includes(want), msg(() => cp(r)));

    // F2：認格式加上擴充的格式（detect 已經在獨立程序跑過，結果放 hit）
    const e1 = { label: '日期分隔純文字', hint: 'H', extensions: ['txt'], ext: '範例' };
    check('F2 只有擴充認得：用擴充的格式', fmts.pickFormat('隨便\n', [{ ...e1, hit: true }]).ext, '範例');
    const unk = (() => { try { fmts.pickFormat('隨便\n', [{ ...e1, hit: false }]); return null; } catch (e) { return e; } })();
    ok('F2 都不認得：列出的格式有擴充的（寫是哪個擴充），錯誤帶 unknownFormat',
      unk && unk.unknownFormat === true && unk.message.includes('日期分隔純文字（擴充「範例」，H）') && unk.message.includes('daybook Markdown'), unk && unk.message);
    const mdT = '# T\n## 2026-01-05\n### A\n';
    const both = msg(() => fmts.pickFormat(mdT, [{ ...e1, hit: true }]));
    ok('F2 內建和擴充都認得：報錯不猜，寫是哪個擴充、可以到「格式」頁停用（D078 改名）', both.includes('分不出') && both.includes('「日期分隔純文字」（擴充「範例」）')
      && both.includes('齒輪「設定」的「格式」停用擴充') && !both.includes('說明'), both);   // 「格式」搬進齒輪「設定」（D092）
    const bothE = (() => { try { fmts.pickFormat(mdT, [{ ...e1, hit: true }]); return null; } catch (e) { return e; } })();
    check('F2 兩種以上都認得：錯誤帶認得的那幾種（畫面上的匯入拿來問用哪一種，D058）', bothE && bothE.candidates.map(f => f.label), ['daybook Markdown', '日期分隔純文字']);

    // K4：擴充程序（ext-host.js）——真的開一個子程序跑
    const hostRoot = tmpDir();
    const fmt = (ext, code) => {
      const file = path.join(hostRoot, ext + '.js');
      fs.writeFileSync(file, code);
      return { id: 'f', label: ext, hint: 'h', extensions: ['txt'], ext, file };
    };
    const good = fmt('好的', "module.exports = { formats: { f: { detect: t => t.includes('好'), parse: t => ({ days: [{ date: '2026-01-05', text: t }], todo: null }) } } };");
    const zero = fmt('回傳零', 'module.exports = { formats: { f: { detect: () => 0, parse: () => null } } };');
    let h = extMod.startHost(forkHost, [good, zero], 5000);
    check('K4 detect：每一種認不認得（回傳不是 true/false 也轉成 true/false）', await h.detect('好'), [true, false]);
    check('K4 parse：同一個程序接著拆', await h.parse(good, '好'), { days: [{ date: '2026-01-05', text: '好' }], todo: null });
    h.kill();
    const fails = [
      ['detect 丟錯', fmt('會丟錯', "module.exports = { formats: { f: { detect: () => { throw new Error('壞了'); }, parse: () => null } } };"), ['擴充「會丟錯」出錯：壞了']],
      ['程式檔語法錯', fmt('語法錯', 'module.exports = {'), ['擴充「語法錯」出錯']],
      ['程式檔沒給 detect / parse', fmt('沒給函式', 'module.exports = { formats: {} };'), ['擴充「沒給函式」出錯：程式檔沒有給格式「f」的 detect 和 parse']],
      ['自己結束程序', fmt('自己結束', 'module.exports = { formats: { f: { detect: () => process.exit(3), parse: () => null } } };'), ['擴充「自己結束」讓擴充程序結束了（exit 3）']],
    ];
    for (const [name, f, wants] of fails) {
      h = extMod.startHost(forkHost, [good, f], 5000);
      const m = await rejects(() => h.detect('x'));
      h.kill();
      ok('K4 ' + name + '：報錯、寫是哪個擴充', !!m && wants.every(w => m.includes(w)), m);
    }
    const slow = fmt('卡住', 'module.exports = { formats: { f: { detect: () => { for (;;) {} }, parse: () => null } } };');
    h = extMod.startHost(forkHost, [good, slow], 800);
    const t0 = Date.now();
    const ms = await rejects(() => h.detect('x'));
    ok('K4 卡住：超過時間就停掉，寫是哪個擴充', ms === '擴充「卡住」跑太久（超過 0.8 秒），已經停掉' && Date.now() - t0 < 3000, `${ms}（${Date.now() - t0}ms）`);
    const stuck = children[children.length - 1];
    ok('K4 卡住：子程序真的被關掉', await new Promise(r => {
      if (stuck.exitCode != null || stuck.signalCode != null) return r(true);
      stuck.once('exit', () => r(true));
      setTimeout(() => r(false), 2000);
    }));

    // K5：擴充程序的匯出（write，D078）——文字照回、位元組轉回 Buffer、回錯的東西報錯
    const outFmt = (ext, code) => ({ ...fmt(ext, code), extension: 'txt' });
    const echo = outFmt('回資料', 'module.exports = { formats: { f: { write: d => JSON.stringify(d) } } };');
    const u8 = outFmt('回位元組', 'module.exports = { formats: { f: { write: () => new Uint8Array([0, 255, 80, 75]) } } };');
    const ab = outFmt('回 ArrayBuffer', 'module.exports = { formats: { f: { write: () => new Uint8Array([1, 2, 3]).buffer } } };');
    const kData = { title: 'T', days: [{ date: '2026-01-05', entries: [] }], todo: null };
    h = extMod.startHost(forkHost, [echo], 5000);
    check('K5 write 拿到的就是主程序給的資料、回的文字照傳', await h.write(echo, kData), JSON.stringify(kData));
    h.kill();
    h = extMod.startHost(forkHost, [u8, ab], 5000);
    const bu = await h.write(u8, kData), ba = await h.write(ab, kData);
    h.kill();
    check('K5 回 Uint8Array、ArrayBuffer：拿到一樣的位元組（Buffer）', [Buffer.isBuffer(bu), [...bu], Buffer.isBuffer(ba), [...ba]], [true, [0, 255, 80, 75], true, [1, 2, 3]]);
    // 回 { sheets }：擴充程序用內建的 Excel 組成 xlsx（D086），跟主程序直接組的一個 byte 都不差
    const kSheets = [{ name: '紀錄', columns: [['日期', 11], ['標題', 30]], rows: [[{ date: '2026-01-05' }, 'T']] }];
    const sx = outFmt('回表格', `module.exports = { formats: { f: { write: () => ({ sheets: ${JSON.stringify(kSheets)} }) } } };`);
    h = extMod.startHost(forkHost, [sx], 5000);
    const bx = await h.write(sx, kData);
    h.kill();
    check('K5 回 { sheets }：拿到內建 Excel 組的 xlsx（Buffer）', [Buffer.isBuffer(bx), bx.equals(Buffer.from(fmts.EXPORT_FORMATS.find(f => f.id === 'xlsx').fromSheets(kSheets)))], [true, true]);
    for (const [name, f, want] of [
      ['回數字', outFmt('回數字', 'module.exports = { formats: { f: { write: () => 5 } } };'), '擴充「回數字」出錯：write 要回文字（字串）、Uint8Array 或 { sheets }（Excel），回的是 number'],
      ['回 null', outFmt('回空', 'module.exports = { formats: { f: { write: () => null } } };'), '擴充「回空」出錯：write 要回文字（字串）、Uint8Array 或 { sheets }（Excel），回的是 null'],
      ['回的 sheets 不對', outFmt('表格不對', "module.exports = { formats: { f: { write: () => ({ sheets: [{ name: 'a', columns: [['x', 5]], rows: [[true]] }] }) } } };"),
        '擴充「表格不對」出錯：sheets 工作表「a」rows 的第 1 列第 1 格是 true：一格只能是文字、數字、{ date: "YYYY-MM-DD" }（要是真的日期）、null 或 ""'],
      ['沒給 write', outFmt('沒給', 'module.exports = { formats: { f: { detect: () => true, parse: () => null } } };'), '擴充「沒給」出錯：程式檔沒有給格式「f」的 write'],
      ['write 丟錯', outFmt('丟錯', "module.exports = { formats: { f: { write: () => { throw new Error('欄位不對'); } } } };"), '擴充「丟錯」出錯：欄位不對'],
    ]) {
      h = extMod.startHost(forkHost, [f], 5000);
      const m = await rejects(() => h.write(f, kData));
      h.kill();
      check('K5 ' + name + '：報錯、寫是哪個擴充', m, want);
    }
    const slowOut = outFmt('匯出卡住', 'module.exports = { formats: { f: { write: () => { for (;;) {} } } } };');
    h = extMod.startHost(forkHost, [slowOut], 800);
    check('K5 匯出卡住：超過時間就停掉', await rejects(() => h.write(slowOut, kData)), '擴充「匯出卡住」跑太久（超過 0.8 秒），已經停掉');

    // M5：範例的匯出（真的開擴充程序）：匯出再用範例自己的 parse 匯回，每天、待處理的原文一樣
    const exOut = extMod.enabledExportFormats(s1)[0];
    const exData = fmts.exportData({ title: 'T', from: '2026-03-02', to: '2026-03-03', all: true,
      days: [{ date: '2026-03-02', text: 'A\n\tx\n\t\ty\n' }, { date: '2026-03-03', text: 'B [待回覆]\nC\n\t->z\n' }], todo: '週報\n\t->10/28 還沒\n' });
    h = extMod.startHost(forkHost, [exOut], 5000);
    const exTxt = await h.write(exOut, exData);
    h.kill();
    const exBack = require(path.join(EXAMPLE, 'index.js')).formats['dated-txt'].parse(exTxt);
    check('M5 範例匯出再匯回：每天、待處理的原文一樣', exBack, { days: exData.days.map(x => ({ date: x.date, text: x.text })), todo: exData.todo.text });
    check('M5 範例匯出的開頭是「=== 日期 ===」', exTxt.split('\n')[0], '=== 2026-03-02 ===');

    // M2：畫面上的匯入加上擴充——真的開擴充程序跑範例
    const exFormats = extMod.enabledFormats(s1);
    const sampleTxt = fs.readFileSync(path.join(EXAMPLE, 'sample.txt'), 'utf8');
    const want = require(path.join(EXAMPLE, 'index.js')).formats['dated-txt'].parse(sampleTxt);
    ok('M2 前提：範例拆出來至少兩天、有待處理', want.days.length >= 2 && !!want.todo, JSON.stringify(want));
    h = extMod.startHost(forkHost, exFormats, 5000);
    const pe = await impUI.planImport(sampleTxt, rel => rel === dayPath(want.days[1].date), h);
    h.kill();
    check('M2 範例擴充：認成它的格式，名稱帶擴充', pe.format, '日期分隔純文字，擴充「範例：日期分隔純文字」');
    check('M2 範例擴充：照它拆的寫、已經有的日子分出來', [pe.write, pe.existing.map(d => d.date), pe.todo],
      [want.days.filter((_, i) => i !== 1), [want.days[1].date], want.todo]);
    h = extMod.startHost(forkHost, exFormats, 5000);
    check('M2 有啟用擴充時，內建格式照樣認得', (await impUI.planImport('# T\n## 2026-01-05\n### A\n', none, h)).format, 'daybook Markdown');
    h.kill();
    const badOut = fmt('亂回', "module.exports = { formats: { f: { detect: () => true, parse: () => ({ days: [{ date: '2026-13-01', text: 'x' }] }) } } };");
    h = extMod.startHost(forkHost, [badOut], 5000);
    const mb = await rejects(() => impUI.planImport('x', none, h));
    h.kill();
    ok('M2 擴充回傳的日期不對 → 報錯（整批不寫）', (mb || '').includes('擴充拆出來的資料不對') && mb.includes('2026-13-01'), mb);

    // M3：兩種以上格式都認得 → 問 choose 用哪一種（見 開發筆記 D058）。「雙胞胎」跟範例一樣認 === 那一行
    const twin = fmt('雙胞胎', "module.exports = { formats: { f: { detect: t => t.includes('==='), parse: () => ({ days: [{ date: '2026-02-01', text: '雙胞胎\\n' }], todo: null }) } } };");
    let asked = null;
    h = extMod.startHost(forkHost, [...exFormats, twin], 5000);
    const pc = await impUI.planImport(sampleTxt, none, h, async c => { asked = c.map(f => f.ext); return c.find(f => f.ext === '雙胞胎'); }).catch(e => ({ error: e.message }));
    const pn = await impUI.planImport(sampleTxt, none, h, async () => null).catch(e => ({ error: e.message }));
    const pr = await rejects(() => impUI.planImport(sampleTxt, none, h));
    h.kill();
    check('M3 兩種以上都認得：問用哪一種（列出認得的那幾種），照選的拆', [asked, pc && pc.format, pc && pc.days],
      [['範例：日期分隔純文字', '雙胞胎'], '雙胞胎，擴充「雙胞胎」', [{ date: '2026-02-01', text: '雙胞胎\n' }]]);
    check('M3 選格式時取消 → 回 null', pn, null);
    ok('M3 沒給 choose → 照舊報錯', (pr || '').includes('分不出'), pr);

    /* PG1：擴充頁的擴充的 package.json（見 開發筆記 D219、D221、D222）——contributes.pages（id、label、page、icon）、engines.daybookPage，每種壞法都造一個。
       擴充頁的擴充放自己的資料夾、pages.js 讀（D222），跟格式擴充（extensions.js）分開 */
    {
      const pagesMod = require(path.join(ROOT, 'src/main/pages.js'));
      const pgRoot = tmpDir();
      const mkPage = (folder, pkg = {}, files = ['p.html']) => {
        const d = path.join(pgRoot, folder);
        fs.mkdirSync(d);
        fs.writeFileSync(path.join(d, 'package.json'), JSON.stringify({ name: folder, version: '1.0.0', engines: { daybook: '^' + appV, daybookPage: 1 },
          contributes: { pages: [{ id: 'main', label: folder + ' 頁', page: 'p.html' }] }, ...pkg }));
        fs.writeFileSync(path.join(d, 'index.js'), '');
        for (const f of files) { fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true }); fs.writeFileSync(path.join(d, f), ''); }
      };
      const pg = (id, more = {}) => ({ id, label: '頁' + id, page: 'p.html', ...more });
      const fmt = { id: 'f', label: '格式', hint: 'h', extensions: ['txt'] };
      mkPage('a-page');
      mkPage('b-paths', { contributes: { pages: [pg('p-1', { page: 'ui\\one.html', icon: './ui/one.svg' }), pg('p-2')] } }, ['p.html', 'ui/one.html', 'ui/one.svg']);
      mkPage('c-name', { name: 'C_Page' });
      mkPage('d-noapi', { engines: { daybook: '^' + appV } });
      mkPage('e-badid', { contributes: { pages: [pg('Main')] } });
      mkPage('f-dupid', { contributes: { pages: [pg('a'), pg('a')] } });
      mkPage('g-nolabel', { contributes: { pages: [{ id: 'a', page: 'p.html' }] } });
      mkPage('h-newapi', { engines: { daybook: '^' + appV, daybookPage: 99 } });
      // D222：一個擴充只能是其中一種——寫了匯入、匯出格式（另外有 pages 也一樣）算壞掉；沒有 pages 也是壞掉
      mkPage('i-both', { contributes: { pages: [pg('a')], importFormats: [fmt] } });
      mkPage('i-export', { contributes: { exportFormats: [{ id: 'o', label: '出', hint: 'h', extension: 'txt' }] } });
      mkPage('i-nopages', { contributes: {} });
      // D221：page、icon 的路徑——沒寫、跑出資料夾、絕對路徑、daybook 留著的 _daybook/、不是 .html／.svg、檔案不在
      for (const [folder, more] of [['j-nopage', { page: undefined }], ['k-up', { page: '../p.html' }], ['l-abs', { page: 'C:\\x\\p.html' }],
        ['m-reserved', { page: '_daybook/p.html' }], ['n-notsvg', { icon: 'i.png' }], ['o-nohtml', { page: 'p.txt' }]]) mkPage(folder, { contributes: { pages: [pg('a', more)] } });
      mkPage('p-missing', { contributes: { pages: [pg('a', { page: 'nope.html' })] } });
      mkPage('q-noicon', { contributes: { pages: [pg('a', { icon: 'i.svg' })] } });
      const ps = pagesMod.scan(pgRoot, appV, {});
      const pick = (folder, ...keys) => { const x = ps.find(e => e.folder === folder); return keys.map(k => x[k]); };
      check('PG1 好的擴充頁擴充：未啟用；pages（沒寫 icon 是 null）、介面版本照 package.json', pick('a-page', 'state', 'reason', 'pages', 'pageApi'),
        ['disabled', '', [{ id: 'main', label: 'a-page 頁', page: 'p.html', icon: null }], 1]);
      check('PG1 路徑的 \\、./ 整理成 / 隔開', pick('b-paths', 'state', 'pages'),
        ['disabled', [{ id: 'p-1', label: '頁p-1', page: 'ui/one.html', icon: 'ui/one.svg' }, { id: 'p-2', label: '頁p-2', page: 'p.html', icon: null }]]);
      const mixErr = '擴充頁的擴充不能有 importFormats、exportFormats：匯入、匯出格式的擴充放 extensions 資料夾，在「格式」頁管理';
      check('PG1 一個擴充只能是其中一種（D222）：寫了匯入格式（有 pages 也一樣）、匯出格式都是壞掉；沒有 pages 也是壞掉',
        ['i-both', 'i-export', 'i-nopages'].map(f => pick(f, 'state', 'reason')),
        [['broken', mixErr], ['broken', mixErr], ['broken', 'package.json 的 contributes 沒有 pages（擴充頁）']]);
      check('PG1 擴充頁的擴充放到格式擴充的資料夾（extensions.js 讀）：照 1.101.1 的錯（D222：格式那邊不認擴充頁）',
        extMod.scan(pgRoot, appV, {}).find(e => e.folder === 'a-page').reason, 'package.json 的 contributes 沒有列格式：要有 importFormats（匯入）或 exportFormats（匯出）');
      check('PG1 壞掉的：每一種寫原因', ['c-name', 'd-noapi', 'e-badid', 'f-dupid', 'g-nolabel'].map(f => pick(f, 'state', 'reason')),
        [['broken', 'package.json 的 name 只能用英文小寫、數字、-'],
          ['broken', 'package.json 要寫 engines.daybookPage（擴充頁介面的版本，整數，例如 1）'],
          ['broken', 'contributes.pages 每一頁都要有 id（英文小寫、數字、-）、label'], ['broken', 'contributes.pages 的 id 重複'],
          ['broken', 'contributes.pages 每一頁都要有 id（英文小寫、數字、-）、label']]);
      const pathErr = 'contributes.pages 每一頁都要有 page（擴充資料夾裡的 .html，相對路徑）；icon 可省，寫了要是擴充資料夾裡的 .svg';
      check('PG1 page、icon 的路徑不對：沒寫、..、絕對路徑、_daybook/、icon 不是 .svg、page 不是 .html 都是壞掉',
        ['j-nopage', 'k-up', 'l-abs', 'm-reserved', 'n-notsvg', 'o-nohtml'].map(f => pick(f, 'state', 'reason')), Array(6).fill(['broken', pathErr]));
      check('PG1 page、icon 寫的檔不在：壞掉，寫哪個檔', ['p-missing', 'q-noicon'].map(f => pick(f, 'state', 'reason')),
        [['broken', '找不到擴充頁的檔 nope.html'], ['broken', '找不到擴充頁的檔 i.svg']]);
      check('PG1 擴充頁介面的版本不認得：版本不合，寫要哪一版、這版認得哪一版', pick('h-newapi', 'state', 'reason'),
        ['incompatible', `要擴充頁介面 99，這版 daybook 認得的是 ${pagesMod.PAGE_API.join('、')}`]);
    }

    /* PG2：擴充頁的後台（見 開發筆記 D219）——真的開子程序跑 page-host.js（正式是 utilityProcess），pages.js 管開、關、互傳 */
    {
      const pagesMod = require(path.join(ROOT, 'src/main/pages.js'));
      const forkPage = () => {
        const c = require('child_process').fork(path.join(ROOT, 'src/main/page-host.js'), [], { stdio: ['ignore', 'ignore', 'ignore', 'ipc'] });
        children.push(c);
        return { postMessage: m => c.send(m), on: (e, fn) => c.on(e, fn), kill: () => c.kill() };
      };
      const codeRoot = tmpDir(), dataRoot = tmpDir();
      const backend = (name, code) => {
        const file = path.join(codeRoot, name + '.js');
        fs.writeFileSync(file, code);
        return { name, displayName: '顯示名' + name, file };
      };
      const table = {
        good: backend('good', `const fs = require('fs'), path = require('path');
let started = 0;
module.exports = {
  activate(ctx) { started++; fs.writeFileSync(path.join(ctx.dataDir, 'pid.txt'), String(process.pid)); ctx.post('hello', { name: ctx.name, d: undefined }); },
  commands: {
    echo: args => ({ args, started }),
    async later(args) { await new Promise(r => setTimeout(r, 30 * (3 - args.n))); return args.n * 2; },
    boom() { throw new Error('故意的'); },
    fn: () => ({ f: () => 1, x: 1 }),
    big: () => 1n,
    slow: () => new Promise(r => setTimeout(() => r('慢'), 1500)),
    push(args, ctx) { ctx.post('pushed', args); return 'ok'; },
    die() { process.exit(3); },
  },
};`),
        noact: backend('noact', "module.exports = { commands: { hi: () => 'hi' } };"),
        actboom: backend('actboom', "module.exports = { activate() { throw new Error('開不了'); }, commands: { hi: () => 'hi' } };"),
        acthang: backend('acthang', "module.exports = { activate: () => new Promise(() => {}), commands: { hi: () => 'hi' } };"),
        syntax: backend('syntax', 'module.exports = {'),
      };
      const sent = [];
      const pg = pagesMod.createPages({ find: n => table[n] || null, fork: forkPage, dataRoot: () => dataRoot, send: p => sent.push(p), startMs: 2000, callMs: 500 });
      const until = async (cond, ms = 3000) => { const t = Date.now(); while (Date.now() - t < ms) { if (cond()) return true; await new Promise(r => setTimeout(r, 20)); } return cond(); };
      const pidFile = path.join(dataRoot, 'good', 'pid.txt');
      const events = () => sent.filter(p => p.ext === 'good');

      ok('PG2 沒叫過：後台還沒開（存東西的資料夾也還沒建）', !fs.existsSync(path.join(dataRoot, 'good')));
      await pg.start('good');
      const pid1 = fs.existsSync(pidFile) ? fs.readFileSync(pidFile, 'utf8') : null;
      ok('PG2 start：開好後台、activate 跑過（dataDir 建好給它寫）', !!pid1, pid1);
      ok('PG2 activate 裡 ctx.post 送的事件到得了畫面那邊（照 JSON 轉過，undefined 不見）',
        await until(() => events().some(p => p.type === 'event' && p.event === 'hello')) && same(events()[0], { ext: 'good', type: 'event', event: 'hello', data: { name: 'good' } }), JSON.stringify(sent));
      check('PG2 call：回指令回的；同一個程序（activate 只跑一次）', [await pg.call('good', 'echo', { a: [1, '二'] }), await pg.call('good', 'echo')],
        [{ args: { a: [1, '二'] }, started: 1 }, { args: null, started: 1 }]);
      check('PG2 同時叫兩個 async 指令：各回各的（慢的先叫也不會搞混）', await Promise.all([pg.call('good', 'later', { n: 1 }), pg.call('good', 'later', { n: 2 })]), [2, 4]);
      const boom = await rejects(() => pg.call('good', 'boom'));
      ok('PG2 指令丟錯：回錯，寫是哪個擴充、哪個指令、訊息', (boom || '').includes('顯示名good') && boom.includes('「boom」') && boom.includes('故意的'), boom);
      const nope = await rejects(() => pg.call('good', 'nope')), proto = await rejects(() => pg.call('good', 'toString'));
      ok('PG2 沒有這個指令（繼承來的 toString 也不算）：回錯', (nope || '').includes('沒有指令「nope」') && (proto || '').includes('沒有指令「toString」'), JSON.stringify([nope, proto]));
      check('PG2 回的東西照 JSON 轉：函式不見', await pg.call('good', 'fn'), { x: 1 });
      const big = await rejects(() => pg.call('good', 'big'));
      ok('PG2 回的東西轉不成 JSON（BigInt）：回錯，不會卡住', (big || '').includes('「big」'), big);
      const slow = await rejects(() => pg.call('good', 'slow'));
      ok('PG2 指令超過 callMs 沒回：回錯；後台不關，別的指令照樣能叫', (slow || '').includes('超過 0.5 秒沒回') && same(await pg.call('good', 'echo', 1), { args: 1, started: 1 }), slow);
      check('PG2 指令裡 ctx.post：畫面那邊收得到', [await pg.call('good', 'push', { n: 5 }), await until(() => events().some(p => p.event === 'pushed')) && events().find(p => p.event === 'pushed').data], ['ok', { n: 5 }]);
      const die = await rejects(() => pg.call('good', 'die'));
      ok('PG2 後台自己結束：等著的回錯（寫 exit 碼）、畫面那邊收到 exit', (die || '').includes('後台結束了（exit 3）') && await until(() => events().some(p => p.type === 'exit' && p.code === 3)), JSON.stringify([die, events()]));
      const again = await pg.call('good', 'echo', 2);
      const pid2 = fs.readFileSync(pidFile, 'utf8');
      ok('PG2 結束之後再叫：開一個新的（activate 又跑一次、程序不同）', same(again, { args: 2, started: 1 }) && pid2 !== pid1, JSON.stringify([again, pid1, pid2]));
      const exits = () => events().filter(p => p.type === 'exit').length;
      pg.stop('good');
      ok('PG2 stop：後台關掉（畫面那邊收到 exit）', await until(() => exits() === 2), JSON.stringify(events()));
      const pid3 = (await pg.call('good', 'echo', 3), fs.readFileSync(pidFile, 'utf8'));
      ok('PG2 stop 之後再叫：開新的', pid3 !== pid2, JSON.stringify([pid2, pid3]));
      check('PG2 沒有 activate 也能叫指令', await pg.call('noact', 'hi'), 'hi');
      const notOn = await rejects(() => pg.call('沒有', 'hi'));
      ok('PG2 沒啟用、沒有擴充頁的：回錯，不開程序', (notOn || '').includes('擴充「沒有」沒有啟用，或沒有提供擴充頁'), notOn);
      const actBoom = await rejects(() => pg.call('actboom', 'hi')), syntax = await rejects(() => pg.start('syntax'));
      ok('PG2 activate 丟錯、程式檔語法錯：開不起來，寫原因', (actBoom || '').includes('顯示名actboom」的後台開不起來：開不了') && (syntax || '').includes('顯示名syntax」的後台開不起來'), JSON.stringify([actBoom, syntax]));
      const hang = await rejects(() => pg.start('acthang'));
      ok('PG2 activate 一直不回：超過 startMs 停掉', (hang || '').includes('後台開太久（超過 2 秒），已經停掉'), hang);
      pg.stop('good');
      pg.stop('noact');
    }

    /* PG3：建立新的擴充頁（見 開發筆記 D225）——src/page-ext-template/ 照抄成骨架：讀得到、未啟用、佔位字都換掉、後台叫得到。
       AGENTS.md 是擴充頁寫法的正本：page.js 的函式、顏色字型的變數、時間限制要跟程式對得上；它寫的「node_modules 裡的套件 require 得到」
       「〈自己先驗〉那行 node -e」要真的成立 */
    {
      const { execFileSync } = require('child_process');
      const pagesMod = require(path.join(ROOT, 'src/main/pages.js'));
      const root = tmpDir(), dataRoot = tmpDir();
      const dir = path.join(root, 'my-page');
      pagesMod.makeSkeleton(dir, 'my-page', appV);
      const files = fs.readdirSync(dir).sort();
      check('PG3 骨架的檔：package.json、後台、畫面、給 agent 的說明（AGENTS.md、引用它的 CLAUDE.md）', files, ['AGENTS.md', 'CLAUDE.md', 'index.js', 'package.json', 'page.html']);
      ok('PG3 佔位字（{{name}}、{{version}}）都換掉了', files.every(f => !fs.readFileSync(path.join(dir, f), 'utf8').includes('{{')),
        files.filter(f => fs.readFileSync(path.join(dir, f), 'utf8').includes('{{')).join('、'));
      const x = pagesMod.scan(root, appV, {})[0];
      check('PG3 建好的骨架：讀得到、未啟用；name、名稱、頁籤名稱都是打的 name，engines.daybook 是這版', [x.state, x.reason, x.name, x.displayName, x.range, x.pages, x.pageApi],
        ['disabled', '', 'my-page', 'my-page', '^' + appV, [{ id: 'main', label: 'my-page', page: 'page.html', icon: null }], 1]);
      const agents = fs.readFileSync(path.join(dir, 'AGENTS.md'), 'utf8');
      ok('PG3 AGENTS.md 寫是照這版 daybook 寫的；CLAUDE.md 一行 @AGENTS.md 引用它', agents.includes(`照 daybook ${appV} 寫`) && /^@AGENTS\.md\s*$/m.test(fs.readFileSync(path.join(dir, 'CLAUDE.md'), 'utf8')));
      // 正本跟程式對得上：page.js 給的函式（Object.freeze 那幾個）、送過去的 --daybook-* 變數（app.js 的 EXT_VARS）、activate 和指令的時間限制（pages.js 的預設）
      const fns = [...fs.readFileSync(path.join(ROOT, 'src/page-api.js'), 'utf8').match(/Object\.freeze\(\{([\s\S]*?)\n {2}\}\);/)[1].matchAll(/^ {4}(\w+)[:(]/gm)].map(m => m[1]);
      const vars = [...fs.readFileSync(path.join(ROOT, 'src/renderer/app.js'), 'utf8').match(/const EXT_VARS = \[([\s\S]*?)\];/)[1].matchAll(/'(--daybook-[a-z]+)'/g)].map(m => m[1]);
      const [, startMs, callMs] = fs.readFileSync(path.join(ROOT, 'src/main/pages.js'), 'utf8').match(/startMs = (\d+), callMs = (\d+)/);
      check('PG3 AGENTS.md 寫了 page.js 的每個函式、每個顏色字型變數（漏寫的列出來）',
        [fns.length, vars.length, fns.filter(f => !agents.includes(`daybook.${f}(`)), vars.filter(v => !agents.includes('`' + v + '`'))], [5, 9, [], []]);
      ok('PG3 AGENTS.md 寫的時間限制照 pages.js：activate 10 秒、指令 30 秒', agents.includes(`${startMs / 1000} 秒內跑完`) && agents.includes(`最多等 ${callMs / 1000} 秒`), `${startMs} ${callMs}`);
      // 後台：真的開子程序跑骨架的 index.js（同 PG2）。AGENTS.md 說 node_modules 放在擴充資料夾裡就 require 得到：放一個假套件、加一個指令叫它
      fs.mkdirSync(path.join(dir, 'node_modules', 'pg3-dep'), { recursive: true });
      fs.writeFileSync(path.join(dir, 'node_modules', 'pg3-dep', 'index.js'), "module.exports = () => 'dep ok';");
      fs.appendFileSync(path.join(dir, 'index.js'), "\nmodule.exports.commands.dep = () => require('pg3-dep')();\n");
      const forkPage = () => {
        const c = require('child_process').fork(path.join(ROOT, 'src/main/page-host.js'), [], { stdio: ['ignore', 'ignore', 'ignore', 'ipc'] });
        children.push(c);
        return { postMessage: m => c.send(m), on: (e, fn) => c.on(e, fn), kill: () => c.kill() };
      };
      const pg = pagesMod.createPages({ find: n => (n === 'my-page' ? x : null), fork: forkPage, dataRoot: () => dataRoot, send: () => {} });
      const hi = await pg.call('my-page', 'hello', { who: 'PG3' });
      check('PG3 骨架的後台：hello 回打招呼、後台跑的 Node 版本', [hi.text, hi.node], ['哈囉，PG3', process.versions.node]);
      check('PG3 擴充資料夾裡 node_modules 的套件 require 得到', await pg.call('my-page', 'dep'), 'dep ok');
      pg.stop('my-page');
      // AGENTS.md〈自己先驗〉那兩行：照抄 node -e 那行（拿掉外面的 node -e "…"）在骨架的資料夾跑
      execFileSync(process.execPath, ['--check', 'index.js'], { cwd: dir });
      const line = agents.split('\n').map(l => l.trimEnd()).find(l => l.startsWith('node -e "'));
      const out = line ? execFileSync(process.execPath, ['-e', line.slice('node -e "'.length, -1)], { cwd: dir, encoding: 'utf8' }) : '';
      ok('PG3 AGENTS.md〈自己先驗〉的 node -e：在骨架的資料夾跑得起來、印出 hello 回的', out.includes('"text":"哈囉，test"'), out || '（AGENTS.md 找不到 node -e 那行）');
    }

    /* 請 AI 寫的擴充（見 開發筆記 D056）：拿範例改個名字當成 AI 回的 */
    const ai = require(path.join(ROOT, 'src/main/ai-ext.js'));
    const prompt = ai.buildPrompt(appV);
    const mustSay = [ai.PKG_MARK, ai.CODE_MARK, `"daybook": "^${appV}"`, '「# 」', ...ai.BANNED,
      '可以改結構，不能改內容', '先問我、我同意了才做', '「數字.」開頭的行', '問我從哪一年開始', '「12 月之後接 1 月」算跨年', '第 N 行：那行原文', '會問我這次要用哪一種'];
    ok('AI1 prompt：寫了兩行分隔線、engines 是現在的版本、內建格式怎麼分、每個禁用的字；轉換、年份、認不得的行、撞格式會問（D059）', mustSay.every(s => prompt.includes(s)),
      '少了：' + mustSay.filter(s => !prompt.includes(s)).join('、'));
    ok('AI1 prompt 不再提舊記事本（D084 改成擴充）', !prompt.includes('舊記事本') && !prompt.includes('週報'));
    const exCode = fs.readFileSync(path.join(EXAMPLE, 'index.js'), 'utf8').replace(/\r\n/g, '\n');
    const aiPkg = { ...exPkg, name: 'ai-dated', displayName: 'AI：日期分隔',
      contributes: { importFormats: [{ ...exPkg.contributes.importFormats[0], label: 'AI 日期分隔' }] } };
    const reply = (pkg = aiPkg, code = exCode) => `${ai.PKG_MARK}\n${JSON.stringify(pkg, null, 2)}\n${ai.CODE_MARK}\n${code}`;

    const sp = ai.splitReply(reply());
    check('AI2 照格式貼：拆出 package.json、index.js', [JSON.parse(sp.pkgText), sp.code], [aiPkg, exCode.replace(/\s+$/, '') + '\n']);
    check('AI2 整則回覆照貼（前後有說明、包在 ``` 裡）：一樣', ai.splitReply('好的，以下是擴充：\n```\n' + reply() + '```\n有問題再跟我說。\n'), sp);
    const twoBlocks = ai.splitReply(`說明\n${ai.PKG_MARK}\n\`\`\`json\n${JSON.stringify(aiPkg)}\n\`\`\`\n${ai.CODE_MARK}\n\`\`\`javascript\n${exCode}\`\`\`\n`);
    check('AI2 分成兩個程式碼區塊：一樣', [JSON.parse(twoBlocks.pkgText), twoBlocks.code], [aiPkg, sp.code]);
    ok('AI2 沒有分隔線、順序反了 → 報錯', !!msg(() => ai.splitReply(exCode)) && !!msg(() => ai.splitReply(`${ai.CODE_MARK}\nx\n${ai.PKG_MARK}\n{}`)));

    const aiGood = ai.checkReply(reply(), appV);
    check('AI3 範例改名：沒有錯；要寫的 package.json main 是 index.js、程式照原樣（function 可以用）',
      [aiGood.errors, aiGood.pkg && aiGood.pkg.name, aiGood.pkg && aiGood.pkg.main, aiGood.code], [[], 'ai-dated', 'index.js', sp.code]);
    for (const [name, r, want3] of [
      ['package.json 不是 JSON', `${ai.PKG_MARK}\n{ name: x\n${ai.CODE_MARK}\n${exCode}`, 'package.json 不是正確的 JSON'],
      ['少欄位', reply({ ...aiPkg, contributes: null }), 'contributes 要有 importFormats'],
      ['name 有大寫、空白', reply({ ...aiPkg, name: 'My Ext' }), 'name 只能用英文小寫'],
      ['main 不是 index.js', reply({ ...aiPkg, main: 'lib.js' }), 'main 要是 index.js'],
      ['engines 跟現在的版本不相容', reply({ ...aiPkg, engines: { daybook: '^99.0.0' } }), `要寫 ^${appV}`],
      ['語法錯：寫第幾行', reply(aiPkg, 'const a = 1;\nconst b = ;\n'), 'index.js 第 2 行語法錯誤'],
      ['用了 process：寫第幾行', reply(aiPkg, exCode + 'const env = process.env;\n'), `index.js 第 ${exCode.split('\n').length} 行有「process」`],
      ['註解裡有 require 也不行', reply(aiPkg, '// 不用 require\n' + exCode), 'index.js 第 1 行有「require」'],
    ]) {
      const c = ai.checkReply(r, appV);
      ok('AI3 ' + name + ' → 不收', c.errors.some(m => m.includes(want3)) && c.pkg === null, JSON.stringify(c.errors));
    }
    const many = ai.checkReply(reply(aiPkg, 'const g = globalThis;\nconst f = fetch;\n'), appV).errors;
    ok('AI3 好幾個問題一次列完', many.some(m => m.includes('第 1 行有「globalThis」')) && many.some(m => m.includes('第 2 行有「fetch」')), JSON.stringify(many));

    // AI4：試跑——真的開擴充程序，跟匯入同一條路
    const aiRoot = tmpDir();
    const tmpAi = () => fs.readdirSync(os.tmpdir()).filter(n => n.startsWith('daybook-ai-')).sort();
    const tmpBefore = tmpAi();
    const run4 = over => ai.tryRun({ check: aiGood, text: sampleTxt, list: [], extRoot: aiRoot, exists: none, fork: forkHost, timeoutMs: 5000, ...over });
    const t1 = await run4({ exists: rel => rel === dayPath(want.days[0].date) });
    const dates = want.days.map(d => d.date).sort();
    check('AI4 試跑範例的 sample.txt：裝到 name 的資料夾；天數、起訖、已經有幾天、待處理幾行、前幾天跟範例拆的一樣',
      t1.errors || [t1.folder, t1.preview.days, t1.preview.first, t1.preview.last, t1.preview.existing, t1.preview.todoLines, t1.preview.replaces, t1.preview.samples.map(s => s.date + '\n' + s.text + '\n')],
      ['ai-dated', want.days.length, dates[0], dates[dates.length - 1], 1, want.todo.replace(/\n$/, '').split('\n').length, null, want.days.slice(0, 3).map(d => d.date + '\n' + d.text)]);
    check('AI4 沒有別的格式認得：預覽不寫誰也認得', t1.preview && t1.preview.also, []);
    const t2 = await run4({ list: s1 });
    check('AI4 已啟用的範例也認得這個檔：試跑用 AI 寫的、照樣過，預覽寫範例也認得（匯入時會問，D058）',
      t2.errors || [t2.preview.days, t2.preview.also], [want.days.length, ['「日期分隔純文字」（擴充「範例：日期分隔純文字」）']]);
    const t3 = await run4({ check: ai.checkReply(reply({ ...aiPkg, name: 'daybook-example-dated' }), appV), list: s1 });
    check('AI4 跟已裝的同名：舊的不參加認格式、取代它、裝回它的資料夾', t3.errors || [t3.folder, t3.preview.replaces], ['a-example', { displayName: '範例：日期分隔純文字', version: exPkg.version }]);
    fs.mkdirSync(path.join(aiRoot, 'ai-dated'));
    const t4 = await run4({});
    fs.rmSync(path.join(aiRoot, 'ai-dated'), { recursive: true });
    ok('AI4 擴充資料夾已經有同名的資料夾（不是擴充）→ 不收', !!t4.errors && t4.errors[0].includes('「ai-dated」這個資料夾'), JSON.stringify(t4));
    const t5 = await run4({ text: mdT });
    ok('AI4 這個檔被認成 daybook Markdown → 不收', !!t5.errors && t5.errors[0].includes('被認成「daybook Markdown」'), JSON.stringify(t5));
    check('AI4 detect 不認得：附檔案開頭有字的行（行號＋原文）給 AI 看（D061）', t5.excerpt, ['第 1 行："# T"', '第 2 行："## 2026-01-05"', '第 3 行："### A"']);
    const t5c = await run4({ text: '隨便寫的\n' });
    check('AI4 沒有一種格式認得 → 不收，直接說 AI 的 detect 要認得，附檔案開頭（D061）', [t5c.errors, t5c.excerpt],
      [['AI 寫的 detect 不認得這個檔（別的格式也都不認得）：要認得這個檔'], ['第 1 行："隨便寫的"']]);
    const t5d = await run4({ text: '# T\n## 2026-01-05\n亂寫的一行\n' });
    ok('AI4 AI 寫的不認得、daybook Markdown 認得但拆不了（第 3 行認不得）→ 報 AI 的 detect 不認得，不拿 daybook Markdown 去拆（D061）',
      !!t5d.errors && t5d.errors[0].includes('被認成「daybook Markdown」') && !t5d.errors[0].includes('第 3 行') && !!t5d.excerpt, JSON.stringify(t5d));
    // 別的格式認得兩種：內建的 daybook Markdown＋一個什麼都認的擴充（已啟用）
    const yes = fmt('全都認', 'module.exports = { formats: { f: { detect: () => true, parse: () => ({ days: [], todo: null }) } } };');
    const yesExt = { name: 'all-yes', state: 'enabled', displayName: '全都認', file: yes.file, formats: [{ id: 'f', label: '全都認', hint: 'h', extensions: ['txt'] }] };
    const t5b = await run4({ text: mdT, list: [yesExt] });
    ok('AI4 別的兩種都認得、AI 寫的不認得 → 不收，寫被認成哪兩種', !!t5b.errors && t5b.errors[0].includes('被認成「daybook Markdown」和「全都認」'), JSON.stringify(t5b));
    const fake = body => ai.checkReply(reply(aiPkg, `module.exports = { formats: { 'dated-txt': { detect: () => true, parse: ${body} } } };\n`), appV);
    const t6 = await run4({ check: fake('() => ({ days: [], todo: null })') });
    ok('AI4 什麼都沒拆出來 → 不收', !!t6.errors && t6.errors[0].includes('沒有拆出任何一天'), JSON.stringify(t6));
    check('AI4 什麼都沒拆出來：也附檔案開頭', t6.excerpt, ai.excerpt(sampleTxt));
    const t7 = await run4({ check: fake("() => { throw new Error('第 3 行看不懂'); }") });
    ok('AI4 parse 丟錯 → 不收，寫是哪個擴充、訊息', !!t7.errors && t7.errors[0].includes('擴充「AI：日期分隔」出錯：第 3 行看不懂'), JSON.stringify(t7));
    check('AI4 parse 自己丟錯：訊息就是線索，不附檔案開頭', t7.excerpt, undefined);
    const t8 = await run4({ check: fake("() => ({ days: [{ date: '2026-02-30', text: 'x' }] })") });
    ok('AI4 拆出來的日期不對 → 不收', !!t8.errors && t8.errors[0].includes('2026-02-30'), JSON.stringify(t8));
    check('AI4 試跑用的暫存程式跑完就刪', tmpAi(), tmpBefore);

    // AI5：沒通過時「複製給 AI」的那段（見 開發筆記 D061）
    // BOM 緊接在第一行前面（trim 會把 BOM 當空白，單獨一行的話有沒有拿掉分不出來）；第 3 行是空行
    const long = String.fromCharCode(0xFEFF) + Array.from({ length: 25 }, (_, i) => (i === 1 ? '\t->內容' : i === 2 ? '' : `第${i}`)).join('\n');
    const ex5 = ai.excerpt(long);
    check('AI5 檔案開頭：BOM 不算、Tab 看得出來、跳過空行（行號照原檔）、最多 20 行', [ex5.length, ex5[0], ex5[1], ex5[2], ex5[19]],
      [20, '第 1 行："第0"', '第 2 行："\\t->內容"', '第 4 行："第3"', '第 21 行："第20"']);
    const fbCheck = ai.buildFeedback({ stage: 'check', errors: ['index.js 第 3 行有「require」：…', 'package.json 的 main 要是 index.js'] });
    ok('AI5 檢查沒通過：寫是檢查沒過、每一條問題、要回完整的兩個檔（兩行分隔線）、例外先問，沒有檔案開頭',
      fbCheck.startsWith('我把你寫的擴充貼進 daybook，檢查沒通過') && fbCheck.includes('\n- index.js 第 3 行有「require」：…\n- package.json 的 main 要是 index.js\n')
      && fbCheck.includes(ai.PKG_MARK) && fbCheck.includes(ai.CODE_MARK) && fbCheck.includes('不要只回改的地方') && fbCheck.includes('先問我，不要猜') && !fbCheck.includes('檔案開頭'), fbCheck);
    const fbRun = ai.buildFeedback({ stage: 'run', errors: ['擴充「X」出錯：第 9 行：…\n第 12 行：…'], excerpt: ex5.slice(0, 2) });
    ok('AI5 試跑沒通過：寫是試跑沒過；一條裡有好幾行的縮排接著；附檔案開頭',
      fbRun.startsWith('我把你寫的擴充貼進 daybook，拿我的整份檔試跑沒通過') && fbRun.includes('\n- 擴充「X」出錯：第 9 行：…\n  第 12 行：…\n')
      && fbRun.includes('我的檔案開頭') && fbRun.includes(ex5[0] + '\n' + ex5[1]), fbRun);
    const fbOut = ai.buildFeedback({ kind: 'export', stage: 'run', errors: ['擴充「X」出錯：write 要回文字'] });
    ok('AI5 匯出格式試跑沒通過：寫是拿我的紀錄試跑匯出（D079）、沒有檔案開頭', fbOut.startsWith('我把你寫的擴充貼進 daybook，拿我的紀錄試跑匯出沒通過')
      && fbOut.includes('\n- 擴充「X」出錯：write 要回文字\n') && !fbOut.includes('檔案開頭'), fbOut);

    // AI6：請 AI 寫匯出格式（見 開發筆記 D079）——prompt、一次只寫一種
    const outPrompt = ai.buildExportPrompt(appV);
    const mustSay6 = [ai.PKG_MARK, ai.CODE_MARK, `"daybook": "^${appV}"`, '"exportFormats"', '"extension"', 'write(data)', 'Uint8Array', '"\\uFEFF"', '.xlsx', ...ai.BANNED,
      // 要 Excel 回 { sheets }（D086）
      '{ sheets: [...] }', 'extension 寫 xlsx', '{ date: "YYYY-MM-DD" }', '不能有 \\ / ? * [ ] :',
      '"weekday"', '"entries"', '"heads"', '"body"', '"flagCat"', '"event"', '"codes"', '"todo"', '先問我、我同意了才做', '不要摘要、改字、調順序', '【我要的檔案長怎樣】',
      // 拿 subagent 扮外部 AI 實測後補的（D079）：沒標題的那筆、CSV 給 Excel 開時「->」不用處理
      'heads 是 []、title 是空字串', '「->」開頭的照字顯示'];
    ok('AI6 匯出的 prompt：分隔線、engines、exportFormats、write 回字串或 Uint8Array、CSV 的 BOM、Excel 回 { sheets }、禁用的字、data 每個欄位、取捨先問、沒標題的那筆、「->」不用處理', mustSay6.every(s => outPrompt.includes(s)),
      '少了：' + mustSay6.filter(s => !outPrompt.includes(s)).join('、'));
    const sampleJson = outPrompt.slice(outPrompt.indexOf('{\n  "title"'), outPrompt.indexOf('\n- title：'));
    const sj = JSON.parse(sampleJson);
    ok('AI6 prompt 裡的 data 例子就是 exportData 排出來的（欄位改了 prompt 跟著變）', same(sj, fmts.exportData({ title: sj.title, from: sj.from, to: sj.to, all: sj.all,
      days: sj.days.map(x => ({ date: x.date, text: x.text })), todo: sj.todo.text })) && sj.days.length === 2 && !!sj.todo, sampleJson.slice(0, 200));
    const outPkg = { ...exPkg, name: 'ai-out', displayName: 'AI：匯出', contributes: { exportFormats: [{ ...exPkg.contributes.exportFormats[0], label: 'AI 匯出' }] } };
    const outGood = ai.checkReply(reply(outPkg), appV, 'export');
    check('AI6 匯出格式（範例改名、只列 exportFormats）：檢查沒有錯', [outGood.errors, outGood.manifest && outGood.manifest.exportFormats.map(f => f.label)], [[], ['AI 匯出']]);
    for (const [name, r, kind, want6] of [
      ['寫匯入卻只列 exportFormats', reply(outPkg), 'import', '這次要寫的是匯入格式：package.json 的 contributes 要有 importFormats'],
      ['寫匯出卻只列 importFormats', reply(aiPkg), 'export', '這次要寫的是匯出格式：package.json 的 contributes 要有 exportFormats'],
      ['寫匯出卻兩種都列', reply({ ...outPkg, contributes: { ...outPkg.contributes, importFormats: aiPkg.contributes.importFormats } }), 'export', '這次要寫的是匯出格式：package.json 的 contributes 不要有 importFormats'],
      ['副檔名帶「.」', reply({ ...outPkg, contributes: { exportFormats: [{ ...outPkg.contributes.exportFormats[0], extension: '.csv' }] } }), 'export', '不含「.」'],
    ]) {
      const c = ai.checkReply(r, appV, kind);
      ok('AI6 ' + name + ' → 不收', c.errors.some(m => m.includes(want6)) && c.pkg === null, JSON.stringify(c.errors));
    }

    // AI7：匯出格式試跑——真的開擴充程序，拿 exportData 的資料跑 write
    const tmpBefore7 = tmpAi();
    const out7 = (body, over) => ai.tryExport({ check: ai.checkReply(reply(outPkg, `module.exports = { formats: { 'dated-txt': { write: ${body} } } };\n`), appV, 'export'),
      data: exData, list: [], extRoot: aiRoot, fork: forkHost, timeoutMs: 5000, ...over });
    const o1 = await ai.tryExport({ check: outGood, data: exData, list: [], extRoot: aiRoot, fork: forkHost, timeoutMs: 5000 });
    const lines7 = exTxt.replace(/\n$/, '').split('\n');
    check('AI7 試跑範例的匯出：裝到 name 的資料夾；結果跟範例自己寫的一樣；預覽寫幾天、有待處理、文字幾行、大小、開頭',
      o1.errors || [o1.folder, o1.outputs, o1.preview.kind, o1.preview.days, o1.preview.todo, o1.preview.replaces,
        o1.preview.outputs.map(o => [o.label, o.extension, o.text, o.lines, o.size, o.head, o.more])],
      ['ai-out', [exTxt], 'export', 2, true, null, [['AI 匯出', 'txt', true, lines7.length, Buffer.byteLength(exTxt), lines7.slice(0, 30).join('\n'), 0]]]);
    const o2 = await out7('() => new Uint8Array([80, 75, 3, 4])');
    check('AI7 回位元組：預覽寫是二進位檔、大小；結果是那幾個 byte', o2.errors || [o2.preview.outputs[0].text, o2.preview.outputs[0].size, [...o2.outputs[0]]], [false, 4, [80, 75, 3, 4]]);
    const sheets7 = [{ name: '紀錄', columns: [['日期', 11]], rows: [[{ date: '2026-03-02' }]] }];
    const o6 = await out7(`() => ({ sheets: ${JSON.stringify(sheets7)} })`);
    const want6 = Buffer.from(fmts.EXPORT_FORMATS.find(f => f.id === 'xlsx').fromSheets(sheets7));
    check('AI7 回 { sheets }（D086）：預覽寫是二進位檔、大小；結果是內建 Excel 組的', o6.errors || [o6.preview.outputs[0].text, o6.preview.outputs[0].size, o6.outputs[0].equals(want6)], [false, want6.length, true]);
    const o3 = await out7('() => Array.from({ length: 40 }, (_, i) => "第" + i).join("\\n") + "\\n"');
    check('AI7 文字很長：預覽只列開頭 30 行、寫還有幾行', o3.errors || [o3.preview.outputs[0].lines, o3.preview.outputs[0].head.split('\n').length, o3.preview.outputs[0].more], [40, 30, 10]);
    const o4 = await ai.tryExport({ check: ai.checkReply(reply({ ...outPkg, name: 'daybook-example-dated' }), appV, 'export'), data: exData, list: s1, extRoot: aiRoot, fork: forkHost, timeoutMs: 5000 });
    check('AI7 跟已裝的同名：取代它、裝回它的資料夾', o4.errors || [o4.folder, o4.preview.replaces], ['a-example', { displayName: '範例：日期分隔純文字', version: exPkg.version }]);
    for (const [name, body, want7] of [
      ['write 丟錯', "() => { throw new Error('少了欄位'); }", '擴充「AI：匯出」出錯：少了欄位'],
      ['回的不是文字也不是位元組', '() => ({ a: 1 })', '擴充「AI：匯出」出錯：write 要回文字（字串）、Uint8Array 或 { sheets }（Excel），回的是 object'],
    ]) {
      const e = await out7(body);
      check('AI7 ' + name + ' → 不收、寫是哪個擴充', e.errors, [want7]);
    }
    fs.mkdirSync(path.join(aiRoot, 'ai-out'));
    const o5 = await ai.tryExport({ check: outGood, data: exData, list: [], extRoot: aiRoot, fork: forkHost, timeoutMs: 5000 });
    fs.rmSync(path.join(aiRoot, 'ai-out'), { recursive: true });
    ok('AI7 擴充資料夾已經有同名的資料夾（不是擴充）→ 不收', !!o5.errors && o5.errors[0].includes('「ai-out」這個資料夾'), JSON.stringify(o5));
    check('AI7 試跑用的暫存程式跑完就刪', tmpAi(), tmpBefore7);
  }
  /* 外觀包（見 開發筆記 D062）：只有圖、一次啟用一個 */
  {
    const skins = require(path.join(ROOT, 'src/main/skins.js'));
    const appV = require(path.join(ROOT, 'package.json')).version;
    const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');   // 1×1 的 png
    const root = tmpDir();
    const mkSkin = (folder, skin, pkg = {}, files = ['bg.png', 'e.png']) => {
      const d = path.join(root, folder);
      fs.mkdirSync(d);
      fs.writeFileSync(path.join(d, 'package.json'), JSON.stringify({ name: folder, version: '1.0.0', engines: { daybook: '^' + appV }, contributes: { skin }, ...pkg }));
      for (const f of files) fs.writeFileSync(path.join(d, f), PNG);
    };
    mkSkin('a-both', { background: { image: 'bg.png', opacity: 0.3 }, empty: { image: 'e.png' } }, { displayName: '兩種都有' });
    mkSkin('b-bg', { background: { image: 'bg.png' } });
    mkSkin('c-empty', { empty: { image: 'e.png' } });
    mkSkin('d-new', { empty: { image: 'e.png' } }, { engines: { daybook: `^${Number(appV.split('.')[0]) + 1}.0.0` } });
    fs.mkdirSync(path.join(root, 'e-nopkg'));
    mkSkin('f-none', {});
    mkSkin('g-missing', { background: { image: 'nothere.png' } });
    mkSkin('h-outside', { empty: { image: '../a-both/e.png' } });
    mkSkin('i-type', { empty: { image: 'e.bmp' } }, {}, ['e.bmp']);
    mkSkin('j-opacity', { background: { image: 'bg.png', opacity: 2 } });
    mkSkin('k-dup', { empty: { image: 'e.png' } }, { name: 'a-both' });
    mkSkin('l-noimage', { empty: {} });
    mkSkin('m-dir', { empty: { image: 'sub.png' } });
    fs.mkdirSync(path.join(root, 'm-dir', 'sub.png'));
    mkSkin('n-mime', { background: { image: 'B.JPG' }, empty: { image: 'e.svg' } }, {}, ['B.JPG', 'e.svg']);
    mkSkin('p-place', { background: { image: 'bg.png', position: 'bottom-right', size: 40 } });   // 位置、大小（D066）
    mkSkin('q-pos', { background: { image: 'bg.png', position: 'middle' } });
    mkSkin('r-size', { background: { image: 'bg.png', position: 'top', size: 0 } });
    // 背景圖好幾張（D067）：陣列、陣列裡第二張不對、空的陣列
    mkSkin('s-many', { background: [{ image: 'bg.png', opacity: 0.4, position: 'top-left', size: 20 }, { image: 'e.png' }] });
    mkSkin('t-manybad', { background: [{ image: 'bg.png' }, { image: 'bg.png', position: 'middle' }] });
    mkSkin('u-emptyarr', { background: [] });
    // 拖過的位置 x、y（D211）：鋪滿時只寫 y、不鋪滿兩個都寫；不對的（超過 100、不是數字）
    mkSkin('v-xy', { background: [{ image: 'bg.png', y: 0 }, { image: 'e.png', position: 'top', size: 20, x: 12.5, y: 100 }] });
    mkSkin('w-xybad', { background: { image: 'bg.png', x: 101 } });
    mkSkin('x-xytype', { background: [{ image: 'bg.png' }, { image: 'bg.png', y: '50' }] });
    // 鋪滿的幾 %（D212）：zoom＋x；不對的（0）
    mkSkin('y-zoom', { background: { image: 'bg.png', zoom: 150, x: 20 } });
    mkSkin('z-zoombad', { background: [{ image: 'bg.png', zoom: 100 }, { image: 'bg.png', zoom: 0 }] });
    fs.writeFileSync(path.join(root, '不是資料夾.txt'), 'x');
    const s0 = skins.scan(root, appV, null);
    const st = (list, folder) => { const x = list.find(e => e.folder === folder); return x ? [x.state, x.reason] : null; };
    check('S1 照資料夾名稱排，檔案不算', s0.map(x => x.folder),
      ['a-both', 'b-bg', 'c-empty', 'd-new', 'e-nopkg', 'f-none', 'g-missing', 'h-outside', 'i-type', 'j-opacity', 'k-dup', 'l-noimage', 'm-dir', 'n-mime', 'p-place', 'q-pos', 'r-size',
        's-many', 't-manybad', 'u-emptyarr', 'v-xy', 'w-xybad', 'x-xytype', 'y-zoom', 'z-zoombad']);
    const a = s0[0];
    check('S1 兩種都有：未啟用；名稱、版本、有哪些、圖檔、opacity 照 package.json，沒寫位置是鋪滿、x y zoom 是 null；一張寫物件讀進來也是陣列',
      [a.state, a.reason, a.name, a.displayName, a.version, a.parts, a.background, a.empty],
      ['disabled', '', 'a-both', '兩種都有', '1.0.0', ['背景圖', '空白時的插圖'], [{ file: path.join(root, 'a-both', 'bg.png'), opacity: 0.3, position: 'cover', size: 30, x: null, y: null, zoom: null }], { file: path.join(root, 'a-both', 'e.png') }]);
    check('S1 只有背景圖：opacity 沒寫用預設；只有插圖：沒有背景圖',
      [s0[1].state, s0[1].parts, s0[1].background[0].opacity, s0[1].empty, s0[2].state, s0[2].parts, s0[2].background],
      ['disabled', ['背景圖'], 0.12, null, 'disabled', ['空白時的插圖'], null]);
    const pp = s0.find(x => x.folder === 'p-place');
    check('S1 背景圖的位置、大小照 package.json（D066）', [pp.state, pp.background[0].position, pp.background[0].size], ['disabled', 'bottom-right', 40]);
    const sm = s0.find(x => x.folder === 's-many');
    check('S1 背景圖好幾張：照順序、各自的欄位、有哪些寫幾張（D067）', [sm.state, sm.parts, sm.background.map(b => [path.basename(b.file), b.opacity, b.position, b.size])],
      ['disabled', ['背景圖 2 張'], [['bg.png', 0.4, 'top-left', 20], ['e.png', 0.12, 'cover', 30]]]);
    const xy = s0.find(x => x.folder === 'v-xy');
    check('S1 拖過的位置 x、y 照 package.json，只寫一個的另一個是 null（D211）', [xy.state, xy.background.map(b => [b.position, b.size, b.x, b.y])],
      ['disabled', [['cover', 30, null, 0], ['top', 20, 12.5, 100]]]);
    const zm = s0.find(x => x.folder === 'y-zoom');
    check('S1 鋪滿的幾 %：zoom、x 照 package.json，y 沒寫是 null（D212）', [zm.state, zm.background.map(b => [b.zoom, b.x, b.y])], ['disabled', [[150, 20, null]]]);
    ok('S1 版本不合：寫要哪一版、現在哪一版', st(s0, 'd-new')[0] === 'incompatible' && st(s0, 'd-new')[1].includes(appV), JSON.stringify(st(s0, 'd-new')));
    check('S1 壞掉的：每一種寫原因',
      ['e-nopkg', 'f-none', 'g-missing', 'h-outside', 'i-type', 'j-opacity', 'k-dup', 'l-noimage', 'm-dir', 'q-pos', 'r-size', 't-manybad', 'u-emptyarr', 'w-xybad', 'x-xytype',
        'z-zoombad'].map(f => st(s0, f)),
      [['broken', '沒有 package.json'], ['broken', 'package.json 的 contributes.skin 沒有 background 也沒有 empty'], ['broken', '找不到圖檔 nothere.png'],
        ['broken', '圖檔要放在外觀包的資料夾裡：../a-both/e.png'], ['broken', '圖檔要是 png、jpg、gif、webp、svg：e.bmp'],
        ['broken', 'contributes.skin.background.opacity 要是 0～1 之間的數字，例如 0.12'], ['broken', 'name 跟資料夾「a-both」的外觀包重複'],
        ['broken', 'contributes.skin.empty.image 要寫圖檔名稱'], ['broken', '找不到圖檔 sub.png'],
        ['broken', 'contributes.skin.background.position 要是 cover、top-left、top、top-right、left、center、right、bottom-left、bottom、bottom-right 其中一個'],
        ['broken', 'contributes.skin.background.size 要是 1～100 之間的數字（佔畫面寬幾 %），例如 30'],
        ['broken', 'contributes.skin.background[1].position 要是 cover、top-left、top、top-right、left、center、right、bottom-left、bottom、bottom-right 其中一個'],
        ['broken', 'contributes.skin.background 是空的陣列，至少要一張'],
        ['broken', 'contributes.skin.background.x 要是 0～100 之間的數字（0 靠左／上、100 靠右／下），例如 50'],
        ['broken', 'contributes.skin.background[1].y 要是 0～100 之間的數字（0 靠左／上、100 靠右／下），例如 50'],
        ['broken', 'contributes.skin.background[1].zoom 要是 1～300 之間的數字（鋪滿的幾 %，100 剛好鋪滿），例如 100']]);
    const s1 = skins.scan(root, appV, 'c-empty');
    check('S1 啟用的那個：只有它是已啟用', s1.filter(x => x.state === 'enabled').map(x => x.folder), ['c-empty']);
    check('S1 啟用的那個壞掉了：照樣是壞掉、沒有已啟用的', skins.scan(root, appV, 'g-missing').filter(x => x.state === 'enabled').length, 0);
    check('S1 資料夾還沒有：空的', skins.scan(path.join(root, '沒有'), appV, null), []);
    const b64 = 'base64,' + PNG.toString('base64');
    check('S2 讀圖：data: 網址、opacity、位置、大小，背景圖是陣列；沒有的那種是 null', [skins.load(a), skins.load(s0[2]), skins.load(pp).background[0].position],
      [{ background: [{ url: 'data:image/png;' + b64, opacity: 0.3, position: 'cover', size: 30, x: null, y: null, zoom: null }], empty: { url: 'data:image/png;' + b64 } },
        { background: null, empty: { url: 'data:image/png;' + b64 } }, 'bottom-right']);
    check('S2 背景圖好幾張：照順序一張一個（D067）', skins.load(sm).background.map(b => [b.opacity, b.position, b.size]), [[0.4, 'top-left', 20], [0.12, 'cover', 30]]);
    check('S2 拖過的位置 x、y、鋪滿的幾 % 也給畫面（D211、D212）', [skins.load(xy).background.map(b => [b.x, b.y]), skins.load(zm).background.map(b => [b.zoom, b.x, b.y])],
      [[[null, 0], [12.5, 100]], [[150, 20, null]]]);
    const n = skins.load(s0.find(x => x.folder === 'n-mime'));
    check('S2 照副檔名給類型（大寫也認得）', [n.background[0].url.slice(0, 22), n.empty.url.slice(0, 26)], ['data:image/jpeg;base64', 'data:image/svg+xml;base64,']);

    // S4：「用圖檔做一個」（D066）——選圖讀成 data: 網址；建一個新的外觀包，跟手寫的一樣讀得到
    const errOf = fn => { try { fn(); return null; } catch (e) { return e.message; } };
    const pngUrl = 'data:image/png;' + b64;
    check('S4 選圖：檔名、data: 網址；不是圖報錯', [skins.readImage(path.join(root, 'a-both', 'bg.png')), errOf(() => skins.readImage(path.join(root, 'a-both', 'package.json')))],
      [{ name: 'bg.png', url: pngUrl }, '圖檔要是 png、jpg、gif、webp、svg：package.json']);
    const mkRoot = tmpDir();
    // 大小寫 zoom（鋪滿的幾 %，D212），不寫 position、size
    const n1 = skins.create(mkRoot, appV, { displayName: '  我的:外觀?  ', background: [{ url: pngUrl, opacity: 0.5, zoom: 40, x: 100, y: 100 }],
      empty: { url: 'data:image/jpeg;' + b64 } });
    const k1 = skins.scan(mkRoot, appV, null).find(x => x.name === n1);
    const b1 = k1.background[0];
    check('S4 建出來的：資料夾名稱拿掉不能用的字、照手寫的規則讀得到、未啟用；欄位照給的；jpeg 存成 .jpg；一張寫成物件',
      [n1, k1.folder, k1.state, k1.displayName, b1.opacity, b1.zoom, b1.x, b1.y, path.basename(b1.file), path.basename(k1.empty.file),
        Array.isArray(JSON.parse(fs.readFileSync(path.join(mkRoot, n1, 'package.json'), 'utf8')).contributes.skin.background)],
      ['我的外觀', '我的外觀', 'disabled', '我的:外觀?', 0.5, 40, 100, 100, 'background.png', 'empty.jpg', false]);
    check('S4 圖照原樣存（不重新編碼）', [fs.readFileSync(b1.file).equals(PNG), fs.readFileSync(k1.empty.file).equals(PNG)], [true, true]);
    const n2 = skins.create(mkRoot, appV, { displayName: '我的外觀', empty: { url: pngUrl } });
    const n3 = skins.create(mkRoot, appV, { displayName: '', background: [{ url: pngUrl, opacity: 0.12 }] });
    check('S4 同名接 (2)、(3)；沒填名稱是「我的外觀」；沒給 zoom 寫 100（剛好鋪滿）、沒拖過不寫 x y',
      [n2, n3, JSON.parse(fs.readFileSync(path.join(mkRoot, n3, 'package.json'), 'utf8')).contributes.skin],
      ['我的外觀 (2)', '我的外觀 (3)', { background: { image: 'background.png', opacity: 0.12, zoom: 100 } }]);
    // 背景圖好幾張（D067）：寫成陣列、圖存成 background.*、background-2.*，讀回來照順序
    const n5 = skins.create(mkRoot, appV, { displayName: '好幾張', background: [{ url: pngUrl, opacity: 0.3, zoom: 20, x: 0, y: 0 },
      { url: 'data:image/jpeg;' + b64, opacity: 0.6, zoom: 100 }] });
    const k5 = skins.scan(mkRoot, appV, null).find(x => x.name === n5);
    check('S4 背景圖好幾張：寫成陣列、檔名接 -2、讀回來照順序',
      [JSON.parse(fs.readFileSync(path.join(mkRoot, n5, 'package.json'), 'utf8')).contributes.skin, k5.state, k5.parts, k5.background.map(b => path.basename(b.file))],
      [{ background: [{ image: 'background.png', opacity: 0.3, zoom: 20, x: 0, y: 0 }, { image: 'background-2.jpg', opacity: 0.6, zoom: 100 }] },
        'disabled', ['背景圖 2 張'], ['background.png', 'background-2.jpg']]);
    // 拖過的位置（D211）：有 x、y 才寫（0 也寫），null 不寫；讀回來一樣
    const n6 = skins.create(mkRoot, appV, { displayName: '拖過', background: [{ url: pngUrl, opacity: 0.12, zoom: 100, x: 50, y: 0 },
      { url: pngUrl, opacity: 0.3, zoom: 250, x: 37.5, y: null }] });
    check('S4 拖過的位置：有 x、y 才寫進 package.json，讀回來一樣',
      [JSON.parse(fs.readFileSync(path.join(mkRoot, n6, 'package.json'), 'utf8')).contributes.skin.background,
        skins.scan(mkRoot, appV, null).find(x => x.name === n6).background.map(b => [b.zoom, b.x, b.y])],
      [[{ image: 'background.png', opacity: 0.12, zoom: 100, x: 50, y: 0 }, { image: 'background-2.png', opacity: 0.3, zoom: 250, x: 37.5 }],
        [[100, 50, 0], [250, 37.5, null]]]);
    fs.mkdirSync(path.join(mkRoot, 'zz'));
    fs.writeFileSync(path.join(mkRoot, 'zz', 'package.json'), JSON.stringify({ name: '樹懶', version: '1.0.0', engines: { daybook: '^' + appV }, contributes: { skin: { empty: { image: 'e.png' } } } }));
    fs.writeFileSync(path.join(mkRoot, 'zz', 'e.png'), PNG);
    check('S4 別的外觀包的 name 跟它一樣（資料夾名稱不同）也接 (2)', skins.create(mkRoot, appV, { displayName: '樹懶', empty: { url: pngUrl } }), '樹懶 (2)');
    const before4 = fs.readdirSync(mkRoot).length;
    check('S4 不對的：沒選圖、不是認得的圖、不是 data: 網址、大小不對、opacity 不對、位置不對；都不開資料夾',
      [errOf(() => skins.create(mkRoot, appV, { displayName: 'x' })),
        errOf(() => skins.create(mkRoot, appV, { displayName: 'x', empty: { url: 'data:image/bmp;' + b64 } })),
        errOf(() => skins.create(mkRoot, appV, { displayName: 'x', empty: { url: 'C:\\a.png' } })),
        errOf(() => skins.create(mkRoot, appV, { displayName: 'x', background: [{ url: pngUrl, opacity: 0.1, zoom: 301 }] })),
        errOf(() => skins.create(mkRoot, appV, { displayName: 'x', background: [{ url: pngUrl, opacity: 0, zoom: 100 }] })),
        errOf(() => skins.create(mkRoot, appV, { displayName: 'x', background: [{ url: pngUrl, opacity: 0.1, zoom: 100 }, { url: pngUrl, opacity: 0.1, zoom: 0 }] })),
        errOf(() => skins.create(mkRoot, appV, { displayName: 'x', background: [] })),
        errOf(() => skins.create(mkRoot, appV, { displayName: 'x', background: [{ url: pngUrl, opacity: 0.1, zoom: 100, x: 50, y: -1 }] })),
        fs.readdirSync(mkRoot).length - before4],
      ['至少要選一張圖：背景圖或空白時的插圖', '圖檔要是 png、jpg、gif、webp、svg', '圖檔要是 png、jpg、gif、webp、svg',
        'contributes.skin.background.zoom 要是 1～300 之間的數字（鋪滿的幾 %，100 剛好鋪滿），例如 100',
        'contributes.skin.background.opacity 要是 0～1 之間的數字，例如 0.12',
        'contributes.skin.background[1].zoom 要是 1～300 之間的數字（鋪滿的幾 %，100 剛好鋪滿），例如 100', '至少要選一張圖：背景圖或空白時的插圖',
        'contributes.skin.background.y 要是 0～100 之間的數字（0 靠左／上、100 靠右／下），例如 50', 0]);

    // S5：改做好的外觀包（D213）——editData 給表單；save 照「用圖檔做一個」的寫法蓋掉，資料夾、name、version、其他欄位不動；
    // 原本的圖沒用到、或要被不一樣的蓋掉的先丟（trash），一模一樣的留著；沒列在 package.json 的檔不動；表單不對的一個檔都不動
    const edRoot = tmpDir(), edTrash = tmpDir();
    const edDir = path.join(edRoot, 'old');
    fs.mkdirSync(edDir);
    // 手寫的舊寫法：記事本存的（BOM）、bg.png 兩張共用、九個位置＋size、background.png 的內容跟等一下要存的不一樣
    fs.writeFileSync(path.join(edDir, 'package.json'), '﻿' + JSON.stringify({ name: 'old', displayName: '舊的', version: '2.3.4', description: '手寫的', engines: { daybook: '^1.0.0' },
      contributes: { skin: { background: [{ image: 'bg.png', opacity: 0.3 }, { image: 'bg.png', position: 'bottom-right', size: 40 }, { image: 'background.png' }],
        empty: { image: 'empty.png' } }, other: 1 } }));
    fs.writeFileSync(path.join(edDir, 'bg.png'), PNG);
    fs.writeFileSync(path.join(edDir, 'background.png'), Buffer.from('舊的圖'));
    fs.writeFileSync(path.join(edDir, 'empty.png'), PNG);
    fs.writeFileSync(path.join(edDir, 'readme.txt'), '說明');
    const ex = skins.scan(edRoot, appV, null)[0];
    const ed = skins.editData(ex);
    check('S5 載進表單：資料夾、名稱、每張圖的檔名、data: 網址、欄位照讀到的（舊寫法照原樣給，換算在畫面）',
      [ex.state, ed.folder, ed.displayName, ed.background.map(b => [b.file, b.url === pngUrl, b.opacity, b.position, b.size, b.x, b.y, b.zoom]), ed.empty],
      ['disabled', 'old', '舊的', [['bg.png', true, 0.3, 'cover', 30, null, null, null], ['bg.png', true, 0.12, 'bottom-right', 40, null, null, null],
        ['background.png', false, 0.12, 'cover', 30, null, null, null]], { url: pngUrl, file: 'empty.png' }]);
    const trashed = [];
    const trash = async p => { trashed.push(path.relative(edDir, p)); fs.renameSync(p, path.join(edTrash, path.basename(p))); };
    const edFiles = () => fs.readdirSync(edDir).sort();
    check('S5 表單不對（第二張 zoom 0）：丟錯，一個檔都不動、什麼都不丟',
      [await rejects(() => skins.save(edRoot, appV, ex, { displayName: 'x', background: [{ url: pngUrl, opacity: 0.1, zoom: 100 }, { url: pngUrl, opacity: 0.1, zoom: 0 }] }, trash)),
        edFiles(), trashed],
      ['contributes.skin.background[1].zoom 要是 1～300 之間的數字（鋪滿的幾 %，100 剛好鋪滿），例如 100', ['background.png', 'bg.png', 'empty.png', 'package.json', 'readme.txt'], []]);
    await skins.save(edRoot, appV, ex, { displayName: ' 改過的 ', background: [{ url: pngUrl, opacity: 0.5, zoom: 40, x: 100, y: 100 },
      { url: 'data:image/jpeg;' + b64, opacity: 0.12, zoom: 100 }], empty: { url: pngUrl } }, trash);
    const edPkg = JSON.parse(fs.readFileSync(path.join(edDir, 'package.json'), 'utf8'));
    check('S5 存回去：package.json 的 name、version、其他欄位照舊，displayName 換掉（前後空白拿掉）、engines 換成現在的版本、contributes.skin 照表單寫（zoom）',
      [edPkg.name, edPkg.version, edPkg.description, edPkg.contributes.other, edPkg.displayName, edPkg.engines, edPkg.contributes.skin],
      ['old', '2.3.4', '手寫的', 1, '改過的', { daybook: '^' + appV },
        { background: [{ image: 'background.png', opacity: 0.5, zoom: 40, x: 100, y: 100 }, { image: 'background-2.jpg', opacity: 0.12, zoom: 100 }], empty: { image: 'empty.png' } }]);
    check('S5 圖：沒用到的 bg.png（兩張共用，丟一次）、要被不一樣的蓋掉的 background.png 先丟；一模一樣的 empty.png 留著；沒列的 readme.txt 不動',
      [trashed.sort(), fs.readdirSync(edTrash).sort(), edFiles(), fs.existsSync(path.join(edTrash, 'background.png')) && fs.readFileSync(path.join(edTrash, 'background.png'), 'utf8'),
        fs.readFileSync(path.join(edDir, 'background.png')).equals(PNG), fs.readFileSync(path.join(edDir, 'background-2.jpg')).equals(PNG)],
      [['background.png', 'bg.png'], ['background.png', 'bg.png'], ['background-2.jpg', 'background.png', 'empty.png', 'package.json', 'readme.txt'], '舊的圖', true, true]);
    const ex2 = skins.scan(edRoot, appV, null)[0];
    check('S5 存好的照手寫的規則讀得到：名稱、兩張的欄位', [ex2.state, ex2.name, ex2.displayName, ex2.background.map(b => [path.basename(b.file), b.opacity, b.zoom, b.x, b.y])],
      ['disabled', 'old', '改過的', [['background.png', 0.5, 40, 100, 100], ['background-2.jpg', 0.12, 100, null, null]]]);
    // 再存一次、拿掉插圖、背景圖剩一張（一樣的圖）：empty.png、background-2.jpg 丟掉，background.png 一模一樣留著；一張寫成物件
    trashed.length = 0;
    await skins.save(edRoot, appV, ex2, { displayName: '', background: [{ url: pngUrl, opacity: 0.2, zoom: 100 }] }, trash);
    const edPkg2 = JSON.parse(fs.readFileSync(path.join(edDir, 'package.json'), 'utf8'));
    check('S5 再存：拿掉的插圖、第二張丟掉，一樣的留著；沒填名稱是「我的外觀」；一張寫成物件',
      [trashed.sort(), edFiles(), edPkg2.displayName, edPkg2.contributes.skin], [['background-2.jpg', 'empty.png'], ['background.png', 'package.json', 'readme.txt'], '我的外觀',
        { background: { image: 'background.png', opacity: 0.2, zoom: 100 } }]);
  }
  /* 去背（見 開發筆記 D066）：純函式，給 canvas ImageData 那樣的 { data, width, height } */
  {
    const { cutout } = require(path.join(ROOT, 'src/renderer/cutout.js'));
    const mkImg = (w, h, fill) => {
      const data = new Uint8ClampedArray(w * h * 4);
      for (let p = 0; p < w * h; p++) data.set(fill(p % w, Math.floor(p / w)), p * 4);
      return { data, width: w, height: h };
    };
    const alpha = (im, x, y) => im.data[(y * im.width + x) * 4 + 3];
    const W = [255, 255, 255, 255], RED = [200, 0, 0, 255], PINK = [255, 200, 200, 255], BLUE = [0, 0, 255, 255];
    const inBox = (x, y, a, b) => x >= a && x <= b && y >= a && y <= b;
    // 7×7 白底、中間 3×3 紅色，紅色正中間一格白（被紅色圍住、不跟邊緣連著）
    const i1 = cutout(mkImg(7, 7, (x, y) => (x === 3 && y === 3 ? W : inBox(x, y, 2, 4) ? RED : W)), 40);
    check('T1 跟邊緣連著的白底變透明；紅色、被紅色圍住的白照留', [alpha(i1, 0, 0), alpha(i1, 6, 6), alpha(i1, 1, 3), alpha(i1, 2, 2), alpha(i1, 4, 4), alpha(i1, 3, 3)], [0, 0, 0, 255, 255, 255]);
    // 挨著底色、差一點點的變半透明（粉紅跟白差 55，tol 40：255×(55−40)/40 ≈ 96）
    const i2 = cutout(mkImg(5, 3, (x, y) => (y === 1 && x === 1 ? PINK : y === 1 && x > 1 && x < 4 ? RED : W)), 40);
    check('T1 挨著底色、差一點點的半透明；差很多的不動', [alpha(i2, 1, 1), alpha(i2, 2, 1), alpha(i2, 0, 1)], [96, 255, 0]);
    // 半透明的那圈不能變成通道：粉紅圍一圈，裡面的白不跟邊緣連著
    const i3 = cutout(mkImg(7, 7, (x, y) => (x === 3 && y === 3 ? W : inBox(x, y, 2, 4) ? PINK : W)), 40);
    check('T1 半透明的那圈不會讓外面的透明穿進去', [alpha(i3, 2, 2), alpha(i3, 3, 3)], [96, 255]);
    // 底色是邊緣最多的那個顏色：藍底、四個角是白的
    const corner = (x, y) => (x === 0 || x === 4) && (y === 0 || y === 4);
    const i4 = cutout(mkImg(5, 5, (x, y) => (corner(x, y) ? W : inBox(x, y, 2, 2) ? RED : BLUE)), 40);
    check('T1 底色是邊緣最多的顏色（藍）；角落的白不是底色', [alpha(i4, 1, 0), alpha(i4, 1, 1), alpha(i4, 0, 0), alpha(i4, 2, 2)], [0, 0, 255, 255]);
    // tol 0：只去掉一模一樣的顏色，也沒有半透明
    const i5 = cutout(mkImg(3, 1, x => (x === 1 ? [254, 255, 255, 255] : W)), 0);
    check('T1 tol 0：只去掉一模一樣的', [alpha(i5, 0, 0), alpha(i5, 1, 0), alpha(i5, 2, 0)], [0, 255, 0]);
    // 邊緣本來就透明：不動
    const i6 = cutout(mkImg(3, 3, (x, y) => (x === 1 && y === 1 ? W : [255, 255, 255, 0])), 40);
    check('T1 邊緣本來就都透明：不動', [alpha(i6, 0, 0), alpha(i6, 1, 1)], [0, 255]);
  }
  /* ---------- R1：拿舊記事本擴充（test 資料夾那份，見 開發筆記 D084）拆真的舊檔（只讀） ---------- */
  if (!fs.existsSync(REAL) || !fs.existsSync(REAL_EXT)) { console.log('R1 跳過：找不到 ' + (fs.existsSync(REAL) ? REAL_EXT : REAL)); return; }
  const text = fs.readFileSync(REAL, 'utf8');
  const srcLines = text.split(/\r?\n/);
  // 擴充照使用者裝的路走：先過「格式」頁貼上時的檢查，程式寫到暫存區再載入
  const extChk = require(path.join(ROOT, 'src/main/ai-ext.js')).checkReply(fs.readFileSync(REAL_EXT, 'utf8'), require(path.join(ROOT, 'package.json')).version);
  check('R0 舊記事本擴充：貼進「格式」頁的檢查會過', extChk.errors, []);
  const extFile = path.join(tmpDir(), 'index.js');
  fs.writeFileSync(extFile, extChk.code);
  const parsed = Object.values(require(extFile).formats)[0].parse(text);
  const days = parsed.days.map(d => ({ date: d.date, text: d.text, lines: d.text.replace(/\n$/, '').split('\n') }));
  // 檔尾有「週報」那行，擴充從那行起切成待處理（見 開發筆記 D019）
  const todo = parsed.todo ? parsed.todo.replace(/\n$/, '').split('\n') : [];
  if (todo.length) console.log(`R1 待辦區 ${todo.length} 行（從「週報」那行起）`);
  const dateLines = srcLines.filter(l => /^\d{1,2}\/\d{1,2}\s*$/.test(l)).length;
  check('R1 每日檔數＝原檔日期行數', days.length, dateLines);
  const keep = l => l.trim() !== '' && !/^\d{1,2}\/\d{1,2}\s*$/.test(l) && !/^-{3,}(\s*\d{4}\s*-{3,})?\s*$/.test(l);
  const want = srcLines.filter(keep);
  const got = days.flatMap(d => d.lines).concat(todo).filter(keep);
  const firstDiff = want.findIndex((l, i) => l !== got[i]);
  ok('R1 原檔每一行有字的內容都在、順序不變', want.length === got.length && firstDiff < 0,
    `原檔 ${want.length} 行、輸出 ${got.length} 行` + (firstDiff >= 0 ? `，第 ${firstDiff + 1} 行起不同：${want[firstDiff]}` : ''));
  check('R5 真檔拆出來的過得了 daybook 對擴充的檢查（日期、重複、換行），原樣不變', impUI.checkParsed(parsed), { days: parsed.days, todo: parsed.todo });
  {
    /* R7：真檔每一天「加進去」只有一筆光頭標題的日子（見 開發筆記 D063）——拆出來要是那筆＋那天原本的每一筆；再加一次一筆都不加 */
    const head = 'DMIN501020 銷貨單\n';
    const raws = t => { const ls = t.split('\n'); return parseDay(t).map(e => ls.slice(e.start, e.end + 1).join('\n')); };
    const bad = [], again = [];
    let blanks = 0;
    for (const d of days) {
      const t = d.lines.join('\n') + '\n';
      const r = impUI.mergeEntries(head, t, d.date);
      if (!same(raws(r.text), [head.trim(), ...raws(t)])) bad.push(d.date);
      if (r.text.startsWith(head + '\n')) blanks++;
      const r2 = impUI.mergeEntries(r.text, t, d.date);
      if (r2.added || r2.text !== r.text) again.push(d.date);
    }
    ok('R7 真檔每一天加進只有光頭標題的日子：每一筆都跟原本一樣', !bad.length, bad.slice(0, 5).join('、'));
    ok('R7 再加一次一筆都不加', !again.length, again.slice(0, 5).join('、'));
    console.log(`R7 ${days.length} 天加進去，要隔空行的 ${blanks} 天`);
  }

  /* 連續好幾行標題、後面接內容的分組（見 開發筆記 D009） */
  const report = [];
  let shared = 0, lastOnly = 0;
  for (const d of days) {
    const entries = parseDay(d.lines.join('\n'));
    const kinds = d.lines.map(lineKind);
    for (let i = 0; i < kinds.length; i++) {
      if (kinds[i] !== 'head') continue;
      let j = i;
      while (j + 1 < kinds.length && kinds[j + 1] === 'head') j++;
      if (j > i && kinds[j + 1] === 'body') {
        const owner = entries.find(e => e.heads.some(h => h.line === j));
        const n = owner.heads.length;
        if (n > 1) shared++; else lastOnly++;
        report.push(`${d.date} 第 ${i + 1} 行起  ${j - i + 1} 行，${n > 1 ? '後 ' + n + ' 行共用內容' : '只有最後一行拿內容'}`);
        for (let k = i; k <= j; k++) report.push(`    ${k > j - n ? '拿' : '　'}  ${d.lines[k].trim()}`);
      }
      i = j;
    }
  }
  console.log(`R1 連續標題 ${shared + lastOnly} 組：共用內容 ${shared} 組、只有最後一行拿內容 ${lastOnly} 組`);

  /* R2：真資料的搜尋、時間軸量級（見 開發筆記 D023）——只印時間，筆數跟直接 parse 的算法對 */
  {
    const sources = days.map(d => ({ src: d.date, text: d.text })).concat([{ src: 'todo', text: todo.join('\n') + '\n' }]);
    let t0 = process.hrtime.bigint();
    const idx = srch.buildIndex(sources);
    const msBuild = Number(process.hrtime.bigint() - t0) / 1e6;
    t0 = process.hrtime.bigint();
    const hits = srch.search(idx, '備料');
    const msSearch = Number(process.hrtime.bigint() - t0) / 1e6;
    // 拿真檔裡出現最多次的代號來對（執行時才挑，真檔的代號不寫進專案，見 開發筆記 D227）
    const cnt = new Map();
    for (const s of sources) for (const e of parseDay(s.text)) for (const c of new Set(e.codes.map(x => x.toUpperCase()))) cnt.set(c, (cnt.get(c) || 0) + 1);
    const [topCode, want] = [...cnt].sort((a, b) => b[1] - a[1])[0];
    const tl = srch.timelineByCode(idx, topCode);
    ok('R2 前提：最多次的代號有好幾筆', want >= 2, `${want} 筆`);
    check('R2 最多次的代號：時間軸筆數＝直接 parse 數出來的', tl.length, want);
    ok('R2 搜尋「備料」有結果', hits.length > 0);
    console.log(`R2 ${sources.length} 份建索引 ${msBuild.toFixed(1)}ms；搜尋「備料」${hits.length} 筆 ${msSearch.toFixed(1)}ms；最多次的代號時間軸 ${tl.length} 筆`);

    /* R3：真資料的自動補完候選（見 開發筆記 D031、D032、D054）——只印數量與時間 */
    t0 = process.hrtime.bigint();
    const sg = srch.suggestions(idx);
    const msSugg = Number(process.hrtime.bigint() - t0) / 1e6;
    ok('R3 最多次的代號補得出程式名稱', sg.titles.some(x => x.t.toUpperCase().startsWith(topCode + ' ')));
    console.log(`R3 自動補完候選：標題 ${sg.titles.length} 個、搜尋字 ${sg.words.length} 個、內文 ${sg.lines.length} 行，${msSugg.toFixed(1)}ms`);

    /* R4：真資料匯出全部（見 開發筆記 D035）——日期、每筆、每行內容都在，沒有多也沒有少 */
    t0 = process.hrtime.bigint();
    const md = exp.toMarkdown({ title: 'T', days: days.map(d => ({ date: d.date, text: d.text })), todo: todo.join('\n') + '\n' });
    const msExp = Number(process.hrtime.bigint() - t0) / 1e6;
    const lines = md.split('\n');
    const all = sources.map(s => parseDay(s.text));
    check('R4 日期標題數＝有內容的日子數', lines.filter(l => l.startsWith('## ') && l !== '## 待處理').length, all.slice(0, -1).filter(es => es.length).length);
    check('R4 小標題數＝標題行數', lines.filter(l => l.startsWith('### ')).length, all.flat().reduce((n, e) => n + e.heads.length, 0));
    check('R4 清單項數＝內容行數', lines.filter(l => /^\s*- /.test(l)).length, all.flat().reduce((n, e) => n + e.body.length, 0));
    console.log(`R4 匯出全部 ${lines.length} 行、${(Buffer.byteLength(md) / 1024).toFixed(0)}KB，${msExp.toFixed(1)}ms`);

    /* R8：真資料匯出全部成 Excel（見 開發筆記 D078）——一筆一列，列數＝每天的筆數、待處理的筆數 */
    t0 = process.hrtime.bigint();
    const xd = fmts.exportData({ title: 'T', from: null, to: null, all: true, days: days.map(d => ({ date: d.date, text: d.text })), todo: todo.join('\n') + '\n' });
    const xb = Buffer.from(fmts.EXPORT_FORMATS.find(f => f.id === 'xlsx').write(xd));
    const msXl = Number(process.hrtime.bigint() - t0) / 1e6;
    const sheetData = xb.toString('utf8').split('<sheetData>').slice(1).map(s => s.split('</sheetData>')[0]);   // 照工作表順序（只存不壓縮，XML 原樣在 zip 裡）
    check('R8 兩張工作表；工作紀錄的列數＝每天的筆數、待處理的列數＝待處理的筆數（扣掉欄名那列）',
      sheetData.map(s => s.match(/<row /g).length - 1), [all.slice(0, -1).flat().length, all[all.length - 1].length]);
    console.log(`R8 匯出全部成 Excel ${(xb.length / 1024).toFixed(0)}KB，${msXl.toFixed(1)}ms`);

    /* R6：真資料匯出全部再匯回（見 開發筆記 D046）——每一天、待處理的卡片都一模一樣 */
    const back = exp.parse(md);
    const withEntries = sources.filter(s => s.src !== 'todo' && parseDay(s.text).length);
    check('R6 匯回的天數＝有內容的日子數', back.days.length, withEntries.length);
    const bad = withEntries.filter(s => { const b = back.days.find(d => d.date === s.src); return !b || !same(cardsOf(b.text), cardsOf(s.text)); });
    ok('R6 每一天匯回後卡片一模一樣', !bad.length, `${bad.length} 天不一樣，第一個：${bad[0] && bad[0].src}`);
    check('R6 待處理匯回後卡片一模一樣', cardsOf(back.todo || ''), cardsOf(sources[sources.length - 1].text));
    console.log(`R6 匯回 ${back.days.length} 天，卡片 ${back.days.reduce((n, d) => n + parseDay(d.text).length, 0)} 張`);
  }
  const ri = process.argv.indexOf('--report');
  if (ri >= 0) {
    fs.writeFileSync(process.argv[ri + 1], `連續標題分組（${new Date().toISOString().slice(0, 10)}，${shared + lastOnly} 組）\n「拿」＝拿到底下那段內容（好幾行都標「拿」就是共用）\n\n` + report.join('\n') + '\n');
    console.log('R1 分組明細寫到 ' + process.argv[ri + 1]);
  }
}

(async () => {
  let code = 0;
  try {
    await run();
    console.log(`\n${pass} 條通過、${fail} 條失敗`);
    code = fail ? 1 : 0;
  } catch (e) {
    console.error('測試自己壞掉：' + (e.stack || e));
    code = 2;
  } finally {
    for (const c of children) c.kill();
    for (const d of tmps) fs.rmSync(d, { recursive: true, force: true });
  }
  process.exitCode = code;
})();
