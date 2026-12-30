# 社群圖鑑與單一匯入 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 車輛、動物、主播共用一本社群圖鑑，任何卡片都從同一個流程匯入，造型改用縮圖挑選。

**Architecture:** `anyCard.ts` 把任意 JSON 或發文變成帶類型的結果，`keepCard.ts` 負責存進對應收藏，`cardPane.ts` 是社群圖鑑和檔案匯入共用的預覽。車輛卡存取從 `collection.ts` 抽到 `carStore.ts`，沒開格納庫也能存。

**Tech Stack:** TypeScript、原生 DOM、Three.js、Vite、`node:test`、`playwright-core`。不加新套件。

**Spec:** `docs/superpowers/specs/2026-12-30-community-gallery-design.md`

## Global Constraints

- 不在 `main` 提交。PR 1（任務 1–6）用 `feat/community-gallery`，PR 2（任務 7）等 PR 1 合併後從更新過的 `main` 開 `feat/skin-thumbnails`。
- 大小上限沿用現有常數：主播 `casterBytes` 24 KiB、造型 `maxSkinBytes` 48 KiB、車輛 `maxCarBytes` 56 KiB、動物 `maxAnimalBytes` 80 KB。
- 玩家確認前不寫入 IndexedDB、localStorage 或本機伺服器。
- 名稱、簡介、台詞、作者一律用 `textContent`，不進 `innerHTML`。
- 顏色、圓角、邊框只用現有 CSS 變數，三種主題都要能用。
- 主播收藏後不換主播、不開實況。
- 社群一次讀 12 篇，只有按「載入更多」才讀下一頁。
- 測試不讀 `example/`。瀏覽器測試一次跑一組，不同時開多個瀏覽器。
- 不改 `rulesets/` 和任何模擬結果。

## Review Focus

- 連點兩次收藏：只存一張（任務 3、4）。
- 造型 ID 相同但內容不同：車輛卡和造型都不寫入，預覽留著並顯示原因（任務 3）。
- 儲存空間滿了或伺服器失敗：不留下只存了一半的造型（任務 3）。
- 讀取途中切分類、改搜尋或關視窗：舊的回應不蓋掉新畫面（任務 5）。
- 發文內容是 `null`、陣列、HTML 字串或壞掉的 JSON：略過那一篇，其他照常顯示（任務 1、5）。

---

### Task 1: 判斷卡片類型

**Files:**
- Create: `src/garage/anyCard.ts`
- Modify: `src/garage/animalPost.ts`（匯出「取出並還原 JSON」的部分）
- Test: `tests/anyCard.test.mjs`

**Interfaces:**
- Produces:
  - `type Found = {type:'car',card:CarCard,raw:CarCard,skin?:SkinCard} | {type:'skin',card:SkinCard} | {type:'animal',card:AnimalCard} | {type:'caster',card:CasterText}`
  - `cardTypes: Record<Found['type'],string>` = `車輛卡`、`造型`、`動物卡`、`主播卡`
  - `readAny(raw:unknown,bytes:number):Found`
  - `readAnyFile(file:Blob):Promise<Found>`
  - `readAnyPost(body:string):Found`

判斷順序：比賽紀錄 → `type==='caster'` → `kind==='animal'` → `version===2` 且 `skin` 是物件 → `version===1` 且有字串 `body` 和陣列 `paintable`。之後先查大小，再交給 `readCaster`、`parseAnimalCard`、`unpackCar`、`parseSkinCard`。比賽紀錄是有 `config` 和 `results` 的物件，或開頭為 `PK` 的檔案。

- [ ] **Step 1: 寫失敗的測試**（樣本沿用 `community.test.mjs`、`casterText.test.mjs`、`animalFixture.mjs`）

