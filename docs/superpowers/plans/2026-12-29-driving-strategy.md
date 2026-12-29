# 駕駛策略實作計畫

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** 每台車可各自選標準、激進或保守的駕駛策略。

**Architecture:** 比賽設定只存策略名稱，`rulesets/v26/driving.ts` 把名稱換成四個係數，AI 的判斷再乘上係數。單人與房間在建立比賽時替電腦車抽策略。

**Spec:** [駕駛策略設計](../specs/2026-12-29-driving-strategy-design.md)

## Global Constraints

- 省略 `driving` 時結果逐位元不變，`tests/fixtures/race-v26.json` 不可重新產生。
- `driving.ts` 不從 `race.ts`、`rules.ts` 匯出，對外走 `src/game/driving.ts`。
- `solo()` 與 `chaosConfig()` 不改。
- 只調策略係數，不動車款、零件與技能。

## Review Focus

- 策略名稱為 `toString` 之類的原型屬性：必須拒絕。
- 房間裡改技能或車款後，策略不可消失。
- 惡搞模式略過技能時，策略要保留。
- 單人切換競速與惡搞模式後，策略選單仍可操作且值正確。
- 重播同一份紀錄時，電腦車不可重新抽策略。

### Task 1: 模擬規則

**Files:** Create `rulesets/v26/driving.ts`, `src/game/driving.ts`, `tests/driving.test.mjs`; modify `rulesets/v26/{vehicles,race,pit,pads}.ts`

**Produces:** `type Driving='aggressive'|'safe'`, `type Style={corner,drift,pass,pit:number}`, `styleOf(name?:Driving):Style`（不認得時丟 `RangeError`）, `rollDriving(seed:number,id:number):Driving|undefined`, `CarConfig.driving?:Driving`

- [ ] 測試：未知名稱與 `toString` 被拒絕；重跑結果相同；標準設定與省略相同；`rollDriving` 固定且三種都會出現；激進的甩尾加打滑多於保守；`shouldPit` 的保留胎量隨 `pit` 改變。
- [ ] 執行 `node --test tests/driving.test.mjs`，應失敗；實作後應通過。
- [ ] `node --test tests/raceBaseline.test.mjs tests/pit.test.mjs tests/chaos*.test.mjs` 應通過，基準檔不變。

### Task 2: 平衡工具與調校

**Files:** Modify `tools/balance.mjs`, `tests/balance.test.mjs`, `skills/race-balance/SKILL.md`, `rulesets/v26/driving.ts`

- [ ] `--driving aggressive|safe` 只套用在受測車，duel 模式拒絕此選項。先寫測試，再實作。
- [ ] 五種賽程各跑標準、激進、保守，加上惡搞模式。未達規格的目標時只調係數。
- [ ] 把最終結果寫進規格的「結果」。

### Task 3: 房間

**Files:** Modify `src/room/{protocol,room}.ts`, `tests/room.test.mjs`

- [ ] 測試：`readMessage` 保留合法策略並拒絕不合法的；競速與惡搞比賽設定都有玩家的策略；電腦車的策略等於 `rollDriving(seed,id)`。
- [ ] `RoomCar.driving?`，`protocolVersion=4`，`start()` 帶上策略。

### Task 4: 選單與名單

**Files:** Modify `src/garage/{readyScreen,garage,tours}.ts`, `src/room/roomScreen.ts`, `src/styles/{room,phone}.css`, `docs/guide.md`, `README.md`

- [ ] 選單 `#driving` 在單人、房間、競速與惡搞都出現；電腦車對話框可選隨機、標準、激進、保守。
- [ ] 改技能時保留其他欄位；`chosen()` 與 `keepCar()` 帶上策略。
- [ ] 瀏覽器確認電腦版與 360 px 手機版，三種主題都不超出畫面。

### Task 5: 全部檢查

- [ ] `npm test`、`npm run lint`、`npm run typecheck`、`npm run build`、房間與手機瀏覽器測試。
- [ ] `git check-ignore -v` 檢查所有用到的檔案，並審查完整差異。
