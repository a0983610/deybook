# daybook 擴充頁：給 agent 的說明

這個資料夾是 daybook（工作流水帳的桌面程式）的一個**擴充頁**：daybook 左邊的頁籤列多一顆，點了中間換成這裡的畫面。
你要做的是照使用者要的功能改這個資料夾裡的檔。**看這份說明和這個資料夾就夠了，不用、也不要去讀 daybook 的原始碼。**

- 這份照 daybook {{version}} 寫（擴充頁介面第 1 版，試用中：之後的 daybook 改到舊的擴充不能用時，`engines.daybookPage` 會跳號，「擴充…」會寫版本不合）。
- 檔案：`package.json`（擴充的資料）、`index.js`（後台）、`page.html`（畫面）。`AGENTS.md`、`CLAUDE.md` 是說明，daybook 不讀，留著沒關係。
- 要加檔就放在這個資料夾裡（css、js、圖、字型、`node_modules`），用相對路徑。

## 怎麼試

這個資料夾就在 daybook 的擴充頁資料夾裡（`%APPDATA%\daybook\page-extensions\<name>\`），改了不用重新安裝。你沒辦法操作 daybook 的畫面：改完請使用者照下面做，再跟你說看到什麼。

1. 第一次：daybook 齒輪「設定」→「擴充…」，這個擴充按「啟用」→「確定啟用」，頁籤列多一顆。
2. 改了任何檔（包括 `package.json` 的頁籤名稱、加一頁）：在那顆頁籤上按右鍵「重新載入」，後台重開、畫面重新載入、清單重讀。
3. 改了 `version`：頁籤會不見，到「擴充…」再按一次「啟用」。`package.json` 寫壞了也會不見，「擴充…」那一列寫「壞掉：原因」。

後台的指令可以先自己用 Node 叫叫看（見最後〈自己先驗〉）。

## 一頁分兩半

| | 畫面 `page.html` | 後台 `index.js` |
|---|---|---|
| 跑在哪 | daybook 裡的沙盒 iframe（網址 `extpage://<name>/page.html`） | 獨立的 Node 程序（daybook 內建的） |
| 能做什麼 | 顯示、互動、localStorage（每個擴充一份） | 使用者帳號能做的都能做：讀寫檔案、跑別的程式（git 之類）、連網 |
| 不能做什麼 | 連網、讀檔、跑程式（見〈畫面的限制〉） | 沒有畫面；`console.log` 使用者看不到 |
| 什麼時候跑 | 點開頁籤才載入；切到別的頁籤還留著（捲到哪、輸入的字都在） | 第一次點開頁籤才開；切走照樣跑；關掉 daybook、停用擴充才停 |

畫面要的資料一律跟後台要：`daybook.call('指令', args)` → 後台 `commands` 裡的同名函式 → 回的東西傳回畫面。
後台也能主動送：`ctx.post('事件', data)` → 畫面 `daybook.on('事件', fn)`。

## package.json

```json
{
  "name": "{{name}}",
  "displayName": "{{name}}",
  "version": "1.0.0",
  "main": "index.js",
  "engines": { "daybook": "^{{version}}", "daybookPage": 1 },
  "contributes": {
    "pages": [
      { "id": "main", "label": "{{name}}", "page": "page.html", "icon": "icon.svg" }
    ]
  }
}
```

| 欄位 | 意思 |
|---|---|
| `name` | 擴充的代號，也是資料夾名稱：**不要改**（改了就變成另一個擴充：要重新啟用，存的東西在舊名字那邊） |
| `displayName` | 「擴充…」清單上的名稱，照使用者要的改 |
| `version` | `x.y.z`；改了要再啟用一次 |
| `main` | 後台的程式檔，省了是 `index.js` |
| `engines.daybook` | `^X.Y.Z`：daybook 的第一碼要一樣、版本不比它舊才能用。照建立時寫的就好，不要改低 |
| `engines.daybookPage` | 擴充頁介面的版本，現在是 `1` |
| `contributes.pages` | 一頁一筆，一頁就是頁籤列一顆：`id`（英文小寫、數字、`-`，不重複）、`label`（頁籤的名稱，照使用者要的改）、`page`（畫面的 `.html`，相對路徑）、`icon`（可省：頁籤的圖示 `.svg`，照形狀用頁籤列的顏色畫，svg 自己的顏色沒用；省了是一塊拼圖）。`page`、`icon` 寫了檔案就要在，不然整個擴充算壞掉。好幾頁共用同一個後台 |

不能寫 `importFormats`、`exportFormats`（那是匯入、匯出格式的擴充，另一種東西，寫了這個擴充就算壞掉）。

## 後台（index.js）

```js
module.exports = {
  activate(ctx) { },                       // 可省：後台開好時跑一次（可以 async）
  commands: {                              // 畫面叫得到的指令（可以 async）
    async list(args, ctx) { return [ … ]; },
  },
};
```

