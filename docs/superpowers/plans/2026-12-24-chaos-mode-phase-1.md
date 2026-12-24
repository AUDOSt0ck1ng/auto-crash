# 惡搞模式第一階段：碰碰車 4v4 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 玩家在車庫切到「惡搞」，就能在三寶森林看一場 8 台、兩隊的碰碰車賽跑，有彈飛、彈簧板與隊伍積分，並可存檔重播。

**Architecture:** 比賽設定加上選填的 `mode:'chaos'`，沿用 v26 的 `Race`。碰撞、彈簧板與計分各放一個檔案，`race.ts` 只在固定位置呼叫。被彈飛或騰空的車由 `coast` 接管移動，做法比照現有的 `drivePit`。

**Tech Stack:** TypeScript、Three.js、Vite、`node --test`、playwright-core。不新增套件。

**Spec:** `docs/superpowers/specs/2026-12-24-chaos-mode-design.md`（本計畫只做「順序」第 1 階段）

## Global Constraints

- 只改 `rulesets/v26/`，v13 至 v25 不動。
- 省略 `mode` 代表競速型，結果必須與修改前逐項相同。`maxCars` 維持 4。
- 惡搞模式固定 8 台：編號 0–3 為玩家隊，4–7 為敵隊。這一階段只開放森林，沒有技能，隊友與敵隊全部隨機，玩家只設定自己的 0 號車。
- 第一台車衝線後倒數 20 秒，倒數內衝線的車依序得 10、8、6、5、4、3、2、1 分，沒到的 0 分。總分高的隊伍贏，平手由第一台衝線的隊伍獲勝。秒數與分數會再調整，只能寫在 `chaosSetup.ts`。
- 森林預設 10 圈；低於 10 圈時提醒「圈數多一點才好玩，建議 10 圈以上」，附一鍵套用，不阻止開賽。
- 模擬內的隨機一律由 `race.seed` 衍生，不可用 `Math.random`，也不可取用競速型的亂數串流。
- **不可從 `race.ts` 或 `rules.ts` 新增執行期匯出**：`tests/rulesets.test.mjs` 要求所有版本匯出相同。惡搞的匯出走 `src/game/chaos.ts`。型別匯出不受限。
- 新檔案對 `race.ts` 是循環匯入，匯入的值只能在函式內使用，不可在檔案頂層計算。
- 在 `feature/chaos-mode` 分支開發，從目前的 `feature/pit-random-parts` 開出。工作目錄有使用者未提交的檔案，只能 `git add` 指名的檔案。
- commit 訊息結尾加上 `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`。

## 手感數值

設計文件只定了方向，以下是起始值，集中在各檔案的 rules 物件，Task 8 試玩後調整。

| 常數 | 值 | 意義 |
| --- | --- | --- |
| `bumperRules.minRear` / `minSide` | 8 / 6 m/s | 碰撞速度差的下限，輕碰也會彈 |
| `bumperRules.bounce` | 0.6 | 恢復係數 |
| `bumperRules.cap` | 16 m/s | 單次速度變化上限 |
| `bumperRules.seconds` | 0.5 | 失控滑行時間 |
| `bumperRules.spinAt` | 4 m/s | 實際速度差達到此值，被追撞的車落地後打轉 |
| `bumperRules.spinSeconds` / `spinKeep` | 0.5 / 0.5 | 打轉時間與保留的速度比例 |
| `bumperRules.grace` | 1.5 秒 | 打轉後不會再被撞到打轉，仍會彈開 |
| `bumperRules.drag` | 3 m/s² | 滑行減速 |
| `bumperRules.hunt` | 12 | AI 轉向時追撞敵車的誘因 |
| `springRules.seconds` | 0.9 | 騰空時間 |
| `springRules.min` / `max` | 18 / 45 m | 落點距離 |
| `springRules.halfWidth` | 1.3 m | 踩中判定半寬 |
| `springRules.keep` | 0.9 | 落地保留的速度比例 |
| `springRules.again` | 12–20 m，最多連彈 3 次 | 砸到車後再彈 |

被追撞的車先往前噴約 3 公尺，再打轉並剩一半速度。沒有打轉的話，追撞反而是在幫敵人加速。

## Review Focus

1. **騰空或滑行中衝過終點**：應正常完賽，不再移動，名次不重複計算（Task 4）。
2. **多台車擠在牆邊互撞**：比賽一定要結束，數值不可變成 NaN 或無限大（Task 5）。
3. **匯入不合格的惡搞紀錄**（4 台車、工業港、帶技能）：顯示錯誤，不可開賽到一半壞掉（Task 1）。
4. **重播時來回拖曳進度**：回到同一時間點，畫面狀態必須相同（Task 5）。
5. **從惡搞切回競速**：回到原本的 1–4 台與圈數，不殘留第 5–8 台車、彈簧板或名牌（Task 7）。

