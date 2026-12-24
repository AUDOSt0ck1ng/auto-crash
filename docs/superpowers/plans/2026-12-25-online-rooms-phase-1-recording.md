# 連線房間第一階段：錄製與播放 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 把一場比賽算完錄成一個檔案，再由任何瀏覽器播放出相同的畫面、音效、排名與結果。

**Architecture:** `record(config)` 跑完整場 `Race`，每個 tick 比對欄位，只留下變化。`playback(recording)` 建立同設定的 `Race`，把 `step()` 換成「套用下一個 tick 的錄製內容」，所以場景、音效與排名不必分辨來源。錄製在 Web Worker 執行，gzip 後就是之後要上傳的內容。

**Tech Stack:** TypeScript、Vite、`node --test`、playwright-core、瀏覽器內建 `CompressionStream`。不新增套件。

**Spec:** `docs/superpowers/specs/2026-12-25-online-rooms-design.md`（本計畫只做「順序」第 1 階段）

## Global Constraints

- 不改 `rulesets/`。單人比賽維持現在的模擬方式，結果與操作不變。
- 只錄最新規則版本（目前 v26），競速與惡搞都要支援。
- 名次、時間、得分與事件完全相同，不靠補間推測。
- 錄製檔上限 8 MB（壓縮後）。
- 錄製檔來自別人的瀏覽器，讀取時視為不可信任的資料。
- 在 `feature/online-rooms` 開發。commit 結尾加 `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`。

## 與設計文件不同的地方

設計文件寫「每秒取樣 20 次再補間」。改為：

- **連續的值**（位置、速度、胎溫等）存成折線，每個 tick 的誤差都不超過該欄位的上限。瞬移、互換位置與碰撞會自動多出轉折點，不會被補間成滑行。
- **其他的值**（狀態、次數、倒數、完賽時間）逐 tick 精確記錄。倒數欄位預測為每 tick 減 1，只存與預測不同的變化。

比固定取樣準確，也能逐 tick 驗證。Task 4 更新設計文件與實測大小。

## 欄位

| 類別 | 欄位（誤差上限） |
| --- | --- |
| 折線 | `d` `x`（0.005）、`v` `vx` `sideSpeed`（0.02）、`acceleration` `target` `demand` `capacity` `tire` `temperature` `energy`（0.05）、`draft` `slip` `gust`（0.005）、`growth`（0.0005） |
| 倒數 | `boostLeft` `spin` `recovery` `impact` `charge` `dashLeft` `pitLeft` `knock` `air` `rocket` |
| 精確 | 畫面會讀到的其餘欄位，另加整場的 `fate` 與 `pitParts` |
| 固定 | 由設定決定，不錄：`box` `edge` `stages` `model` `part` `id` `dash` `duckDash` `dashRegen` `warp` `startTick` `spec` `gear` |

固定值（例如充能剛好 100、成長剛好 1）必須還原成同一個數字，HUD 以相等判斷「就緒」。`spec` 在進站抽到零件後會變，但畫面只讀不變的 `equipment` 與 `awd`；Debug 表的「實際重量」在播放時不反映維修站零件，接受此差異。

## Review Focus

1. **亞空間跳躍、骰子互換位置**：車要瞬間換位，不可滑過去（Task 1）。
2. **惡意或損壞的錄製檔**：含 HTML 的文字、截斷、解壓後極大，一律拒絕，不可執行或當掉（Task 2）。
3. **中途加入**：一次追到第 40 秒，狀態要與從頭看到第 40 秒相同（Task 1）。
4. **日後新增車輛欄位卻忘了錄**：測試要失敗並指出欄位名稱（Task 1）。
5. **錄製失敗**：Worker 出錯時要回報錯誤，不可一直等待（Task 3）。

## 檔案

| 檔案 | 責任 |
| --- | --- |
| `src/recording/fields.ts` | 欄位分類、誤差上限、`Recording` 型別 |
| `src/recording/record.ts` | 跑完比賽並錄下 |
| `src/recording/playback.ts` | 由錄製內容產生可播放的 `Race` |
| `src/recording/pack.ts` | 壓縮、解壓與檢查 |
| `src/recording/worker.ts`、`recordInWorker.ts` | 在背景錄製 |
| `src/game/raceController.ts` | 比賽畫面可改用錄製內容 |
| `tests/recording.test.mjs`、`tests/playback-browser.mjs` | 測試 |

---

### Task 1: 錄製與播放

**Files:** Create `src/recording/fields.ts`、`src/recording/record.ts`、`src/recording/playback.ts`；Test `tests/recording.test.mjs`

**Interfaces:**
- Produces: `smooth: Record<string,number>`（欄位 → 誤差上限）、`countdown: string[]`、`exact: string[]`、`fixed: string[]`
- Produces: `type Recording={format:1,config:RaceConfig,ticks:number,lines:number[][][],changes:[tick:number,car:number,field:number,value:unknown][],fates:[tick:number,fate:Fate|null][],events:RaceEvent-like[]}`；`lines[car][field]` 為 `dt,dv` 交錯的整數
- Produces: `record(config:RaceConfig):Recording`、`playback(recording:Recording):Race`