```js
test('every kind of card is told apart by its content',()=>{
  for(const [type,raw] of Object.entries(samples))assert.equal(readAny(raw,1000).type,type)
})
test('a mixed-up card follows its own marker and still has to pass its own rules',()=>{
  assert.throws(()=>readAny({...samples.caster,version:2,skin:{}},1000),/主播卡/)
})
test('files that are no card say what they are',async()=>{
  await assert.rejects(readAnyFile(new Blob(['{oops'])),/檔案內容不是 JSON/)
  await assert.rejects(readAnyFile(new Blob(['PK\x03\x04'])),/比賽紀錄/)
  assert.throws(()=>readAny({version:1,config:{},results:[]},10),/這是比賽紀錄，請到「☰ → 比賽紀錄」匯入/)
  for(const raw of [null,[],'text',{},{version:3}])assert.throws(()=>readAny(raw,10),/認不出這是哪一種卡/)
})
test('a card over its own limit names its kind and the limit',()=>{
  assert.throws(()=>readAny(samples.caster,24*1024+1),/主播卡.*24 KiB/)
  assert.throws(()=>readAny(samples.skin,48*1024+1),/造型.*48 KiB/)
  assert.throws(()=>readAny(samples.car,56*1024+1),/車輛卡.*56 KiB/)
  assert.throws(()=>readAny(samples.animal,80*1024+1),/動物卡.*80 KB/)
})
test('posts of every kind are read, the shortened animal one too',()=>{
  assert.equal(readAnyPost(casterPost(caster).body).type,'caster')
  assert.deepEqual(readAnyPost(animalPost(bigAnimal,'')).card,bigAnimal)
  assert.throws(()=>readAnyPost('just talking'))
})
```

- [ ] **Step 2: 執行** `node --test tests/anyCard.test.mjs`，預期 FAIL：找不到 `anyCard.ts`
- [ ] **Step 3: 實作。** 檔案超過 80 KB 且無法判斷類型時，仍先解析再報類型。超過 1 MB 直接拒絕，不讀內容。
- [ ] **Step 4: 執行** `node --test tests/anyCard.test.mjs tests/animalPost.test.mjs tests/casterText.test.mjs tests/community.test.mjs`，預期全部 PASS
- [ ] **Step 5: Commit** `feat: 從內容判斷車輛卡、造型、動物卡和主播卡`

### Task 2: 抽出車輛卡存取

**Files:**
- Create: `src/garage/carStore.ts`
- Modify: `src/garage/collection.ts`（`request`、`load`、`save`、刪除、`detachSkin` 改用它）
- Test: `tests/carStore.test.mjs`

**Interfaces:**
- Produces:
  - `loadCars():Promise<{entries:CarEntry[],skipped:number}>`
  - `storeCar(card:CarCard,id?:string):Promise<CarEntry>`：新卡或更新過的卡排到最前面
  - `dropCar(id:string):Promise<void>`
  - `replaceCars(change:(card:CarCard)=>CarCard|undefined):Promise<void>`：`undefined` 表示不改，順序不變

模組不留快取，每次寫入前重新讀取。這樣從 ☰ 存的卡不會被已開啟的格納庫用舊清單蓋掉。`/api/car-cards` 回 404 或 HTML 時改用 `localStorage` 的 `auto-crash.carCards.v2`，判斷方式與現在相同。本機寫入時，無法讀取的舊卡原樣保留。

- [ ] **Step 1: 寫失敗的測試**

```js
for(const mode of ['server','browser'])test(`cars are stored in the ${mode}`,async t=>{
  const store=await fresh(t,mode)          // 假的 fetch 和 localStorage
  const a=await store.storeCar(car('A')),b=await store.storeCar(car('B'))
  assert.deepEqual((await store.loadCars()).entries.map(e=>e.card.name),['B','A'])
  await store.storeCar(car('A2'),a.id)
  assert.deepEqual((await store.loadCars()).entries.map(e=>e.card.name),['A2','B'])
  await store.dropCar(b.id)
  assert.deepEqual((await store.loadCars()).entries.map(e=>e.card.name),['A2'])
})
test('a card that cannot be read is counted and survives a save',async t=>{/* skipped===1，存檔後原始資料仍在 localStorage */})
test('a failed save throws and leaves the list alone',async t=>{/* setItem 拋錯；伺服器回 500 */})
```

- [ ] **Step 2: 執行** `node --test tests/carStore.test.mjs`，預期 FAIL
- [ ] **Step 3: 實作並改接 `collection.ts`**，畫面行為不變
- [ ] **Step 4: 執行** `node --test tests/carStore.test.mjs tests/carCards.test.mjs`、`npm run typecheck`、`npm run test:cars`，預期全部 PASS
- [ ] **Step 5: Commit** `refactor: 車輛卡存取移出格納庫畫面`

### Task 3: 收藏任何一種卡