## 檔案

| 檔案 | 責任 |
| --- | --- |
| 新增 `rulesets/v26/chaosSetup.ts` | 隊伍、積分、產生與驗證 8 台車的設定 |
| 新增 `rulesets/v26/bumper.ts` | 彈飛的速度計算與滑行 |
| 新增 `rulesets/v26/springs.ts` | 彈簧板位置、起飛、飛行、落地 |
| 修改 `rulesets/v26/race.ts`、`events.ts` | 呼叫上述檔案、新事件 |
| 新增 `src/game/chaos.ts` | 轉出畫面需要的惡搞規則 |
| 新增 `src/rendering/chaosScene.ts` | 彈簧板模型與隊伍名牌 |
| 修改 `src/rendering/scene.ts` | 第 5–8 台車、騰空姿勢 |
| 修改 `src/ui/chrome.ts` | 8 個車名 |
| 修改 `src/garage/garage.ts`、`src/styles/garage.css` | 模式切換、圈數提醒 |
| 修改 `src/game/raceController.ts`、`results.ts`、`timeline.ts`、`src/history/historyDialog.ts` | 比分、結算、精彩片段 |
| 新增 `tests/chaos.test.mjs`、`tests/raceBaseline.test.mjs` | 惡搞規則、競速型不變 |

---

### Task 1: 8 台比賽設定，競速型結果不變

**Files:**
- Create: `rulesets/v26/chaosSetup.ts`, `src/game/chaos.ts`, `tests/raceBaseline.test.mjs`, `tests/fixtures/race-v26.json`, `tests/chaos.test.mjs`
- Modify: `rulesets/v26/race.ts`（`RaceConfig`、`vehicle`、`contact` 的 `pair`、`drivePit` 結尾的配對、`Race` 欄位／`overtakes`／建構式、`leakThresholds`、`passPit`）

**Interfaces:**
- Produces（`chaosSetup.ts`，由 `src/game/chaos.ts` 全部轉出）：
  - `chaosCars=8`、`chaosLaps=10`、`chaosPoints=[10,8,6,5,4,3,2,1]`
  - `teamOf(id:number):0|1`
  - `finishWindow=20`（秒）
  - `finishers(cars:readonly {id:number,time:number}[]):number[]`，依時間排序，只留下 `time<=最早時間+finishWindow` 的車輛編號；沒有車完賽時回傳空陣列。`Race.cars` 與紀錄的 `results` 都能傳入
  - `teamScore(ids:readonly number[]):[number,number]`，參數是依名次排列、有得分資格的車輛編號
  - `winningTeam(ids:readonly number[]):0|1`，分數高的隊伍，平手時為 `teamOf(ids[0])`
  - `chaosConfig(seed:number,laps:number,player:{model:CarConfig['model'],part:number}):RaceConfig`
  - `checkChaos(config:RaceConfig):void`，不合格時丟出 `RangeError`
- Produces（`race.ts`）：`RaceConfig.mode?:'chaos'`；`Race` 的唯讀欄位 `chaos:boolean`、`stride:4|8`

- [ ] **Step 1: 改程式前先產生競速型基準**

在 `tests/raceBaseline.test.mjs` 寫 `baselineConfigs()`：兩張賽道 × 1、2、3、4 台 × 種子 1、2、3，共 24 場。森林 6 圈、工業港 1 圈。第 `n` 場第 `i` 台的車款是 `modelIds[(n+i)%6]`，技能依 `(n+i)%3` 取 `undefined`、`'warp'`、`'dash'`。`outcome(config)` 跑完比賽，回傳 `race.cars.map(({id,time,hits,tire,pits,spins})=>({id,time,hits,tire,pits,spins}))`。環境變數 `UPDATE_BASELINE=1` 時寫入 `tests/fixtures/race-v26.json`，否則比對：

```js
test('racing results are unchanged by chaos mode',()=>{
  assert.deepEqual(baselineConfigs().map(outcome),JSON.parse(readFileSync(fixture,'utf8')))
})
```

檔頭註明：有意調整 v26 競速型平衡時才重新產生。

- [ ] **Step 2: 產生並確認基準**

Run: `UPDATE_BASELINE=1 node --test tests/raceBaseline.test.mjs && node --test tests/raceBaseline.test.mjs`
Expected: 兩次都 PASS，且 `git diff --stat rulesets` 沒有輸出

- [ ] **Step 3: 寫惡搞設定的失敗測試**

