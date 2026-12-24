# 連線房間第四階段：房間畫面 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在自己的電腦上用兩個瀏覽器，走完建立、加入、改車、準備、比賽、結算、再來一場。

**Architecture:** `connection.ts` 管連線與資料，不碰畫面；`session.ts` 依房間狀態決定該顯示房間、抽籤還是比賽；`roomScreen.ts` 與 `startScreen.ts` 只畫畫面並回報操作。比賽畫面沿用 `raceController`，多一個「開跑時間」。開發伺服器收到房間要求時才啟動本機模擬的 Cloudflare。

**Tech Stack:** TypeScript、Vite、WebSocket、wrangler（本機模擬）、playwright-core。

**Spec:** `docs/superpowers/specs/2026-12-25-online-rooms-design.md` 與設計畫布

## Global Constraints

- 介面只用主題變數，三種風格在 1280×800 與 1080×1920 都不可遮擋或溢出。
- 房號放在網址的 `#` 後面，不會送到伺服器紀錄；憑證只放 localStorage。
- 別人的名字一律當文字；別人的造型先經過 `readLook`，不寫入自己的收藏。
- 單人流程的步驟不變，只多一個開始畫面。
- 不部署、不登入 Cloudflare。

## 決定

- 正在格納庫改造型的人不會被開賽打斷，關掉格納庫後直接接到目前進度。
- 比賽中離開只是回到房間，可以按「回去看比賽」。
- 名單上點自己可以改名字；房主點別人可以換隊或請他離開。
- 房間裡車子上方沿用比賽的立體名牌。

## Review Focus

1. **比賽中重新整理**：直接接到目前進度，不重看抽籤。
2. **連不到伺服器、額度用完、房間已關閉**：說清楚原因，單人仍可玩。
3. **斷線**：在房間裡顯示倒數並自動重連；比賽中不打擾。
4. **同時開兩個分頁**：舊的停下來並說明，不會互相搶。
5. **長名字、有符號的名字、8 人**：不撐破版面。

### Task 1: 連線
- [x] `src/room/connection.ts`、`src/room/memory.ts`、`server/rooms.mjs`；測試 `tests/room-server.mjs` 加上用戶端重連

### Task 2: 畫面
- [x] 開始畫面、和朋友一起玩、房間、名單選單、比賽設定、斷線與結束訊息；抽籤顯示接收狀態；比賽依開跑時間播放；結算回房間

### Task 3: 檢查
- [x] `tests/rooms-browser.mjs`：三種風格、兩種版面，多個瀏覽器走完整流程並截圖；既有瀏覽器測試改從開始畫面進入
- [x] `npm test`、lint、build、全部瀏覽器測試通過

**已知情況：** `tests/browser.mjs` 用軟體繪圖時，點「車輛卡」偶爾會多等約 10 秒，原因未明；在正常顯示卡上沒有遇到。測試等到 30 秒，超過 5 秒會印出警告。
