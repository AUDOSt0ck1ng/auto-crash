# 實況轉播（AI 主播）Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 開賽前預先跑完比賽、請本機 agent 寫講稿、edge-tts 轉成逐句 mp3，比賽中依時間點播放加字幕，結束後可合併成單一 mp3。

**Architecture:** 純邏輯放 `commentary.ts`（摘要、時間表、快取鍵，前後端與測試共用）；伺服器端 `commentary.mjs` 是 Vite 外掛，負責呼叫 agent 與 uv 腳本並快取到 `data/commentary/<key>/`；`tools/commentary_tts.py` 是 uv 腳本（逐句 TTS 與合併）；畫面接線在 `broadcast.ts` 與 `main.ts`。

**Tech Stack:** TypeScript、Vite 8 外掛、Node 24 `node:test`（可直接 import `.ts`）、`node:child_process`、uv + Python（`edge-tts`、`imageio-ffmpeg`）、Web Audio。

**Spec:** `docs/superpowers/specs/2026-12-21-live-commentary-design.md`

## Global Constraints

- 功能預設**關閉**；關閉時不得發出任何 `/api/commentary` 請求，也不得延遲開賽。
- 不改任何 `rulesets/` 內容（不改模擬結果，不開新規則版本）。
- 端點只存在 Vite dev／preview 伺服器；同源檢查與 `favoritesDb.mjs` 的 `handle` 相同（`Origin` 的 host 不等於 `Host` 回 403）。
- 前端只能送 `agent` 名稱，必須是設定檔 `agents` 的鍵；不接受任何指令或路徑。
- 設定檔 `data/commentary.json`，第一次讀取時以預設值建立；預設值：`agent:"claude"`、`voice:"zh-TW-YunJheNeural"`、`rate:"+10%"`、`pitch:"+0Hz"`、`persona:"熱血體育台主播，語氣激昂、偶爾吐槽，用台灣用語"`、`timeoutSec:180`。
- TTS 指令也寫在設定檔：`tts:{command:"uv",args:["run","tools/commentary_tts.py"]}`（取代 spec 中的 `"uv":"uv"` 欄位，讓測試能換成假指令）。
- 快取鍵：`JSON.stringify(config)` 的 SHA-256 十六進位前 16 碼。
- 播放時間軸以「GO」為 0 秒（`race.tick/hz`）。
- 落後門檻：開播時間比預定 `t` 晚超過 **4 秒**就丟掉該句。
- 跑馬燈文字「正在找主播…」，失敗訊息「主播請假了」，結算按鈕「下載轉播音軌」，選單開關「實況轉播」。
- 介面文字一律繁體中文；樣式需在三套主題下都可讀（沿用既有 CSS 變數）。

## Review Focus

1. **Agent 回傳夾雜文字或 code fence 的 JSON**（例如 ```` ```json [...] ``` ```` 前後有說明）→ 應抽出第一個 JSON 陣列照常使用；完全解析不出才重試一次，再失敗回錯誤。（Task 3 `extractLines` 測試）
2. **Agent 給的 `t` 亂序、負數、超出比賽長度、或 text 空白** → 排序、夾到 `[0, 比賽秒數]`、丟掉空句。（Task 1 `schedule`／Task 3 `cleanLines` 測試）
3. **使用者在生成中按「跳過」或「中斷比賽」** → 比賽照常開始／回車庫，之後回來的結果不得播放到別場或已離開的畫面。（Task 5 以 race token 比對，手動驗證）
4. **同一場同時送兩次生成**（連按重播）→ 伺服器以 key 共用同一個進行中的 Promise，不重複花 token。（Task 3 測試）
5. **agent 指令不存在或逾時** → 狀態端點回報 `found:false`；生成回 502 且帶錯誤訊息，前端照常開賽。（Task 3 測試）

---

### Task 1: 純邏輯 `commentary.ts`

**Files:**
- Create: `commentary.ts`
- Test: `commentary.test.mjs`
- Modify: `package.json`（`test` script 加入 `commentary.test.mjs`）

