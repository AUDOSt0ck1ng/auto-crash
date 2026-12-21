# 等待時的工作人員閒聊 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 即時生成講稿時播工作人員閒聊，講稿好了播被抓包的結尾並硬切，失敗時播道歉並用「?」說明真正原因。

**Architecture:** `staff.ts` 放純邏輯（讀檔驗證、音檔命名、洗牌、播放長度），`staffRoom.ts` 放 `StaffRoom` 播放器（分開是因為 Node 測試不能載入 `sound.ts`）；`sound.ts` 加可中途切斷的播放與「喀」聲；`main.ts` 的 `findCaster()` 串起流程。`tools/record-staff.mjs` 用既有的 `commentary_tts.py speak` 錄音。

**Tech Stack:** TypeScript、Web Audio、node:test、uv + Windows 語音（只在錄音指令）。

**Spec:** `docs/superpowers/specs/2026-12-21-staff-chatter-design.md`

## Global Constraints

- 素材在 `public/staff/`，網址 `/staff/staff.json`、`/staff/<名稱>.mp3`。
- 音檔名：`JSON.stringify([who, voice, rate, text])` 的 SHA-256 前 12 個十六進位字 + `.mp3`。
- 結尾最後一句沒寫 `cut` 時預設 0.6。
- 閒聊正常音量，不做悶聲處理。
- 不碰 `RaceConfig`、模擬、講稿快取、合併音軌；不需開新規則版本。
- 目前沒有音檔：所有音檔載入失敗時照常運作（只剩文字）。

## Review Focus

- 講稿在第一句閒聊開始前就回來（重播快取）：不播任何閒聊或結尾。→ Task 3 的 grace 時間。
- `staff.json` 不存在、格式壞掉、或全部 mp3 缺檔：不出錯、不卡開賽。→ Task 1 `readStaff` 測試、Task 3 手動驗證。
- 按「跳過閒聊」後講稿回來：不播結尾，直接開賽。→ Task 2 `caught()` 早退。
- 失敗時滑鼠停在「?」上：等移開才開賽。→ Task 3 手動驗證。
- 聲音關閉時：計時照走，流程不變。→ 音訊經 `master`，靜音只影響音量。

---

### Task 1: 純邏輯 `staff.ts`

**Files:** Create `staff.ts`, `staff.test.mjs`; Modify `package.json`（test 清單加 `staff.test.mjs`）

**Interfaces — Produces:**
- `type StaffLine={who:string,text:string,cut?:number}`
- `type Staff={voices:Record<string,string>,rate:string,stories:StaffLine[][],endings:StaffLine[][],failure:StaffLine[]}`
- `readStaff(data:unknown):Staff|undefined` — 不合格的句子／段落丟掉；`rate` 預設 `'+0%'`；`voices` 不是物件就回 `undefined`。
- `clipName(staff:Staff,line:StaffLine):Promise<string>`
- `class Deck<T>{constructor(items:T[],random?:()=>number); next():T|undefined}` — 不重複抽到全部抽完再洗牌；洗牌後第一張不等於上一張（長度大於 1 時）。
- `playLength(line:StaffLine,duration:number,last:boolean):number` — `last` 時 `(line.cut??0.6)*duration`，否則 `duration`；`cut` 夾在 0 到 1。

- [ ] 測試：`readStaff` 接受範例、丟掉沒有 `text` 的句子與空段落、壞輸入回 `undefined`；`clipName` 穩定且台詞或聲音不同就不同、格式為 `/^[0-9a-f]{12}\.mp3$/`；`Deck` 一輪內不重複、跨輪不連續重複；`playLength(…,10,true)` 為 6、`cut:.3` 為 3、非最後一句為 10。
- [ ] 實作並跑 `node --test staff.test.mjs` 全過。

### Task 2: 播放器 `StaffRoom` 與 `sound.ts` 擴充

**Files:** Modify `sound.ts`, `staff.ts`

**Interfaces — Produces:**
- `sound.ts`：`playClip(buffer:AudioBuffer,seconds?:number):{stop():void,done:Promise<void>}`（`seconds` 到就停）；`playCut():void`（約 0.12 秒雜訊加喀聲，程式產生）。
- `staff.ts`：`class StaffRoom`
  - `static open():Promise<StaffRoom|undefined>` 讀 `/staff/staff.json`，失敗回 `undefined`。
  - `talk(caption:(text:string)=>void,grace=600):void` 等 `grace` 毫秒後才開始隨機播故事；音檔缺的句子跳過，整段都缺就換下一段，全部缺就安靜（字幕也不顯示）。
  - `quiet():void` 停止閒聊並標記「已跳過」。
  - `caught(caption):Promise<void>` 沒開始講過或已跳過就立即結束；否則停掉目前的句子，播隨機結尾，最後一句依 `playLength` 切斷後 `playCut()`。
  - `sorry():{text:string,done:Promise<void>}` 停止閒聊，播 `failure`；沒有音檔時 `done` 在 1.8 秒後完成；沒有 `failure` 時 `text` 為空字串。
  - `stop():void`

- [ ] 實作；`npx tsc --noEmit` 無錯。

### Task 3: 接上等待畫面

**Files:** Modify `main.ts`（`findCaster`）, `style.css`

- 等待畫面：跑馬燈、閒聊字幕 `<p class="staffCaption">`、按鈕「跳過閒聊」（按後停用）與「不等主播」（原「跳過」）。
- 成功：`await room.caught(...)` 後才 `finish(broadcast)`；「不等主播」在任何時候都能立刻結束。
- 失敗：跑馬燈換成 `sorry().text`（空就用「這場改為無轉播」），旁邊放 `costHint` 樣式的「?」，文字：「轉播講稿生成失敗，這場改為無轉播。可能原因：LLM 的使用額度已用完，或 agent 執行時發生錯誤。錯誤訊息：<message>」；`done` 後若「?」為 `:hover` 或 `:focus`，每 200 毫秒再檢查，移開才 `finish()`。
- [ ] 實作；`npm test` 與 `npx tsc --noEmit` 全過；手動：無音檔時等待畫面只有跑馬燈與按鈕，失敗時顯示道歉與「?」。

### Task 4: 錄音指令與素材

**Files:** Create `tools/record-staff.mjs`, `public/staff/staff.json`; Modify `package.json`（`"staff":"node tools/record-staff.mjs"`）

- 依聲音分組，每組把還沒有音檔的句子送 `uv run tools/commentary_tts.py speak <暫存>`（stdin `{voice,rate,lines:[{t:0,text}]}`），把輸出的 `NN.mp3` 依序改名成 `clipName`；刪除 `public/staff/` 中不再被引用的 `.mp3`。
- `staff.json` 先放 `voices`、`rate`、空的 `stories`／`endings`，與 `failure`「抱歉，臨時找不到主播代班啦。」；不錄音（使用者之後提供）。
- [ ] 實作；`node --check tools/record-staff.mjs`。
