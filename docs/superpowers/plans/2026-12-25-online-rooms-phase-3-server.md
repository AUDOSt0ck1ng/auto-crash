# 連線房間第三階段：房間規則與伺服器 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 本機模擬的 Cloudflare 上，多個連線能完成建立、加入、準備、開賽、傳送錄製內容、賽後回房間，並能斷線重連與踢人。

**Architecture:** 所有規則是純函式：輸入房間、成員、訊息、時間與亂數，直接改房間並回報錯誤。Durable Object 只負責收發、儲存與鬧鐘，每次變動後把「每個人看得到的房間」重送一次。造型與錄製內容分開儲存與傳送。

**Tech Stack:** TypeScript、Cloudflare Workers、Durable Objects（SQLite、WebSocket Hibernation）、wrangler、`node --test`。

**Spec:** `docs/superpowers/specs/2026-12-25-online-rooms-design.md`（本計畫只做「順序」第 3 階段）

## Global Constraints

- 只用 Cloudflare 免費方案。本階段只在本機模擬，不部署、不登入。`send_metrics` 關閉。
- 每房最多 8 人；競速最多 4 人上場。每人每場 3 次刷新，由伺服器記錄。
- 斷線保留座位 60 秒，比賽中保留到賽後 60 秒。全員離開 30 分鐘後刪除房間。
- 開跑前最多等 15 秒。錄製檔上限 8 MB，單一造型上限 400 KB，名字最長 12 字。
- 房號 4 個字，排除易混淆字元。房號與憑證不寫進紀錄檔，憑證不放在網址。
- 規則檔不可依賴 Cloudflare 或 DOM。
- commit 結尾加 `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`。

## 決定

- **對時**：每則房間狀態都帶伺服器時間，用戶端以此推算時間差，不另外發對時訊息。
- **上場順序**：回房間時依「最久沒上場、再依加入順序」排定；排定後才加入的人只補空位，不擠掉別人。
- **惡搞隊伍**：加入時進人數較少的隊。目標隊伍已滿 4 人時，與該隊最晚加入的人互換。
- **房主按開始就算準備好**，但自己要先選零件。觀戰者不必準備。
- **房主在計算或傳送途中斷線**：立刻取消這場並換房主。房主 30 秒內沒傳完也取消。
- **同一憑證開兩個分頁**：後開的接手，先開的收到通知後關閉。
- **心跳**：用戶端每 25 秒送 `ping`，由 Cloudflare 自動回覆、不喚醒房間。超過 150 秒沒有心跳（背景分頁的計時器會變慢）的連線，在下一次有人操作時視為斷線。
- 伺服器只檢查造型大小與外形，內容由每個接收端以 `readLook` 檢查。

## Review Focus

1. **重新整理、離開再進來想重抽零件**：零件與次數不變（Task 1）。
2. **房主在各時間點離開**：準備中、計算中、傳送中、比賽中，房間都不可卡住（Task 1、2）。
3. **伺服器休眠或重啟**：成員、設定、比賽與錄製內容都還在（Task 2）。
4. **非房主、未上場、格式錯誤或過量的訊息**：拒絕，不影響其他人（Task 1、2）。
5. **比賽中加入**：收到完整錄製內容與開跑時間，下一場才上場（Task 1、2）。

---

### Task 1: 房間規則

**Files:** Create `src/game/names.ts`（自 `lineup.ts` 拆出 `names`、`cleanName`、`maxName`、`html`）、`src/room/protocol.ts`、`src/room/room.ts`；Test `tests/room.test.mjs`

**Interfaces（Produces）:**
- `protocol.ts`：`ClientMessage`、`ServerMessage`、`RoomView`、`ErrorCode`、`limits`、`readMessage(text:string):ClientMessage`（無效丟 `RoomError`）
- `room.ts`：`createRoom(code,now)`、`join(room,hello,ctx):Member`、`act(room,member,message,ctx):void`、`disconnect(room,id,now)`、`tick(room,ctx)`、`nextWake(room):number|undefined`、`view(room,id,now):RoomView`、`uploaded(room,race,seconds,now)`；`ctx={now:number,random:()=>number}`，`random` 回傳 32 位元整數

- [ ] 寫會失敗的測試：滿 8 人拒絕、觀戰輪換、隊伍、設定權限與檢查、3 次刷新與第 4 次拒絕、離開再進來不重抽、準備後鎖定、開始條件、比賽設定可被 `Race` 接受且玩家在自己的座位、等待與 15 秒上限、賽後補滿、斷線 60 秒、比賽中斷線、房主交接、計算中斷線取消、踢人與解除、非房主踢人遭拒、30 分鐘刪除、別人的零件與憑證不外洩
- [ ] 實作 → `node --test tests/room.test.mjs` 通過 → Commit `加入連線房間的規則`

### Task 2: 伺服器

**Files:** Create `worker/index.ts`、`worker/tsconfig.json`、`wrangler.jsonc`；Test `tests/room-server.mjs`；Modify `package.json`（`rooms`、`test:room`、`typecheck`、`build`）、`eslint.config.*`、`.gitignore`（`.wrangler/`）、CI 設定

**Interfaces:**
- `POST /api/rooms` → `{code}`；`GET /api/rooms/:code` 升級為 WebSocket，第一則訊息必須是 `hello`；其他 `/api/*` 回 404，其餘交給靜態檔案
- 錄製內容：`{type:'recording',race,size,seconds}` 後接 512 KB 以內的二進位分段；伺服器收齊後以相同格式轉送

- [ ] 寫會失敗的整合測試：兩人完整一場、錄製內容位元組相同、比賽中加入、重新整理後接回、伺服器重啟後資料仍在、房主傳送中斷線、踢人後不能再進、別的網站來源被拒、過量訊息被拒、兩個房間互不影響
- [ ] 實作 → `npm run test:room` 通過 → `npm test`、lint、build 通過 → Commit `加入連線房間伺服器`
- [ ] 量測一場 8 人比賽的進站訊息數與傳輸量，寫回設計文件 → Commit
