# 連線房間第二階段：多人比賽畫面 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** 比賽畫面能顯示每位玩家的名字與造型，「你」可以是任何一台車，也可以只是觀戰。先用假玩家，不需連線。

**Architecture:** 新增 `Lineup`（我是哪一台、每台車的名字與外觀、是否真人），由開賽時傳入。比賽畫面、抽籤、音效、結算與紀錄都從它讀取，沒有傳入時就是現在的單人陣容。

**Tech Stack:** TypeScript、Three.js、Vite、`node --test`、playwright-core。不新增套件。

**Spec:** `docs/superpowers/specs/2026-12-25-online-rooms-design.md`（本計畫只做「順序」第 2 階段）

## Global Constraints

- 不改 `rulesets/`。單人的畫面、文字與舊紀錄維持不變。
- 玩家名字最長 12 字，一律當純文字顯示。單一造型上限 400 KB，無效時用車款預設外觀。
- 別人的造型只在記憶體中使用，不寫入收藏，也不可影響同 ID 的本機造型。
- 介面只用主題變數，三種風格在 1280×800 與 1080×1920 都不可溢出或遮擋。
- commit 結尾加 `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`。

## 決定

- 座位編號就是車輛編號。出賽準備與格納庫永遠把自己的車放在 0 號展示位，所以 `garage.ts`、`collection.ts`、`hangar.ts` 不必改成可指定車號，只有比賽中才用座位。
- 隊伍顏色固定（0–3 號藍、4–7 號紅），大家看到的一樣；「我方／敵方」依自己的隊伍決定，比分把自己的隊伍放前面。觀戰者看到「藍隊／紅隊」。
- 電腦車標示「(電腦)」，單人比賽不標示。多人的競速型也顯示名牌。
- 多人比賽沒有 AI 實況。
- 「離開比賽」「回房間」等按鈕屬於第 4 階段。

## Review Focus

1. **名字含 HTML、控制字元或 12 個寬字**：原樣顯示、不執行、不撐破排名欄（Task 1、3）。
2. **多人賽後再開單人賽**：第 2–8 台不可殘留別人的造型與動物（Task 2、3）。
3. **別人的造型與我收藏的同 ID 但內容不同**：各自顯示正確（Task 1、3）。
4. **我在紅隊或觀戰**：隊名、比分、圈數與完賽音效以正確的車為準（Task 2、3）。
5. **舊紀錄、損壞的玩家資料**：舊紀錄照常重播；損壞時退回預設名字，不丟掉整筆紀錄（Task 1）。

---

### Task 1: 陣容與紀錄

**Files:** Create `src/game/lineup.ts`、`tests/lineup.test.mjs`；Modify `src/history/history.ts`、`src/ui/chrome.ts`（`names` 移到 lineup.ts 再匯出）

**Interfaces（Produces）:**
- `type Look={paint:Paint,card?:SkinCard}`、`type Lineup={me:number,names:string[],looks:(Look|undefined)[],humans?:boolean[]}`；`me=-1` 為觀戰，`humans` 只有多人比賽才有
- `soloLineup(paint?:Paint):Lineup`、`cleanName(raw:unknown):string`、`html(text:string):string`、`teamLabels(lineup):[string,string]`、`readLook(raw:unknown,model:Model):Look`（無效時丟錯）、`seatPlayers(config:RaceConfig,seats:(CarConfig|undefined)[]):RaceConfig`、`lineupOf(record:RaceRecord):Lineup`
- `RaceRecord.players?:{me:number,names:string[],humans:boolean[]}`；`createRecord(config,race,savedAt,look,lineup?)`

- [x] 寫會失敗的測試（`cleanName`、`html`、`teamLabels`、`readLook` 拒絕無效／過大／未附造型卡、同 ID 不互相影響、`seatPlayers` 只換指定座位、紀錄往返、損壞的 `players` 被捨棄）
- [x] `node --test tests/lineup.test.mjs` 失敗 → 實作 → 通過
- [x] Commit `加入多人比賽的陣容資料`

### Task 2: 比賽畫面使用陣容

**Files:** Modify `src/rendering/scene.ts`、`src/rendering/chaosScene.ts`、`src/game/raceController.ts`、`src/game/results.ts`、`src/audio/sound.ts`、`src/garage/garage.ts`（`showDraw`）、`src/history/historyDialog.ts`、`src/styles/race.css`、`src/garage/gridDraw.css`

**Interfaces:**
- `applyPaint(id,paint,seat?,card?)` 直接使用傳入的造型卡；`resetPaint(id)` 還原預設外觀；`setSigns(names:readonly string[],always:boolean)`
- `start(config,save,lineup?,replay,cast)` 取代原本的 `look` 參數；`raceSound(race,id,overview,remaining,home)`；`showDraw(config,start,lineup?)`

- [x] 實作，`npx tsc --noEmit` 與 `npm test` 通過
- [x] Commit `比賽畫面顯示每位玩家的名字與造型`

### Task 3: 假玩家與畫面檢查

**Files:** Create `src/dev/fakeRoom.ts`、`tests/players-browser.mjs`；Modify `src/garage/garage.ts`、`package.json`（`test:players`）

**Interfaces:** 開發伺服器網址加 `?players`（預設 5 號車）、`?players=0`～`7` 或 `?players=watch`，按開始比賽時換成假房間。正式版不含此開關

- [x] 瀏覽器測試：抽籤、排名、名牌、跟拍、結算、重播都用玩家名字；名字中的 HTML 沒有變成元素；三種主題 × 兩種尺寸無溢出；多人賽後單人賽沒有殘留造型；觀戰與紅隊的隊名
- [x] 截圖逐一檢視
- [x] `npm test`、lint、build、`test:browser`、`test:playback` 通過
- [x] Commit `加入假玩家以檢查多人比賽畫面`