```js
const setup=(seed=1,laps=2)=>chaosConfig(seed,laps,{model:'duck',part:2})

test('a chaos race has two teams of four and keeps the player car',()=>{
  const config=setup()
  assert.equal(config.mode,'chaos')
  assert.equal(config.cars.length,8)
  assert.deepEqual([config.cars[0].model,config.cars[0].part],['duck',2])
  assert.ok(config.cars.every(c=>c.skill===undefined))
  assert.deepEqual([0,3,4,7].map(teamOf),[0,0,1,1])
  assert.deepEqual(setup(),config)
  assert.notDeepEqual(setup(2).cars.slice(1),config.cars.slice(1))
})
test('only cars inside the countdown score, and the first finisher breaks a tie',()=>{
  assert.deepEqual(teamScore([0,1,2,3,4,5,6,7]),[29,10])
  assert.deepEqual(teamScore([4,0,5,1,6,2,7,3]),[17,22])
  const times=[100,120,120.01,Infinity,105]
  assert.deepEqual(finishers(times.map((time,id)=>({id,time}))),[0,4,1])
  assert.deepEqual(finishers([{id:0,time:Infinity}]),[])
  assert.deepEqual(teamScore([4,0,1,5,2,6]),[18,18])
  assert.equal(winningTeam([4,0,1,5,2,6]),1)
  assert.equal(winningTeam([0,4,5,1,6]),1)
})
test('the grid has two rows that do not overlap',()=>{
  const race=new Race(setup())
  const slots=race.cars.map(c=>`${c.d}/${c.x}`)
  assert.equal(new Set(slots).size,8)
  assert.deepEqual([...new Set(race.cars.map(c=>c.d))].sort((a,b)=>a-b),[0,12])
})
test('invalid chaos settings are refused',()=>{
  const bad=change=>{const c=setup();change(c);return ()=>new Race(c)}
  assert.throws(bad(c=>{c.cars.length=4;c.grid=[0,1,2,3]}),RangeError)
  assert.throws(bad(c=>{c.track='industrial-a'}),RangeError)
  assert.throws(bad(c=>{c.cars[5].skill='dash'}),RangeError)
  assert.throws(bad(c=>{c.mode='other'}),RangeError)
  assert.throws(()=>new Race({...setup(),mode:undefined}),RangeError)
})
```

- [ ] **Step 4: 確認失敗**

Run: `node --test tests/chaos.test.mjs`
Expected: FAIL，找不到 `src/game/chaos.ts`

- [ ] **Step 5: 實作設定與 8 台支援**

- `chaosConfig`：亂數用 `random(seed^0x43484153)`，為 1–7 號車抽車款與零件，`partSeed` 用 `equipmentSeed(seed,id)`，`tuning` 為 `{}`，`grid` 為 0–7。
- 起跑位置：`slot<4` 是前排，`d=12`；`slot>=4` 是後排，`d=0`，起跑時間再加 60 ticks。車道與原本的錯開時間都用 `slot%4` 查。
- 惡搞模式不套用 `plainSpec`。
- `contacts`、`encounters` 與三處配對編號改用 `race.stride`。`overtakes` 的 `lanes.length` 也改用 `stride`。競速型為 4，所以編號不變。
- `leakThresholds[8]=[12,20,28,36]`，索引 5–7 補空陣列。
- `passPit`：惡搞模式且 0 號車位已被占用時不進站，照原流程等下一圈。
- 建構式先判斷 `mode`：`undefined` 走原本的 `checkCount`，`'chaos'` 走 `checkChaos`，其他值丟 `RangeError`。

- [ ] **Step 6: 確認通過**

Run: `node --test tests/chaos.test.mjs tests/raceBaseline.test.mjs tests/rulesets.test.mjs tests/race.test.mjs && npm run typecheck`
Expected: PASS

- [ ] **Step 7: Commit**

```bash
git add rulesets/v26/chaosSetup.ts rulesets/v26/race.ts src/game/chaos.ts tests/chaos.test.mjs tests/raceBaseline.test.mjs tests/fixtures/race-v26.json
git commit -m "惡搞模式支援 8 台兩隊，競速型結果不變"
```

### Task 2: 碰撞彈飛

**Files:**
- Create: `rulesets/v26/bumper.ts`
- Modify: `rulesets/v26/race.ts`（`vehicle`、`contact`、`step` 三個逐車迴圈）
- Test: `tests/chaos.test.mjs`

**Interfaces:**
- Consumes: `race.chaos`
- Produces（`bumper.ts`）：
  - `bumperRules`（值見「手感數值」）
  - `bumpSpeeds(closing:number,min:number,massA:number,massB:number):[number,number]`，回傳 A 失去與 B 得到的速度，皆為正數
  - `knock(c:Car,spin:boolean):void`
  - `coasting(c:Car):boolean`，`knock` 或 `air` 大於 0
  - `coast(c:Car,race:Race):void`
- Produces（車輛新欄位）：`knock:number`（剩餘 ticks）、`spinNext:boolean`、`grace:number`、`air:number`（Task 3 使用，先設 0）