**Interfaces:**
- Produces:
  - `type Line={t:number,text:string}`、`type Clip=Line&{file:string,duration:number}`、`type Slot=Clip&{start:number}`
  - `type Digest={laps:number,trackLength:number,duration:number,cars:{id:number,name:string,model:string,skill?:string}[],events:{t:number,type:string,car:string,other?:string,detail?:string}[],lapOrder:{lap:number,order:string[]}[],results:{name:string,time:number,hits:number}[]}`
  - `digest(sim:Simulator,config:RaceConfig,names:string[]):Digest` — 用 `new sim.Race(structuredClone(config))`，訂閱 `OnOvertake`、`OnCollision`、`OnSkillActivate`、`OnSkillEnd`、`OnFinalLap`（不收 `OnMiss`、`OnSkillCharge`、`OnEnterSlipstream`），`step()` 直到 `done`；`t=tick/hz` 取兩位小數；領先車每跨過一圈記一次 `lapOrder`；`duration` = 最後一台完賽秒數。
  - `schedule(clips:Clip[],lateLimit=4):Slot[]` — 依 `t` 排序；`start=max(t, 上一句 start+duration)`；`start-t>lateLimit` 則丟棄（不推進時間）。
  - `raceKey(config:RaceConfig):Promise<string>` — `crypto.subtle` SHA-256，前 16 個十六進位字元。

- [ ] **Step 1: Write failing tests** in `commentary.test.mjs`:
  - `schedule queues overlapping lines`：`[{t:0,duration:3},{t:1,duration:2}]` → starts `[0,3]`。
  - `schedule drops lines more than 4 s late`：`[{t:0,duration:10},{t:2,duration:1},{t:11,duration:1}]` → 留下 t=0（start 0）與 t=11（start 11），t=2 被丟。
  - `schedule sorts by t`：輸入 t `[5,1]` → 輸出 t `[1,5]`。
  - `digest is deterministic and ends with results`：`digest(v23sim, solo(7,0), ['赤焰','海浪','芒果','葡萄'])` 跑兩次 `deepEqual`；`results.length===config.cars.length`；`events` 依 `t` 非遞減；`duration>0`。
  - `digest does not change the race`：同 config 跑一般 `Race` 的 `order` 與 digest 的 `results` 名次一致。
  - `raceKey is 16 hex chars and stable`：同 config 相同、改 seed 不同、`/^[0-9a-f]{16}$/`。
- [ ] **Step 2: Run** `node --test commentary.test.mjs` → FAIL（module not found）。
- [ ] **Step 3: Implement** `commentary.ts`（只 import `rulesets/index.ts` 的型別與 `race.ts` 的 `hz`；不得碰 DOM）。
- [ ] **Step 4: Run** `node --test commentary.test.mjs` → PASS；`npm test` → 全部 PASS。
- [ ] **Step 5: Commit** `git add commentary.ts commentary.test.mjs package.json && git commit -m "Add commentary digest and playback schedule"`

### Task 2: uv TTS 腳本 `tools/commentary_tts.py`

**Files:**
- Create: `tools/commentary_tts.py`

**Interfaces:**
- Produces（stdin 讀 JSON，stdout 寫 JSON，錯誤時 exit code ≠ 0、stderr 為訊息）：
  - `uv run tools/commentary_tts.py speak <outDir>`，stdin `{voice,rate,pitch,lines:[{t,text}]}` → 產生 `<outDir>/00.mp3`…，stdout `[{t,text,file:"00.mp3",duration:秒}]`。長度用 `imageio_ffmpeg` 的 ffmpeg 讀 `-i` 輸出的 `Duration` 取得；最多 4 句並行。
  - `uv run tools/commentary_tts.py merge <dir> <out.mp3>`，stdin `[{file,start}]` → ffmpeg `adelay`＋`amix=normalize=0` 輸出 `out.mp3`（mono 24 kHz），stdout `{"file":"full.mp3"}`。
- 檔頭 PEP 723：`requires-python = ">=3.10"`、`dependencies = ["edge-tts>=7", "imageio-ffmpeg>=0.5"]`。

- [ ] **Step 1: Write the script.**
- [ ] **Step 2: Smoke test speak**（需網路）：
  `echo '{"voice":"zh-TW-YunJheNeural","rate":"+10%","pitch":"+0Hz","lines":[{"t":0,"text":"比賽開始！"},{"t":3,"text":"赤焰超車了！"}]}' | uv run tools/commentary_tts.py speak "$SCRATCH/tts"`
  Expected：stdout 兩筆、`duration` 介於 0.5 與 5、兩個 mp3 存在。
- [ ] **Step 3: Smoke test merge**：`echo '[{"file":"00.mp3","start":0},{"file":"01.mp3","start":3}]' | uv run tools/commentary_tts.py merge "$SCRATCH/tts" "$SCRATCH/tts/full.mp3"` → `full.mp3` 存在且長度約 3 秒＋第二句長度。
- [ ] **Step 4: Commit** `git add tools/commentary_tts.py && git commit -m "Add edge-tts speak and merge script run by uv"`

### Task 3: 伺服器外掛 `commentary.mjs`