- 寫 CommonJS（`require`、`module.exports`）。Node 內建的模組都能用；要 npm 套件就在這個資料夾 `npm install`，`node_modules` 在這個資料夾裡就 `require` 得到。
- `ctx`：`name`（擴充的 name）、`dataDir`（給這個擴充存東西的資料夾 `%APPDATA%\daybook\page-extension-data\<name>\`，開後台時建好；刪掉擴充也不會刪）、`post(事件, data)`（送給畫面）。
  要記的東西（設定、快取）存在 `dataDir`，不要寫進這個資料夾（重新安裝會整個換掉）。
- `args` 是畫面傳來的（沒傳是 `null`）。回的東西、`post` 的 data 都照 JSON 轉過再傳：函式、`undefined` 會不見，`BigInt`、繞圈的物件轉不過去會變成錯誤。
- 丟 `Error`：畫面那邊 `daybook.call` 會 reject，訊息寫是哪個擴充、哪個指令，後面接你的訊息。給使用者看的錯誤寫清楚一點。
- 時間限制：
  - `activate` 要在 10 秒內跑完，不然後台會被停掉、畫面叫指令都回錯。要花時間的（例如第一次抓資料）不要 `await` 在 `activate` 裡，開個非同步的去做、做完 `ctx.post`。
  - 一個指令最多等 30 秒，超過畫面那邊收到錯誤（後台不關，別的指令照樣能叫）。更久的（例如 `git fetch`、大量讀檔）先回，做完用 `ctx.post` 通知畫面。
- 後台結束了（`process.exit`、程序當掉）：等著的指令都回錯、畫面收到 `daybook.onExit`；下次叫指令會開一個新的。
- 除錯：`console.log` 使用者看不到。要看就把訊息回給畫面（指令回傳、`ctx.post`），或寫一個 log 檔到 `dataDir`。

## 畫面（page.html）

在自己的程式前面載入 daybook 給的 `page.js`，就有 `window.daybook`：

```html
<script src="/_daybook/page.js"></script>
<script>
  daybook.call('list', { all: true }).then(r => { … }, e => { … });   // 叫後台的指令；回 Promise，出錯 reject（e.message 寫原因）
  const off = daybook.on('changed', data => { … });                   // 後台 ctx.post('changed', data) 送來的；回的函式叫了就不收
  daybook.onExit(code => { … });                                     // 後台結束了（當掉、被停掉）；下次 call 會開一個新的
  daybook.pickFolder('選一個資料夾').then(dir => { … });             // 跳選資料夾的視窗，回路徑，取消是 null
  daybook.toast('好了');                                             // daybook 下面跳提示
</script>
```

只有這五個。要選檔案、存檔、讀檔：叫後台做（路徑可以先用 `pickFolder` 選資料夾，或讓使用者在畫面上打）。

**顏色、字型跟著 daybook**（黑暗模式、外觀頁選的字型）：`<html>` 上有這幾個 CSS 變數，直接拿來用，不要自己寫死顏色：

| 變數 | 是什麼 |
|---|---|
| `--daybook-bg` | 底色 |
| `--daybook-panel` | 側欄的底色（卡片、按鈕的底） |
| `--daybook-text` | 字 |
| `--daybook-muted` | 淡字 |
| `--daybook-accent` | 強調色 |
| `--daybook-line` | 框線 |
| `--daybook-font` | 介面字型 |
| `--daybook-mono` | 內容字型（等寬） |
| `--daybook-size` | 內容字的大小 |

`<html>` 的 `data-daybook-theme` 是 `light` 或 `dark`（要分開寫樣式時用）。這些在 `page.js` 載入後才送到，剛載入的一瞬間還沒有；之後使用者切黑暗模式、換字型會自己更新。

### 畫面的限制

畫面有 CSP 和沙盒，下面這些**做不到**，寫了不會動（也不會跳錯給使用者看）：

- **連網**：`fetch`、XHR、WebSocket 都不行，**連這個資料夾裡自己的檔也 `fetch` 不到**（例如 `fetch('./data.json')`）。資料一律跟後台要。
- **外面的程式、樣式、字型、圖**：CDN 的都載不到。套件下載下來放進這個資料夾，用相對路徑載入；圖、字型可以用 `data:` 網址。
- **`eval`、`new Function`**：不能用（有些套件、範本引擎會用到，選套件時注意）。
- **再開 iframe**：不行。
- **`alert`、`confirm`、`prompt`**：沒作用。要問使用者就在畫面上自己做。
- **表單送出、下載**（`<form>` submit、`<a download>`）：不行。存檔交給後台。
- `_daybook/` 是 daybook 留著的路徑，資料夾裡不要用這個名字。

可以做的：

- `<script>`、`<style>` 寫在 html 裡，或放成檔案用相對路徑載入。
- localStorage（每個擴充一份，同一個擴充的好幾頁共用）。
- 網頁裡的連結（http、https、mailto）：使用者點了用瀏覽器開，網頁不會換走；程式自己開的不算。
- 快捷鍵：Ctrl+1～9、Alt+1～9（換頁籤）、F1（快捷鍵表）、Ctrl+W 被 daybook 拿去用了，不要拿來當自己的快捷鍵；其他的可以用。

## 不要做的事

- 不要讀、改 daybook 的原始碼、設定檔（`%APPDATA%\daybook\settings.json`）、使用者的紀錄資料夾：擴充頁第 1 版沒有開放讀 daybook 的紀錄。
- 不要改 `name`、不要把 `engines` 改低（見〈package.json〉）。
- 後台有使用者帳號的全部權限：刪檔、改別的程式的資料之前，先跟使用者確認。

## 自己先驗

daybook 的畫面你看不到，後台可以先用電腦上的 Node 直接叫（版本不一定跟 daybook 裡的一樣，骨架的 `hello` 指令會回 daybook 裡的 Node 版本）：

```sh
node --check index.js
node -e "const m = require('./index.js'); const ctx = { name: 'test', dataDir: require('os').tmpdir(), post: (e, d) => console.log('post', e, d) }; Promise.resolve(m.activate && m.activate(ctx)).then(() => m.commands.hello({ who: 'test' }, ctx)).then(r => console.log(JSON.stringify(r)))"
```

`package.json` 寫得對不對：請使用者打開「擴充…」看這一列，壞掉的會寫原因。畫面的樣子、互動：請使用者重新載入後跟你說，或截圖給你。