- [ ] **Step 1: 寫失敗測試**

測試輔助 `pair({rear,front,rearState,frontState})`：建立惡搞比賽，所有車 `startTick=0`，用不到的 6 台放到 `d=250` 之後、每台相隔 12 m，0 號車貼在 4 號車後方，`d=40`、`v` 各為 35 與 25、`x=-1.6`。

```js
test('bump speeds follow mass and never exceed the cap',()=>{
  assert.deepEqual(bumpSpeeds(10,8,1,1),[8,8])
  assert.deepEqual(bumpSpeeds(0,8,1,1),[6.4,6.4])
  const [heavy,light]=bumpSpeeds(10,8,1.5,.5)
  assert.ok(heavy<light)
  assert.deepEqual(bumpSpeeds(90,8,1,1),[16,16])
})
test('a rear hit throws the front car forward, then spins it',()=>{
  const {race,a,b}=pair()
  race.step()
  assert.ok(a.v<30 && b.v>30)
  assert.equal(a.hits,1)
  assert.equal(b.hits,1)
  assert.ok(b.knock>0 && a.knock>0)
  let spun=false
  for(let i=0;i<hz;i++){race.step();spun||=b.spin>0;assert.equal(a.spin,0)}
  assert.ok(spun)
})
test('a side hit moves both cars about one lane apart',()=>{
  // 同一 d，x 為 -1.4 與 1.1，a.vx 朝 b
  assert.ok(b.x-startB>2 && startA-a.x>2)
})
test('a thrown car can hit a third car within half a second',()=>{
  // 第三台放在 4 號車前方 6 m、v=25
  assert.ok(third.hits>=1 && third.knock>0)
})
test('grace prevents a second spin but not the bounce',()=>{
  const {race,b}=pair({frontState:{grace:hz}})
  race.step()
  assert.ok(b.knock>0)
  assert.equal(b.spinNext,false)
})
```

後兩個註解處依註解擺位並跑 60 ticks 後斷言。

- [ ] **Step 2: 確認失敗**

Run: `node --test tests/chaos.test.mjs`
Expected: FAIL，找不到 `bumpSpeeds`

- [ ] **Step 3: 實作 `bumper.ts` 並接上 `contact`**

- `bumpSpeeds`：`w=max(closing,min)`，A 為 `min(cap,(1+bounce)*w*massB/(massA+massB))`，B 對稱。
- 惡搞模式的 `fresh` 只看 `!race.contacts[pair]`，不看 `impact`，否則連鎖碰撞會失效。碰撞後設 `contacts[pair]=1`，分開才歸零。
- 位置分離沿用現有算式。只有 `fresh` 才改速度：追撞改 `v`，另給前車朝空間較大的一側 3 m/s 的 `sideSpeed`；側撞改雙方 `sideSpeed`。取代競速型的 `rearLoss`、`sideLoss` 與 `sideImpulse`。
- 前車在實際速度差達 `spinAt` 且 `grace` 為 0 時，`knock(front,true)`；其餘都是 `knock(c,false)`。
- 共用的胎耗、`hits`、`bounce`、`OnCollision` 照舊。

- [ ] **Step 4: 實作 `coast` 並接上 `step`**

- 每 tick：`x+=sideSpeed/hz`；超出 `edge` 時貼牆，`sideSpeed*=-.7`、`v*=.95`、`walls++`、更新 `wallTick`；`v` 依 `drag` 遞減不低於 0；`d` 依 `course.progress` 前進；更新 `curve`；`vx=0`、`braking=false`、`target=v`、`pitting=false`。
- `knock` 歸零時 `aim` 設為最近車道。`spinNext` 為真則 `spin=spinSeconds*hz`、`v*=spinKeep`，並設 `grace`。
- `grace` 在一般行駛時逐 tick 遞減。
- `step` 中 `coasting(c)` 的車跳過甩尾決策與 `steer`；主迴圈比照 `c.pit`，呼叫 `coast` 後接 `passPit`，再 `continue`。

- [ ] **Step 5: 確認通過**