**Files:**
- Create: `src/garage/keepCard.ts`、`src/commentary/keepCaster.ts`
- Modify: `src/commentary/casterSharing.ts`、`src/commentary/casterDialog.ts`
- Test: `tests/keepCard.test.mjs`

**Interfaces:**
- Consumes: 任務 1 的 `Found`，任務 2 的 `storeCar`、`loadCars`
- Produces:
  - `type Kept = {type:'car',entry:CarEntry} | {type:'skin',card:SkinCard} | {type:'animal',id:CustomRider} | {type:'caster',card:Card}`
  - `keepCard(found:Found):Promise<Kept>`
  - `ownedCheck():Promise<(found:Found)=>boolean>`：讀一次收藏，之後同步判斷
  - `keepCaster(profile:CasterText):Promise<Card>`、`casterHome():Promise<Status|null>`（`null` 表示線上版）

規則：
- 車輛卡先 `installSkin` 再 `storeCar`。存卡失敗且造型是這次才加的，就 `uninstallSkin` 還原。
- 已收藏的定義：動物用 `alreadyCollected`；造型用同 ID 且 `sameSkin`；車輛是解析後的卡片內容完全相同；主播是名字、人設、台詞相同。
- 新主播的配音、經紀公司沿用目前主播，並固定目前選擇，和現在 `casterSharing.ts` 的規則相同。

- [ ] **Step 1: 寫失敗的測試**

```js
test('a car brings its skin along',async()=>{/* 卡 1 張、installed(skin.id) 存在 */})
test('nothing stays behind when the car cannot be stored',async()=>{/* storeCar 拋錯後 installed(skin.id)===undefined */})
test('a skin with a taken ID stops the car too',async()=>{/* rejects /同 ID/，卡 0 張，原造型不變 */})
test('keeping the same card twice at once stores one',async()=>{/* Promise.all 同一個 Found 物件兩次，卡 1 張 */})
test('a kept caster does not take the seat or switch commentary on',async()=>{/* settings() 的 caster 仍是原本那位、on 不變 */})
test('owned cards are recognised for every kind',async()=>{/* 收藏前 false，收藏後 true */})
```

- [ ] **Step 2: 執行** `node --test tests/keepCard.test.mjs`，預期 FAIL
- [ ] **Step 3: 實作。** 同一個 `Found` 物件的進行中請求用 `WeakMap` 共用同一個 Promise，失敗後移除，可以重試。
- [ ] **Step 4: 執行** `node --test tests/keepCard.test.mjs` 和 `npm run typecheck`，預期 PASS
- [ ] **Step 5: Commit** `feat: 四種卡共用同一個收藏流程`

### Task 4: 預覽和匯入視窗

**Files:**
- Create: `src/garage/cardPane.ts`、`src/garage/importCard.ts`、`src/styles/community.css`
- Modify: `src/styles/style.css`、`src/garage/{collection,hangar,animalGallery,crewEditor,animalImport}.ts`、`src/commentary/casterSharing.ts`
- Test: `tests/community-browser.mjs`、`package.json`（`test:community`）；更新 `tests/browser.mjs`、`tests/animals-browser.mjs`

**Interfaces:**
- Consumes: 任務 1、3
- Produces:
  - `type Seat = {missing?:{id:CustomRider,name:string}}`
  - `type Outcome = {kept:Kept,ride:boolean}`
  - `cardPane(host:HTMLElement,found:Found,options:{picture?:string,by?:string,link?:string,seat?:Seat,owned:boolean,done:(outcome:Outcome)=>void}):()=>void`（回傳值負責停止 3D 預覽）
  - `importCard(options?:{seat?:Seat}):Promise<Outcome|undefined>`，必須直接從點擊呼叫

畫面文字：`認出來了：<類型>`；按鈕 `收進車輛圖鑑`、`收進造型圖鑑`、`收進動物圖鑑`、`加入主播名單`；有座位時主要按鈕是 `加入並上車`（已有則 `上車`，和缺少的不同則 `改坐這隻`），次要按鈕是 `只收藏`；線上版主播按鈕是 `下載 JSON`，說明是 `線上版不能存主播。請下載後，在自己電腦上用 npm run dev 開啟遊戲再匯入。`

沒有附圖的檔案：車輛和造型顯示類型圖示，動物用 `showAnimal`，主播顯示名字首字和第一條台詞。動物顯示前先跑現有的 `openAnimal` 和 `animalModel` 檢查。`animalPreview` 由這個預覽取代。