**Files:**
- Create: `commentary.mjs`
- Test: `commentary.server.test.mjs`（含 fixture：`test/fake-agent.mjs`、`test/fake-tts.mjs`）
- Modify: `vite.config.mjs`（`plugins:[favoritesPlugin(),commentaryPlugin()]`）、`package.json`（test 加入）

**Interfaces:**
- Consumes: Task 1 的 `schedule`（import `./commentary.ts`）、Task 2 的 CLI 介面。
- Produces:
  - `openCommentary({file='data/commentary.json', root='data/commentary'}={})` → `{config(), status():Promise<{enabled:true,agent:string,agents:{name:string,found:boolean}[],tts:boolean,configFile:string}>, generate(key,digest,agent):Promise<Clip[]>, merge(key):Promise<string /*full.mp3 path*/>, file(key,name):string|null}`
  - `extractLines(text:string):Line[]` — 去 code fence，取第一個 `[` 到對應 `]` 解析。
  - `cleanLines(lines, duration):Line[]` — 丟空白 text、t 夾到 `[0,duration]`、排序、text 截 60 字。
  - `prompt(digest, persona):string` — 繁中提示詞，要求只輸出 JSON 陣列、每句約 30 字內、間隔約 3 秒以上、涵蓋起跑／超車／碰撞／技能／最後一圈／衝線／總結。
  - `handle(store,req,res)`，掛在 `/api/commentary`：
    - `GET /status` → status
    - `POST /` body `{key,digest,agent}` → 200 `{lines:Clip[]}`（`file` 轉成 `/api/commentary/<key>/<file>` URL）；key 不符 `/^[0-9a-f]{16}$/` 或 agent 不在設定 → 400；agent／TTS 失敗或逾時 → 502 `{error}`
    - `GET /<key>/<NN.mp3|full.mp3>` → `audio/mpeg`
    - `POST /<key>/merge` → 200 `{url}`
  - `commentaryPlugin()` — 同 `favoritesPlugin` 的 `configureServer`/`configurePreviewServer` 掛法。
- 子程序：`spawn(command,args,{cwd:os.tmpdir(), shell:process.platform==='win32', windowsHide:true})`，提示詞寫入 stdin；逾時 `timeoutSec` 後 kill。`found` 以 `where`（Windows）／`which` 檢查，絕對路徑則用 `existsSync`。
- 快取：`<root>/<key>/script.json`；進行中的 `Map<key,Promise>` 共用。

- [ ] **Step 1: Write failing tests**（設定檔用 `mkdtemp` 暫存資料夾；`agents.fake={command:process.execPath,args:['test/fake-agent.mjs']}`；`tts={command:process.execPath,args:['test/fake-tts.mjs']}`；fake-agent 回 ```` ```json [{"t":1,"text":"起跑！"},{"t":-5,"text":"x"},{"t":2,"text":"  "}] ``` ```` 並在 env `FAKE_AGENT_COUNT` 檔案記錄呼叫次數；fake-tts `speak` 寫空 mp3 並回 duration 1，`merge` 寫 `full.mp3`）：
  - `creates default config on first read`：檔案不存在 → 建立，`agent==='claude'`、`voice==='zh-TW-YunJheNeural'`、`timeoutSec===180`。
  - `extractLines handles fences and prose`：`'好的：\n```json\n[{"t":1,"text":"a"}]\n```'` → `[{t:1,text:'a'}]`；`'沒有陣列'` → throw。
  - `cleanLines clamps sorts and drops blanks`：上面 fake 輸出、duration 10 → `[{t:0,text:'x'},{t:1,text:'起跑！'}]`。
  - `generate caches and shares in-flight calls`：同 key 同時呼叫兩次＋之後再一次 → agent 只被呼叫 1 次；`script.json` 存在。
  - `rejects unknown agent and bad key`：HTTP POST `agent:'rm'` → 400；key `'../x'` → 400。
  - `refuses other origins`：`Origin: http://evil.test` → 403。
  - `missing agent command is reported`：agents.ghost 指向不存在的路徑 → status 中 `found:false`；generate 回 502。
  - `timeout kills the agent`：fake-agent 帶參數 `sleep`、`timeoutSec:1` → 502 於 3 秒內。
  - `merge writes full.mp3 from schedule`：generate 後 merge → 回 URL，檔案存在，fake-tts 收到的 stdin 等於 `schedule(clips)` 的 `{file,start}`。
- [ ] **Step 2: Run** `node --test commentary.server.test.mjs` → FAIL。
- [ ] **Step 3: Implement** `commentary.mjs`、fixtures、`vite.config.mjs` 註冊。
- [ ] **Step 4: Run** `node --test commentary.server.test.mjs` → PASS；`npm test` → 全部 PASS。
- [ ] **Step 5: Real agent smoke**：`npm run dev` 後 `curl -s localhost:5173/api/commentary/status` → claude、codex 皆 `found:true`、`tts:true`。
- [ ] **Step 6: Commit** `git add commentary.mjs commentary.server.test.mjs test/ vite.config.mjs package.json && git commit -m "Add commentary server: agent script, edge-tts clips, cache and merge"`