- [ ] **Step 1: 寫會失敗的測試**，比賽組合：惡搞 10 圈、森林 4 台 3 圈（含 `warp`、`dash`、`growth`、`duck`）、工業港、夜市
  - `every tick of a playback matches the race`：現場與播放同步 `step()`，每 tick 檢查折線誤差 ≤ 上限、倒數與精確欄位 `deepEqual`、`fate` 相同、`done` 同時成立
  - `results and events are identical`：`order` 的 `id,time,hits` 與全部事件 `deepEqual`
  - `teleports are not smoothed over`：每 tick 位移超過 5 m 的時刻，播放也在同一 tick 位移，前後誤差 ≤ 上限
  - `catching up equals watching`：一次推進 4800 tick 與逐格推進的狀態 `deepEqual`
  - `every car field is classified`：`Object.keys(car)` 中沒被分類的欄位必須在測試內的「畫面不使用」清單；掃描 `src/rendering`、`src/audio`、`src/game` 讀取的車輛欄位，不得出現在該清單
- [ ] **Step 2:** `node --test tests/recording.test.mjs`，預期因找不到模組而失敗
- [ ] **Step 3: 實作。** 折線用誤差錐：從上一個轉折點維持可行斜率範圍，新的點使範圍變空就在前一 tick 收尾。值開始或停止不變時強制放轉折點。以整數儲存，單位為誤差上限的一半，錐的容許量扣掉量化誤差。`playback` 用 `new Race(config)` 再覆寫 `step`，套用狀態後才發出該 tick 的事件
- [ ] **Step 4:** 同一指令，預期全部通過
- [ ] **Step 5: Commit** `加入比賽的錄製與播放`

### Task 2: 壓縮與檢查

**Files:** Create `src/recording/pack.ts`；Test `tests/recording.test.mjs`

**Interfaces:**
- Consumes: `Recording`、`record`、`playback`
- Produces: `pack(recording):Promise<Uint8Array<ArrayBuffer>>`、`unpack(bytes:Uint8Array):Promise<Recording>`（無效時 reject `RangeError`）、`maxPacked=8*1024*1024`、`maxUnpacked=64*1024*1024`

- [ ] **Step 1: 寫會失敗的測試**
  - `packing keeps everything`：`unpack(await pack(r))` 與 `r` `deepEqual`，大小 < `maxPacked`
  - `rejects damaged or hostile recordings`：截斷、非 gzip、`format:2`、設定不合法、欄位編號超出、tick 倒退、值的型別不符、`pitParts` 名稱含 `<img onerror>`、缺完賽時間、解壓超過上限，各自 reject
- [ ] **Step 2:** 執行，預期失敗
- [ ] **Step 3: 實作。** 邊解壓邊計算大小，超過就停。設定以 `new Race(config)` 檢查。任何字串含 `< > & " '` 就拒絕，因為排名欄以 HTML 顯示
- [ ] **Step 4:** 執行，預期通過
- [ ] **Step 5: Commit** `壓縮並檢查錄製內容`

### Task 3: 在比賽畫面播放

**Files:** Create `src/recording/worker.ts`、`src/recording/recordInWorker.ts`、`tests/playback-browser.mjs`；Modify `src/game/raceController.ts`（`begin`、`seek`）、`package.json`（`test:playback`）

**Interfaces:**
- Consumes: `record`、`pack`、`unpack`、`playback`
- Produces: `recordInWorker(config:RaceConfig):Promise<Uint8Array<ArrayBuffer>>`；`start` 的 `Cast` 增加 `recording?:Recording`，有值時播放它而不模擬
- 開發伺服器網址加 `?playback` 時，單人比賽先錄再播，用來試看與測試。正式版不含此開關

- [ ] **Step 1: 寫會失敗的瀏覽器測試**，使用 Vite 開發伺服器與已安裝的瀏覽器，沒裝的明確印出略過
  - 同一份錄製檔在各瀏覽器播放，逐 tick 狀態的雜湊、名次、時間、事件全部相同
  - `/?playback` 開一場惡搞並播到結算，沒有頁面錯誤，結算名次與錄製內容相同
  - 錄製不合法的設定時 `recordInWorker` 會 reject
- [ ] **Step 2:** `npm run test:playback`，預期失敗
- [ ] **Step 3: 實作**
- [ ] **Step 4:** `npm run test:playback`，預期通過
- [ ] **Step 5: Commit** `比賽畫面可以播放錄製內容`

### Task 4: 量測與收尾

- [ ] 量測設計文件表格中的三種比賽：大小與錄製時間，更新「錄製內容」一節與取樣方式
- [ ] 同一場比賽在同一時間點，現場與播放各截一張圖比對
- [ ] `npm test`、`npm run lint`、`npm run build`、`npm run test:browser` 全部通過
- [ ] **Commit** `更新錄製方式與實測大小`