各入口收到 `Outcome` 後：
- 格納庫：車輛切到「車輛卡」並用 `cards.show(entry)` 放上展示台；造型切到「外觀造型」並選用；動物和主播只顯示 `已收藏「名稱」`。
- 動物圖鑑：`ride` 時回傳該動物並關閉，否則重畫。
- 主播設定：重畫名單，選擇不變。

- [ ] **Step 1: 寫失敗的瀏覽器測試**：從格納庫「匯入車輛卡」依序丟進四種卡，確認前收藏數都是 0，按收藏後各為 1；壞檔案顯示原因且視窗仍開著；連點收藏只有 1 張；名稱 `<img src=x onerror=...>` 顯示成文字；座位匯入有 `加入並上車`；擋掉 `/api/commentary` 後主播卡顯示 `下載 JSON`；Esc 只關匯入視窗。
- [ ] **Step 2: 執行** `npm run test:community`，預期 FAIL
- [ ] **Step 3: 實作並改接所有「匯入」按鈕。** `collection()` 的回傳值新增 `show(entry:CarEntry):Promise<void>`，移除 `receive`。
- [ ] **Step 4: 更新舊測試**：匯入車輛卡後不再按 `#storeCar`，改按 `收進車輛圖鑑`；`#lookFile` 匯入後要按 `收進造型圖鑑`。
- [ ] **Step 5: 依序執行** `npm run typecheck`、`npm run lint`、`npm run test:community`、`npm run test:animals`、`npm run test:cars`、`npm run test:browser`，預期全部 PASS
- [ ] **Step 6: Commit** `feat: 所有匯入按鈕共用同一個流程`

### Task 5: 社群圖鑑和 ☰ 入口

**Files:**
- Modify: `src/garage/community.ts`（整份改寫）、`src/garage/{hangar,animalGallery,garage}.ts`、`src/commentary/casterSharing.ts`、`src/styles/{community,paint,commentary}.css`
- Test: `tests/community-browser.mjs`；更新 `tests/browser.mjs`、`tests/animals-browser.mjs`

**Interfaces:**
- Consumes: `readAnyPost`、`ownedCheck`、`cardPane`、`importCard` 的判斷流程
- Produces: `openCommunity(options?:{type?:'car'|'animal'|'caster',seat?:Seat,done?:(outcome:Outcome)=>void}):void`，取代 `browse`、`browseAnimals`、`browseCasters`

版面數值：視窗 `min(960px,95vw)`；圖卡 `minmax(160px,1fr)`；預覽欄 300px；560px 以下圖卡兩欄，預覽改為底部滑出。分類按鈕是 `全部`、`車輛`、`動物`、`主播`，用 `aria-pressed`。選「車輛」才出現車款按鈕。

行為：
- 每篇只解析一次，解析失敗的略過。只帶造型的發文也略過。
- 搜尋比對標題、名稱、作者、帳號、簡介、車款、台詞。打字即過濾，按 Enter 才重新讀取。貼上討論串網址後讀那一篇並直接選取，分類切到「全部」。
- 桌面版自動選第一張，手機版不自動選。
- 「匯入檔案」把結果放進同一個預覽欄。
- 收藏後視窗保持開啟並標「✓ 已收藏」。例外是「加入並上車」，以及從格納庫收藏車輛卡，這兩種會關閉視窗。
- 有下一頁但過濾後是空的，格子裡顯示 `沒有符合的作品` 和 `載入更多`。
- 車輛卡正在編輯時，`#browseWorks` 和 `#importCar` 停用。
- ☰ 的「功能」區新增 `<button id="community" aria-haspopup="dialog">社群與匯入</button>`，放在比賽紀錄後面。