### Task 4: 播放與音效整合 `broadcast.ts` + `sound.ts`

**Files:**
- Create: `broadcast.ts`
- Modify: `sound.ts`（新增 export）

**Interfaces:**
- Consumes: Task 1 `schedule`/`raceKey`/`digest`、Task 3 端點。
- Produces:
  - `sound.ts`: `loadVoice(url:string):Promise<AudioBuffer|undefined>`（無 AudioContext 時 undefined）、`playVoice(buffer:AudioBuffer):()=>void`（接到 `master`，跟隨靜音；回傳停止函式）。
  - `broadcast.ts`:
    - `settings():{on:boolean,agent:string}`／`saveSettings(s)`，localStorage key `auto-crash.commentary`，預設 `{on:false,agent:'claude'}`。
    - `fetchStatus():Promise<Status|null>`（非 200 或網路錯誤 → null，代表靜態版）。
    - `prepare(sim,config,names,agent,signal:AbortSignal):Promise<Broadcast>` — 摘要 → POST → 下載並解碼全部音檔 → `schedule`。
    - `class Broadcast{key:string; slots:Slot[]; update(seconds:number):string|undefined /*回傳目前字幕*/; stop():void; merge():Promise<string /*url*/>}` — `update` 在 `seconds>=slot.start` 時播放尚未播的句子；字幕顯示到 `start+duration`。

- [ ] **Step 1: Implement** 上述（DOM／Web Audio 無法在 node:test 測；邏輯已在 Task 1 測過）。
- [ ] **Step 2: Run** `npm run build` → tsc 無錯誤。
- [ ] **Step 3: Commit** `git add broadcast.ts sound.ts && git commit -m "Add broadcast playback with subtitles"`

### Task 5: 畫面接線 `main.ts` + `style.css`

**Files:**
- Modify: `main.ts`（選單、`start()`、`frame()`、結算畫面、中斷）、`style.css`

**Interfaces:**
- Consumes: Task 4 全部。

行為：
- 選單 `#menuList` 在「介面風格」上方加「實況轉播」區塊：開關按鈕（`aria-pressed`）、agent `<select>`（選項來自 status 的 `agents`，找不到的標「未安裝」並 disabled）、設定檔路徑小字。`fetchStatus()` 為 null 時整塊 disabled 並顯示「需用 npm run dev 開啟」。
- `start()`：開關開啟時，先顯示 `<div class="broadcastWait"><div class="marquee"><span>正在找主播…</span></div><button>跳過</button></div>`，`await prepare(...)` 完成後才設定 `last=performance.now()+3000`、`active=true` 開始倒數。跳過或失敗（顯示「主播請假了」1.5 秒）都照常開賽。用遞增的 race token；token 變了就丟棄結果並 `abort`。開關關閉時流程與現在完全相同。
- `frame()`：`active` 時 `broadcast?.update(race.tick/hz)`，字幕寫入 `#caption`（`aria-live="polite"`，在 footer 上方）。
- 中斷比賽、回車庫：`broadcast?.stop()`。
- 結算：有 broadcast 時在 `.resultActions` 加「下載轉播音軌」，按下後顯示「合併中…」，完成用 `<a download="auto-crash-commentary-<key>.mp3">` 下載。
- 重播（`#replay`）沿用同一流程，命中快取時跑馬燈只會閃一下。

- [ ] **Step 1: Implement**。
- [ ] **Step 2: Run** `npm run build` → PASS；`npm test` → PASS。
- [ ] **Step 3: Manual check**（`npm run dev`，瀏覽器）：開關預設關、關閉時 Network 無 `/api/commentary`；開啟後跑馬燈出現、按跳過可立即開賽；用 claude 跑一場 2 圈比賽，聽得到語音、字幕同步；按重播立即開始（快取）；下載轉播音軌可播放；三套主題下跑馬燈與字幕可讀；切到 codex 再跑一場。
- [ ] **Step 4: Commit** `git add main.ts style.css && git commit -m "Wire live commentary into menu, race start and results"`

### Task 6: 文件

**Files:**
- Modify: `AGENTS.md`（一行：實況轉播設定在 `data/commentary.json`，需 uv；細節見 spec）

- [ ] **Step 1: Edit**，**Step 2: Commit** `git commit -am "Document live commentary setup"`