Run: `node --test tests/chaos.test.mjs tests/raceBaseline.test.mjs tests/ram.test.mjs && npm run typecheck`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add rulesets/v26/bumper.ts rulesets/v26/race.ts tests/chaos.test.mjs
git commit -m "惡搞模式碰撞會彈飛並連鎖"
```

### Task 3: 彈簧板

**Files:**
- Create: `rulesets/v26/springs.ts`
- Modify: `rulesets/v26/race.ts`（`vehicle`、`Race` 欄位、`separated`、`step`）、`rulesets/v26/events.ts`
- Test: `tests/chaos.test.mjs`

**Interfaces:**
- Consumes: `knock`、`coast`、`coasting`（Task 2）
- Produces（`springs.ts`）：`springRules`；`type Spring={d:number,x:number}`；`forestSprings:readonly Spring[]`；`launch(c:Car,race:Race,short?:boolean):void`；`fly(c:Car,race:Race):void`；`touchSprings(c:Car,race:Race):void`
- Produces（`race.ts`）：`race.springs:readonly Spring[]`，競速型為空陣列
- Produces（車輛新欄位）：`airTicks`（總 ticks）、`airFromD`、`airToD`、`airFromX`、`airToX`、`flights`、`chain`
- Produces（事件）：`OnLaunch:{carId:number}`、`OnLand:{carId:number,otherId?:number}`，`otherId` 是被砸到的車

`forestSprings`：`{60,-1.6}`、`{100,1.6}`、`{190,1.6}`、`{275,-4.8}`、`{310,4.8}`、`{345,-1.6}`。維修道入口在 6 m、出口在 126 m，單圈 490 m，這些位置都已避開。

- [ ] **Step 1: 寫失敗測試**

```js
test('a spring throws a car to a repeatable random spot',()=>{
  // 0 號車放在 d=59.9、x=-1.6、v=30，其他車移到 d=250 之後
  race.step()
  assert.ok(a.air>0)
  const reach=a.airToD-a.airFromD
  assert.ok(reach>=18 && reach<=45)
  assert.ok(lanes.includes(a.airToX))
  // 同設定重跑，airToD 與 airToX 相同；第二次起飛與第一次不同
})
test('an airborne car passes over traffic',()=>{
  // 正前方 8 m 放一台 v=0 的車，飛越期間雙方 hits 都是 0
})
test('landing on a car bounces again and knocks it',()=>{
  // 把另一台車擺在 airToD、airToX，並讓它停住
  assert.ok(a.air>0 && a.chain===1)
  assert.ok(other.knock>0)
  assert.equal(landed.at(-1).otherId,other.id)
})
test('a car never chains more than three landings',()=>{
  // 每次落地前都把另一台車搬到落點，跑 10 秒
  assert.ok(maxChain<=3)
  assert.equal(a.air,0)
})
test('racing has no springs',()=>{assert.deepEqual(new Race(solo(1,0)).springs,[])})
```

`lanes` 從 `rulesets/v26/track.ts` 匯入。註解處依註解擺位實作。

- [ ] **Step 2: 確認失敗**

Run: `node --test tests/chaos.test.mjs`
Expected: FAIL，`a.air` 為 0

- [ ] **Step 3: 實作**

- 踩中：本 tick 的 `oldD→d` 跨過任一圈的彈簧位置，且 `|x-spring.x|<halfWidth`，且不在騰空、進站或完賽狀態。滑行中的車也會踩中。
- `launch`：亂數種子由 `race.seed`、`c.id`、`c.flights` 混合，常數與其他串流不同。依序抽距離與車道，`flights++`，清除打滑、打轉與 `knock`，發出 `OnLaunch`。`short` 用 12–20 m。
- `fly`：`d` 與 `x` 線性內插，`v` 不變。`coast` 在 `air>0` 時改呼叫它。
- 落地：找重疊的車（使用 `race.gap` 與碰撞框，排除騰空、進站、完賽）。有的話 `knock(other,true)`，`grace` 期間則不打轉；`chain<3` 就 `chain++` 並 `launch(c,race,true)`。沒有砸到或已連彈 3 次則 `v*=keep`、`chain=0`、`aim=x`。兩種情況都發 `OnLand`。
- `separated` 在任一方 `air>0` 時回傳 true。
- 騰空越過維修站入口視為錯過，沿用 `passPit`。

- [ ] **Step 4: 確認通過並 commit**

Run: `node --test tests/chaos.test.mjs tests/raceBaseline.test.mjs && npm run typecheck`
Expected: PASS

```bash
git add rulesets/v26/springs.ts rulesets/v26/race.ts rulesets/v26/events.ts rulesets/v26/bumper.ts tests/chaos.test.mjs
git commit -m "惡搞模式加入彈簧板"
```

### Task 4: AI 追撞敵車與比賽收尾

**Files:**
- Modify: `rulesets/v26/race.ts`（`steer`、完賽處理、`done`、`step` 結尾）
- Test: `tests/chaos.test.mjs`

**Interfaces:**
- Consumes: `teamOf`、`bumperRules.hunt`
- Consumes: `finishers`、`finishWindow`（Task 1）
- Produces: 車輛新欄位 `retired:boolean`；`Race` 的 `finishLeft:number|undefined`，第一台衝線後的剩餘秒數

- [ ] **Step 1: 寫失敗測試**

```js
test('drivers steer into rivals and around teammates',()=>{
  // 0 號車 d=40、x=-1.6、v=32；前方 14 m 的 x=1.6 放一台 v=28 的車，直線上沒有其他車
  assert.equal(aimWith(4),1.6)
  assert.notEqual(aimWith(1),1.6)
})
test('crossing the line in the air or while thrown is a normal finish',()=>{
  for(const state of ['air','knock']){
    // 1 圈比賽，車在終點前 5 m；air 用 launch，knock 用 knock(c,true) 且 v=30
    assert.ok(Number.isFinite(c.time))
    assert.deepEqual([c.air,c.knock,c.spin,c.v],[0,0,0,0])
    assert.equal(c.d,race.trackLength)
  }
})
test('the race ends when the countdown runs out and late cars score nothing',()=>{
  // 0 號車直接放到終點前，其他車每 tick 把 v 設為 0
  assert.ok(race.done)
  assert.equal(race.tick,Math.ceil((winner.time+finishWindow)*hz))
  assert.deepEqual(finishers(race.cars),[winner.id])
  assert.ok(race.cars.every(c=>Number.isFinite(c.time)))
  assert.equal(race.cars.filter(c=>c.retired).length,7)
  assert.deepEqual(race.order.slice(1).map(c=>c.d),race.order.slice(1).map(c=>c.d).sort((a,b)=>b-a))
})
```

- [ ] **Step 2: 確認失敗**

Run: `node --test tests/chaos.test.mjs`
Expected: 三個新測試 FAIL

- [ ] **Step 3: 實作**

- `steer`：惡搞模式且對方是敵隊時，前方 25 m 內讓 `cost-=hunt`，然後 `continue`。隊友走原本的閃避計算。
- 完賽時清除 `air`、`knock`、`spinNext`、`chain`。
- 倒數到 `ceil((winner.time+finishWindow)*hz)` 時結束。依 `race.order` 替未完賽的車設 `retired=true`、`time=winner.time+finishWindow+0.001×順位`（順位從 1 起），並停車。必須是有限數值，因為 JSON 會把 Infinity 存成 null。這個時間必定超過期限，所以重播紀錄也能用 `finishers` 分辨誰沒到。
- 最後一個 tick 才衝線、時間超過期限的車，同樣視為 `retired`。
- 8 台都衝線時立即結束，不等倒數。

- [ ] **Step 4: 確認通過並 commit**

Run: `node --test tests/chaos.test.mjs tests/raceBaseline.test.mjs && npm run typecheck`
Expected: PASS

```bash
git add rulesets/v26/race.ts rulesets/v26/chaosSetup.ts tests/chaos.test.mjs
git commit -m "惡搞模式 AI 追撞敵車，逾時依位置排名"
```

### Task 5: 大量種子驗證

**Files:**
- Test: `tests/chaos.test.mjs`
- Modify: 只在測試找出問題時修改 Task 1–4 的檔案

- [ ] **Step 1: 寫測試**

```js
test('many chaos races finish with sane values',()=>{
  for(let seed=1;seed<=40;seed++){
    const race=new Race(chaosConfig(seed,3,{model:modelIds[seed%6],part:seed%5}))
    while(!race.done){
      race.step()
      if(race.tick%30===0)for(const c of race.cars){
        assert.ok([c.d,c.v,c.x,c.sideSpeed,c.tire].every(Number.isFinite),`seed ${seed}`)
        assert.ok(c.pit || Math.abs(c.x)<=c.edge+1e-6,`seed ${seed}`)
        assert.ok(c.v<70)
      }
      assert.ok(race.tick<400*hz,`seed ${seed} 沒有結束`)
    }
    const ids=finishers(race.cars),[mine,theirs]=teamScore(ids)
    assert.equal(ids.length,race.cars.filter(c=>!c.retired).length)
    assert.equal(mine+theirs,chaosPoints.slice(0,ids.length).reduce((a,b)=>a+b))
  }
})
test('seeking back and forth lands on the same state',()=>{
  const at=(race,tick)=>{while(race.tick<tick)race.step();return race.cars.map(c=>[c.d,c.x,c.v,c.air,c.knock,c.spin,c.hits])}
  const config=setup(9,3),once=new Race(structuredClone(config))
  const early=at(once,20*hz),late=at(once,40*hz)
  assert.deepEqual(at(new Race(structuredClone(config)),20*hz),early)
  assert.deepEqual(at(new Race(structuredClone(config)),40*hz),late)
})
test('a chaos record survives export and import',async()=>{
  // createRecord → JSON.stringify → JSON.parse → parseRecord → checkRecord，重跑後 results 相同
})
```

- [ ] **Step 2: 執行，修正找到的問題**

Run: `node --test tests/chaos.test.mjs`
Expected: PASS，全檔 60 秒內完成；超過就減少種子數，不減少檢查項目

- [ ] **Step 3: 量測比賽樣貌**

用暫存腳本跑 50 場 10 圈，記錄：冠軍時間、每車碰撞、打轉、起飛次數、每場衝線台數、平手比例、兩隊勝率。合理範圍：冠軍時間 153–300 秒、平均 5–7 台來得及衝線、兩隊勝率各在 35–65%。衝線台數不符時先調 `finishWindow`。超出就調「手感數值」，並把結果寫進 commit 訊息。

- [ ] **Step 4: Commit**

```bash
git add tests/chaos.test.mjs rulesets/v26
git commit -m "驗證惡搞模式大量種子與重播一致"
```

### Task 6: 8 台車、彈簧板與名牌畫面

**Files:**
- Create: `src/rendering/chaosScene.ts`
- Modify: `src/rendering/scene.ts`、`src/ui/chrome.ts`、`tools/bench-vehicles.mjs`

**Interfaces:**
- Consumes: `race.springs`、`race.chaos`、車輛的 `air`／`airTicks`／`knock`、`teamOf`
- Produces:
  - `names` 擴充為 8 個：原 4 個加上 `'薄荷','櫻花','墨魚','薯條'`
  - `colors` 擴充為 8 個：原 4 個加上 `'#2fd6a3','#ff8ac2','#3d4663','#f2ead8'`
  - `ensureCars(count:number):void`（`scene.ts`）
  - `chaosScene(scene:T.Scene)`，回傳 `{update(race:Race,pose:(d:number,x:number)=>{pos:T.Vector3,yaw:number}):void}`
  - `teamColors=['#2f9bff','#ff4b4b']`、`teamNames=['我方','敵方']`（放在 `chrome.ts`）

- [ ] **Step 1: 車輛改為需要時才建立**

把 `colors.map(...)` 的內容抽成 `createCar(color,id)`，載入時仍只建 4 台。`ensureCars(8)` 補到 8 台，已建立的不重建。`render` 發現 `race.cars.length>cars.length` 時呼叫它。競速型不付出額外成本。

`tools/bench-vehicles.mjs:82-84` 用字串 `const cars=colors.map(` 改寫 `scene.ts`，要一起改成直接匯入 `createCar`。改完執行 `npm run bench:vehicles` 與 `npm run test:vehicles`，確認 4 台車的繪圖次數沒有增加。

- [ ] **Step 2: 騰空與終點排列**

- 騰空進度 `p=1-air/airTicks`：車身高度加 `4*sin(πp)`，並沿俯仰軸翻一圈。影子留在地面，沿用 `shadow.lift`。
- 完賽滑行的橫向位置改用 `i%4`，第 5–8 台再往後 8 m，避免與前四台重疊。

- [ ] **Step 3: 彈簧板與名牌**

- `chaosScene` 用低多邊形基本幾何做彈簧板：黃黑斜紋踏板加螺旋彈簧，每圈 6 個共用幾何與材質。近 0.3 秒內有車踩過就彈起。
- 每台車上方放一張 Sprite 名牌：車名，底色為 `teamColors[teamOf(id)]`。車身塗裝不變。
- `race.chaos` 不為真時兩者全部隱藏，舊規則版本沒有這個欄位也要能運作。

- [ ] **Step 4: 驗證並 commit**

Run: `npm run typecheck && npm run lint && node --test tests/vehicleVisual.test.mjs tests/bodyFactory.test.mjs tests/vehicleChassis.test.mjs`
Expected: PASS。畫面在 Task 7 接上入口後檢查。

```bash
git add src/rendering/chaosScene.ts src/rendering/scene.ts src/ui/chrome.ts tools/bench-vehicles.mjs
git commit -m "惡搞模式顯示 8 台車、彈簧板與隊伍名牌"
```

### Task 7: 車庫切換、比分與結算

**Files:**
- Modify: `src/garage/garage.ts`、`src/styles/garage.css`、`src/styles/race.css`、`src/game/raceController.ts`、`src/game/results.ts`、`src/game/timeline.ts`、`src/history/historyDialog.ts`、`tests/browser.mjs`、`tests/timeline.test.mjs`

**Interfaces:**
- Consumes: `chaosConfig`、`chaosLaps`、`finishers`、`teamScore`、`winningTeam`、`race.finishLeft`、`teamOf`、`teamNames`、`teamColors`

- [ ] **Step 1: 寫失敗測試**

`tests/timeline.test.mjs`：惡搞比賽的時間軸能建立，且至少有一段文字含「彈簧」或「砸中」。

`tests/browser.mjs`，接在現有車庫檢查之後：
1. 點 `[data-mode=chaos]`，`#lapCount` 的值為 `10`，`[data-track=industrial-a]` 為 disabled。
2. 圈數改 3，`.lapHint` 出現「圈數多一點才好玩，建議 10 圈以上」；點其中按鈕後圈數為 10，提醒消失。
3. 選零件開賽，`aside .row` 有 8 列，`.teamScore` 含「我方」與「敵方」。
4. 中斷比賽，點 `[data-mode=race]`，圈數回到 3，`#team` 顯示「4 台 · 3 圈」；開賽後 `aside .row` 有 4 列，沒有 `.teamScore`。
5. 全程 `errors` 為空。

- [ ] **Step 2: 確認失敗**

Run: `npm run build && npm run test:browser`
Expected: FAIL，找不到 `[data-mode=chaos]`

- [ ] **Step 3: 車庫**

- 賽道選擇上方加「競速」「惡搞」兩個按鈕，`data-mode` 為 `race`／`chaos`，用 `aria-pressed` 標示。切換時不重抽零件。
- 圈數依模式分開記住，競速預設 3、惡搞預設 `chaosLaps`。
- 惡搞模式：工業港停用並標示「之後開放」，若原本選工業港則切到森林，切回競速時還原。「比賽設定」對話框隱藏車數與各車設定，改顯示「8 台 · 4v4，隊友與對手隨機」。
- 開賽設定改用 `chaosConfig(raceSeed,laps,{model:carModels[0],part:index})`，仍走起跑抽籤。抽籤列表 8 列要能在 700 px 高的視窗完整顯示，惡搞模式文字用「第 N 位」。

- [ ] **Step 4: 比賽與結算**

- 排名欄頂端加 `.teamScore`。第一台衝線前為「預估　我方 21 : 18 敵方」，依目前名次計算；衝線後改標「得分」，只算 `finishers`。
- 第一台衝線後，畫面上方加 `#finishCount`，以大字顯示 `ceil(race.finishLeft)`，最後 5 秒變紅並用現有音效逐秒提示。重播跳轉時依當下狀態顯示或移除。
- 惡搞模式每列精簡為名次、車名、隊色與狀態，不顯示胎量列與技能列，讓 8 列放得下。
- 狀態文字加上「騰空」「彈飛」。`retired` 的車顯示「未完賽」。
- 結算標題用 `winningTeam` 顯示「我方獲勝」或「敵方獲勝」加比分，每列加得分。未完賽為 0 分，平手時註明「同分，先衝線者勝」。
- 紀錄列表的惡搞比賽顯示「惡搞 · 我方勝 21:18」，用 `finishers(record.results)` 計算。
- 時間軸：`OnLaunch` 為「X 被彈簧彈飛」，種類 `crash`、權重 1；`OnLand` 有 `otherId` 時為「X 從天而降砸中 Y」，權重 4。
- 這一階段惡搞模式不啟動實況轉播：`begin` 不呼叫 `prepareCast`，紀錄與結算不顯示「重做實況」。

- [ ] **Step 5: 確認通過並 commit**

Run: `npm run typecheck && npm run lint && node --test tests/timeline.test.mjs tests/history.test.mjs && npm run build && npm run test:browser`
Expected: PASS

```bash
git add src/garage/garage.ts src/styles/garage.css src/styles/race.css src/game/raceController.ts src/game/results.ts src/game/timeline.ts src/history/historyDialog.ts tests/browser.mjs tests/timeline.test.mjs
git commit -m "車庫可切換惡搞模式，顯示隊伍比分與結算"
```

### Task 8: 實機試玩、流暢度與文件

**Files:**
- Modify: `rulesets/README.md`、`README.md`、`docs/superpowers/specs/2026-12-24-chaos-mode-design.md`，以及需要調整的手感數值

- [ ] **Step 1: 量測畫面更新率**

用同一台電腦與瀏覽器（有硬體加速），1920×1080 跟拍，競速 4 台與惡搞 8 台各取比賽第 10–40 秒的平均與最慢 1% 畫面時間。目標：惡搞平均至少 50 FPS。未達標時先查陰影與未合批的零件，不降低競速型畫質。

- [ ] **Step 2: 完整看兩場並截圖**

確認彈飛、連鎖、起飛翻滾、砸車、名牌、兩排起跑、終點排列都正常，三種介面風格的排名欄都放得下 8 列。

- [ ] **Step 3: 更新文件**

`rulesets/README.md` 加「惡搞模式」一節：檔案分工、`mode`、編號 `stride`、基準檔何時重新產生。`README.md` 加玩法簡介。設計文件補上實測圈數時間與 FPS。

- [ ] **Step 4: 全部檢查並 commit**

分開同時執行：`npm test`、`npm run lint`、`npm run build`。建置完成後跑 `npm run test:browser`。
Expected: 全部 PASS

```bash
git add rulesets/README.md README.md docs/superpowers/specs/2026-12-24-chaos-mode-design.md
git commit -m "記錄惡搞模式規則與實測結果"
```

- [ ] **Step 5: 交給使用者試玩**

請使用者評斷碰撞手感與好不好笑。第二階段（突發事件）等使用者確認後才開始。