- [ ] **Step 1: 寫失敗的瀏覽器測試**：假的討論含四種發文、壞 JSON、`null` 和閒聊各一篇。確認只出現車輛、動物、主播三張；分類和車款過濾正確；三個入口各自先選對分類；☰ 開啟時是「全部」；從 ☰ 收藏車輛卡後再進格納庫看得到；延遲第一次回應，期間貼網址重新讀取，畫面只留後者；讀取中關閉視窗沒有錯誤；過濾為空時可載入更多且只多送一次請求；390px 寬沒有水平捲動，點圖卡會滑出預覽，Esc 先關預覽再關視窗。
- [ ] **Step 2: 執行** `npm run test:community`，預期 FAIL
- [ ] **Step 3: 實作，並刪掉不再使用的 `.works`、`.gallery form` 樣式**
- [ ] **Step 4: 更新舊測試的 `.works`、`預覽主播卡`、`預覽動物卡` 步驟**
- [ ] **Step 5: 依序執行** 任務 4 步驟 5 的指令，再加 `npm run test:phone`，預期全部 PASS
- [ ] **Step 6: 三種主題各截一張桌面和手機圖，親眼檢查**
- [ ] **Step 7: Commit** `feat: 社群改成圖鑑，車輛、動物、主播放在同一本`

### Task 6: 說明文件與 PR 1

**Files:**
- Modify: `src/garage/tours.ts`、`docs/guide.md`、`docs/images/guide/hangar-7.webp`、`docs/skin-cards.md`、`docs/caster-sharing.md`、`README.md`、`src/garage/share.ts`、`src/garage/animalPost.ts`、`src/commentary/casterText.ts`

- [ ] **Step 1:** 三種發文裡的指引統一改成 `在遊戲的「☰ → 社群與匯入」貼上本篇網址即可預覽及收藏，也可將下方 JSON 存成檔案。` 並更新對應測試。
- [ ] **Step 2:** 導覽與文件改成新流程，重截 `hangar-7.webp`。
- [ ] **Step 3: 執行** `npm test`、`npm run lint`、`npm run build`、`npm run test:tour`，預期全部 PASS
- [ ] **Step 4:** 對新增和改到的檔案跑 `git check-ignore -v`，並看 `git status` 有沒有漏掉的檔案，結果告訴使用者。
- [ ] **Step 5: Commit** `docs: 更新社群與匯入的說明`，推送分支並開 PR。不合併。

### Task 7: 造型縮圖（PR 2）

**Files:**
- Create: `src/garage/skinWall.ts`
- Modify: `src/garage/hangar.ts`、`src/garage/carPicture.ts`、`src/garage/tours.ts`、`src/styles/paint.css`、`docs/guide.md` 與相關截圖
- Test: `tests/browser.mjs`、`tests/animals-browser.mjs`、`tests/phone-browser.mjs`

**Interfaces:**
- Produces:
  - `paintPicture(paint:Paint,key:string,wanted:()=>boolean):Promise<string|undefined>`（`carPicture` 改用它，共用同一個佇列）
  - `skinWall(host:HTMLElement,pick:(skin:Skin)=>void):{show(state:{model:Model,skin:string,disabled:boolean}):void,close():void}`

行為：車款按鈕含 `全部`，預設是目前車款；圖卡 `minmax(130px,1fr)`；起始造型排第一；捲到才畫圖；點底部車款列時過濾跟著換，但目前是「全部」就維持「全部」。`draft` 為空時標示起始造型。`#lookModel`、`#lookChoice` 移除，圖卡用 `data-skin`。`#crew` 包進 `<details id="crewFold">`，標題是 `動物駕駛 · <名字>` 或 `動物駕駛 · 沒有`，缺少動物時自動展開，玩家手動開合後就不再自動改。

- [ ] **Step 1: 寫失敗的測試**：點縮圖後 `.bayLabel small` 和展示台換成該造型；在「全部」點別的車款會同步 `.fleet`；移除造型後圖卡消失並標示起始造型；沒捲到的圖卡沒有圖片；缺少動物時 `#crewFold` 是開的；編輯車輛卡時圖卡停用；390px 寬沒有水平捲動。
- [ ] **Step 2: 執行** `npm run test:browser`，預期 FAIL
- [ ] **Step 3: 實作，並把舊測試的 `selectOption('#lookChoice',id)` 換成點 `[data-skin="id"]`**
- [ ] **Step 4: 依序執行** `npm test`、`npm run lint`、`npm run build`、`npm run test:browser`、`npm run test:animals`、`npm run test:cars`、`npm run test:tour`、`npm run test:phone`，預期全部 PASS
- [ ] **Step 5: 三種主題截圖檢查，更新導覽與文件，檢查漏傳的檔案**
- [ ] **Step 6: Commit** `feat: 外觀造型改用縮圖挑選`，推送並開 PR。不合併。
