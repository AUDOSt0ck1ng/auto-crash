# 動物卡與動物圖鑑 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 玩家可以匯入內含 GLB 的動物卡當駕駛，從圖鑑挑選，連線時朋友也看得到。

**Architecture:** 車上仍以字串記錄駕駛，自製動物為 `pet:<id>@<revision>`；讀取只檢查格式，是否擁有在顯示時才查收藏。所有動物卡都經過同一個「解壓縮、檢查」函式才交給 GLTFLoader。別人的動物隨造型訊息傳來，直接交給繪圖，不經過收藏。

**Tech Stack:** TypeScript、three.js、IndexedDB、`DecompressionStream`、node:test、playwright-core。不新增套件。

**Spec:** [2026-12-27-animal-cards-design.md](../specs/2026-12-27-animal-cards-design.md)

## Global Constraints

- 全部在 `feat/animal-cards` 分支進行，不在本機 `main` 提交。不改 `rulesets/`。
- 動物卡 JSON 上限 80 KB（`80*1024` bytes）。`id` 符合 `/^[a-z0-9-]{1,64}$/`，`revision` 為正整數；名稱 1～40 字、作者 40 字、簡介 200 字以內。
- 模型上限：解壓縮後 256 KB、5,000 三角面、6,000 頂點、32 節點、每軸 ±3。
- 貼圖只能是一張 `Textures/colormap.png`；擴充功能只允許 `KHR_texture_transform`。
- 現有 48 隻內建動物、舊車輛卡、駕駛設定和重播的讀取結果不變。
- 介面文字用繁體中文，顏色只用主題變數。使用者提供的文字一律用 `textContent`。
- 測試不可依賴 `example/`。瀏覽器測試一次只跑一種瀏覽器，並降低優先權。

## Review Focus

1. 選錯檔案（車輛卡、造型卡、主播卡）：說明這是哪種卡、該去哪裡匯入，不只說格式錯誤。→ Task 1
2. 兩個分頁先後匯入同一隻：第二個分頁視為成功，不出現資料庫錯誤。→ Task 3
3. 儲存空間不足或無法使用：說明沒有收藏成功，動物不上車，收藏清單也不多出一隻。→ Task 3
4. 模型還在載入時就換動物或移除：晚到的模型不能出現在車上。→ Task 4、Task 7
5. 名稱含 `<b>` 之類的標記：在圖鑑、預覽、座位和車輛卡都原樣顯示成文字。→ Task 7

## 檔案分工

| 檔案 | 責任 |
|---|---|
| `src/garage/riders.ts` | 內建清單、`Rider` 型別、駕駛與座位格式。不碰收藏 |
| `src/garage/animalCard.ts` | 動物卡格式、收藏、名稱查詢 |
| `src/garage/animalModel.ts` | 打包、解壓縮、檢查模型。不含 DOM |
| `src/garage/animalStorage.ts` | IndexedDB `auto-crash-animals` |
| `src/garage/riderThumb.ts` | 任一動物的縮圖元素 |
| `src/garage/animalGallery.ts`、`animalImport.ts` | 圖鑑視窗；選檔與預覽 |
| `src/rendering/animalThumbs.ts` | 產生縮圖、可旋轉的預覽 |
| `src/room/look.ts` | 組出要傳給房間的造型 |

---

### Task 1: 駕駛 ID 與動物卡格式

**Files:** Modify `src/garage/riders.ts`；Create `src/garage/animalCard.ts`；Test `tests/riders.test.mjs`、`tests/animalCard.test.mjs`

**Interfaces — Produces:**
```ts
// riders.ts
export type BuiltInRider=keyof typeof riders
export type CustomRider=`pet:${string}@${number}`
export type Rider=BuiltInRider|CustomRider
export const isBuiltIn:(id:string)=>id is BuiltInRider
export const isCustom:(id:string)=>id is CustomRider     // 只看格式
export function ridersOf(driver:Driver):Rider[]          // 駕駛與乘客，依座位順序
// animalCard.ts
export type AnimalCard={version:1,kind:'animal',id:string,revision:number,name:string,author:string,description:string,sway?:true,glb:string}
export const maxAnimalBytes=80*1024
export function parseAnimalCard(raw:unknown):AnimalCard  // 同步，不解壓縮
export const riderOf:(card:AnimalCard)=>CustomRider
export const sameAnimal:(a:AnimalCard,b:AnimalCard)=>boolean
```

- [ ] **Step 1: 寫失敗的測試**

```js
// riders.test.mjs
test('a car keeps a custom animal this browser does not have',()=>{
  const card=parseCarCard({version:2,model:'agile',name:'車',skin:{id:'starter-agile'},rider:'pet:corgi@1',passengers:[{rider:'pet:cat-2@12',seat}]})
  assert.deepEqual(ridersOf(card),['pet:corgi@1','pet:cat-2@12'])
  assert.equal(parsePaint({...defaultPaint('agile'),rider:'pet:corgi@1'}).rider,'pet:corgi@1')
  for(const rider of ['pet:','pet:corgi','pet:corgi@0','pet:corgi@01','pet:Corgi@1','pet:../x@1','pet:corgi@1/x','pet:corgi@99999999999999999999'])
    assert.throws(()=>parseCarCard({...card,rider}),/駕駛/)
})
// animalCard.test.mjs — good 為欄位齊全、glb:'H4sI' 的卡
test('an animal card is plain, small and complete',()=>{
  assert.deepEqual(parseAnimalCard({...good,name:' 柯基 ',extra:1}),{...good,name:'柯基'})
  assert.equal(riderOf(good),'pet:corgi@1')
  for(const bad of [{version:2},{id:'A b'},{revision:0},{name:' '},{name:'長'.repeat(41)},{author:'長'.repeat(41)},{description:'長'.repeat(201)},{sway:'yes'},{glb:''},{glb:'不是 base64'}])
    assert.throws(()=>parseAnimalCard({...good,...bad}))
  assert.throws(()=>parseAnimalCard({...good,glb:'A'.repeat(80*1024)}),/80 KB/)
})
test('another kind of card says where it belongs',()=>{
  assert.throws(()=>parseAnimalCard({version:2,name:'車',model:'duck',skin:{id:'starter-duck'}}),/車輛卡/)
  assert.throws(()=>parseAnimalCard({version:1,id:'x',model:'duck',body:'duck',paintable:[],defaults:{}}),/造型/)
  assert.throws(()=>parseAnimalCard({type:'caster',version:1,name:'主播',persona:'',gags:[]}),/主播/)
})
```

- [ ] **Step 2:** `node --test tests/riders.test.mjs tests/animalCard.test.mjs`，Expected: FAIL（尚無匯出）
- [ ] **Step 3: 實作。** 自製 ID 格式為 `/^pet:[a-z0-9-]{1,64}@[1-9]\d{0,8}$/`。`parseAnimalCard` 不保留未知欄位，省略的 `author`、`description` 補空字串。大小以整張卡 `JSON.stringify` 後的 UTF-8 bytes 計算。
- [ ] **Step 4:** 重跑 Step 2 與 `npm run typecheck`。Expected: PASS。型別放寬後，直接讀 `riders[id]` 的地方會報錯，此時先改用 `isBuiltIn` 判斷，否則顯示 ID；Task 3 再換成 `riderName`。
- [ ] **Step 5:** Commit `feat: 動物卡格式與自製駕駛 ID`

### Task 2: 解壓縮與檢查模型

**Files:** Create `src/garage/animalModel.ts`、`tests/animalFixture.mjs`；Test `tests/animalModel.test.mjs`

**Interfaces — Produces:**
```ts
export function checkAnimal(glb:Uint8Array):void                                        // 不合格就 throw
export async function openAnimal(card:AnimalCard):Promise<Uint8Array>                   // 解壓縮並檢查
export async function packAnimal(glb:Uint8Array,fields:Omit<AnimalCard,'version'|'kind'|'glb'>):Promise<AnimalCard> // 檢查、gzip、base64、parseAnimalCard
```
`animalFixture.mjs` 匯出 `petBytes(id='shiba')`、`animal(fields={},id='shiba'):Promise<AnimalCard>`、`editGlb(bytes,change:(json)=>void):Uint8Array`（改 JSON 區塊後重算長度與補齊）。

- [ ] **Step 1: 寫失敗的測試**

```js
test('every built-in animal fits the rules and one card',async()=>{
  assert.equal(Object.keys(riders).length,48)
  for(const id of Object.keys(riders)){
    const card=await animal({id},id)
    assert.deepEqual(Buffer.from(await openAnimal(card)),Buffer.from(petBytes(id)),id)
  }
})
const rejects=(change,why)=>assert.throws(()=>checkAnimal(editGlb(petBytes(),change)),why)
test('a model can neither reach the network nor hang the game',()=>{
  rejects(j=>{j.images[0].uri='https://example.com/a.png'},/貼圖/)
  rejects(j=>{j.images[0].uri='../../x.png'},/貼圖/)
  rejects(j=>{j.images.push(j.images[0])},/貼圖/)
  rejects(j=>{j.buffers[0].uri='https://example.com/a.bin'},/內嵌/)
  rejects(j=>{j.extensionsUsed=['KHR_draco_mesh_compression']},/擴充/)
  rejects(j=>{j.nodes.find(n=>n.name==='body').children.push(0)},/節點/)   // 循環
  rejects(j=>{j.scenes[0].nodes.push(1)},/節點/)
  rejects(j=>{j.animations=[{}]},/動畫/)
  rejects(j=>{j.skins=[{}]},/骨架/)
  rejects(j=>{j.accessors[0].sparse={}},/sparse/)
})
test('a model has a body, a sane size and data that is really there',()=>{
  rejects(j=>{j.nodes.find(n=>n.name==='body').name='torso'},/body/)
  rejects(j=>{j.nodes[0].scale=[9,9,9]},/範圍/)
  rejects(j=>{j.nodes[0].translation=[0,1e9,0]},/範圍/)
  rejects(j=>{j.accessors[0].count=1e9},/資料/)
  for(const bytes of [new Uint8Array(),petBytes().slice(0,500),new Uint8Array(100)])assert.throws(()=>checkAnimal(bytes),/GLB/)
})
test('unpacking stops at 256 KB',async()=>{
  const glb=gzipSync(Buffer.alloc(40*1024*1024)).toString('base64')
  await assert.rejects(openAnimal({...await animal(),glb}),/256 KB/)
  await assert.rejects(openAnimal({...await animal(),glb:'AAAA'}),/壓縮/)
})
```
另加兩個測試：把同一個 mesh 掛在多個節點，使實際繪製超過 5,000 面時要拒絕；索引值超過頂點數時要拒絕。

- [ ] **Step 2:** `node --test tests/animalModel.test.mjs`，Expected: FAIL
- [ ] **Step 3: 實作。**
  - 逐塊讀取 `DecompressionStream('gzip')`，累計超過 256 KB 就 `cancel()` 並 throw。
  - 面數和頂點依「節點實際引用的 mesh」累計，不是依 mesh 清單。
  - 範圍要讀 BIN 裡的真實頂點，套用節點世界矩陣（three 的 `Matrix4`），不相信檔案自稱的 `min`／`max`；非有限數值也拒絕。
  - 每個 accessor、bufferView 都必須落在 BIN 內。POSITION 只接受 FLOAT VEC3，並處理 `byteStride`。primitive 只接受三角形。
- [ ] **Step 4:** 重跑，Expected: PASS
- [ ] **Step 5:** Commit `feat: 檢查匯入的動物模型`

### Task 3: 收藏與儲存

**Files:** Create `src/garage/animalStorage.ts`；Modify `src/garage/animalCard.ts`、`src/main.ts`、`src/garage/collection.ts`、`src/garage/crewEditor.ts`；Test `tests/animalStorage.test.mjs`

**Interfaces — Produces（animalCard.ts）:**
```ts
export const animals:()=>readonly AnimalCard[]
export const findAnimal:(id:string)=>AnimalCard|undefined
export const hasRider:(id:Rider)=>boolean                                    // 內建或已收藏
export function riderName(id:Rider,names?:Partial<Record<string,string>>):string // 收藏名稱 → names → 不含 pet: 的 ID
export async function installAnimal(card:AnimalCard,persist=true):Promise<'added'|'owned'>
export async function uninstallAnimal(id:CustomRider):Promise<void>
export async function restoreAnimals():Promise<void>
export const animalThumbOf:(id:CustomRider)=>string|undefined                // data URL
export async function keepThumb(id:CustomRider,url:string):Promise<void>
```
資料庫 `auto-crash-animals` 版本 1，store `animals`，`keyPath:'key'`，每筆為 `{key:CustomRider,card,thumb?}`。

- [ ] **Step 1: 寫失敗的測試**（`fake-indexeddb`，照 `skinStorage.test.mjs` 的寫法）
  - `imports survive reopening`：安裝、重新載入後 `findAnimal('pet:corgi@1')` 相等，縮圖也在；移除後重載不再出現。
  - `the same animal twice is one, a different one with its ID is refused`：第二次回傳 `'owned'`；同 ID 同版本但 `glb` 不同時 reject `/同 ID/`，原卡不變；`revision:2` 可並存。
  - `another tab got there first`：直接寫入相同記錄後再 `installAnimal`，回傳成功而不丟 `ConstraintError`；若資料庫裡內容不同則 reject `/同 ID/`。
  - `nothing is collected when saving fails`：讓 `put` 失敗，`installAnimal` reject，且 `findAnimal` 為 `undefined`。
  - `one broken record hides nothing else`：一筆壞資料加一筆好資料，只載入好的。
  - `a browser without storage still starts`：`indexedDB.open` 失敗時 `restoreAnimals()` 不 reject。
  - `names`：`riderName('fox')==='狐狸'`；缺少時 `riderName('pet:corgi@1',{'pet:corgi@1':'柯基'})==='柯基'`，沒有名字時為 `'corgi@1'`。
- [ ] **Step 2:** `node --test tests/animalStorage.test.mjs`，Expected: FAIL
- [ ] **Step 3: 實作。** 同一筆 transaction 內先讀再寫，兩個分頁才不會互相覆蓋。`main.ts` 在 `restoreSkins()` 旁一起等待。所有 `riders[id]` 顯示名稱處改用 `riderName`。
- [ ] **Step 4:** 重跑測試與 `npm run typecheck`，Expected: PASS
- [ ] **Step 5:** Commit `feat: 收藏自製動物`

### Task 4: 在車上顯示自製動物

**Files:** Modify `src/rendering/rider.ts`、`src/rendering/scene.ts:354-363`；Test `tests/riderCards.test.mjs`

**Interfaces — Produces:**
```ts
// rider.ts
export function animalModel(card:AnimalCard):Promise<T.Group>
// crew().set 的成員多一個選填欄位 animal?:AnimalCard
// scene.ts；animals 省略時查自己的收藏，有給陣列（含空陣列）時只用陣列
export function applyPaint(id:number,paint:Paint,seat?:Seat|null,card?:Skin,animals?:readonly AnimalCard[]):void
```

- [ ] **Step 1: 寫失敗的測試**（Node 直接用 `crew(new T.Group())`；Node 沒有圖片載入時，在測試裡替換 `T.ImageLoader.prototype.load`）
  - 自製動物會掛上 `body` 與 `tail`；`sway:true` 時 `move` 帶 time 會使 `body.rotation.z` 不為 0，沒有 `sway` 則為 0。
  - 載入途中換成別隻或移除，等兩者都完成後，車上只有最後選的那隻（或沒有）。
  - ID 相同但卡片內容不同時會換成新模型。
  - 沒有卡片或模型損壞時座位為空、不丟例外，其他成員仍在。
- [ ] **Step 2:** `node --test tests/riderCards.test.mjs`，Expected: FAIL
- [ ] **Step 3: 實作。** 流程為 `openAnimal` → `GLTFLoader.parseAsync(buffer,BASE_URL+'pets/')`，讓唯一的貼圖路徑指到內建調色盤。`driver.set` 的「沒有改變」判斷要加入卡片。快取以 `card.glb` 為鍵，最多 24 份，淘汰最舊的並 dispose 其 geometry。內建動物的載入方式不變。
- [ ] **Step 4:** 重跑測試與 `npm run typecheck`，Expected: PASS
- [ ] **Step 5:** Commit `feat: 顯示自製動物駕駛`

### Task 5: 車輛卡記住動物名稱

**Files:** Modify `src/garage/carCard.ts`、`src/garage/collection.ts`、`src/garage/share.ts`；Test `tests/carCards.test.mjs`

**Interfaces — Produces:**
```ts
// CarCard 多 animalNames?:Partial<Record<CustomRider,string>>
export function nameAnimals(card:CarCard):CarCard   // 補上已收藏動物的名稱，保留缺少者原本的名稱
export const missingAnimals:(card:CarCard)=>string[] // 缺少動物的名稱
```

- [ ] **Step 1: 寫失敗的測試**
  - `parseCarCard` 只留下車上有的動物名稱；值不是 1～40 字的字串就 throw。沒有自製動物的卡不會多出 `animalNames`。
  - 經過本機伺服器 POST 再 GET，`animalNames` 仍在（沿用此檔現有的伺服器測試方式）。
  - 收藏柯基後 `nameAnimals` 補上名稱；移除後再次 `nameAnimals`，名稱仍在，`missingAnimals` 為 `['柯基']`。
  - `packCar` 後的 JSON 不含 `glb`。
- [ ] **Step 2:** `node --test tests/carCards.test.mjs`，Expected: FAIL
- [ ] **Step 3: 實作。** `collection.ts` 的 `draft()` 套用 `nameAnimals`；卡片列表在缺少時加上「缺少動物『柯基』」。`exportCar` 對每隻自製動物加一行「自製動物『柯基』不包含在車輛卡內，請另外傳送動物卡」。匯入含有缺少動物的車輛卡時照常開啟。
- [ ] **Step 4:** 重跑測試與 `npm run typecheck`，Expected: PASS
- [ ] **Step 5:** Commit `feat: 車輛卡標示缺少的自製動物`

### Task 6: 縮圖與預覽

**Files:** Create `src/rendering/animalThumbs.ts`、`src/garage/riderThumb.ts`、`tools/pets/thumbs.mjs`、`public/pets/thumbs.webp`；Test `tests/riderThumb.test.mjs`

**Interfaces — Produces:**
```ts
// animalThumbs.ts
export const thumbSize=128
export async function animalThumb(card:AnimalCard):Promise<string>                 // WebP data URL
export async function showAnimal(canvas:HTMLCanvasElement,card:AnimalCard):Promise<()=>void> // 可拖曳旋轉，回傳清除函式
export function drawThumb(renderer:T.WebGLRenderer,model:T.Object3D):void          // 工具與遊戲共用鏡頭與燈光
// riderThumb.ts
export const thumbColumns=8
export function thumbCell(id:BuiltInRider):{x:number,y:number}
export function riderThumb(id:Rider):HTMLElement                                    // <span class="riderThumb" aria-hidden="true">
```

- [ ] **Step 1: 寫失敗的測試**：讀 `public/pets/thumbs.webp` 標頭，尺寸為 1024×768（8 欄、每格 128）；檔案小於 150 KB；48 隻的 `thumbCell` 都不重複且落在圖內。
- [ ] **Step 2:** `node --test tests/riderThumb.test.mjs`，Expected: FAIL（沒有圖檔）
- [ ] **Step 3: 實作並產生圖檔。** 格子順序為 `Object.keys(riders)`。鏡頭沿用草稿：FOV 28、距離 5.4、仰角 .25、方位 .5、看向 `(0,.85,0)`；燈光同 `tools/pets/preview.mjs`。遊戲內共用一個離屏 renderer，用完 `dispose()` 並 `forceContextLoss()`。自製動物沒有縮圖時先顯示空格，產生後以 `keepThumb` 保存。執行 `node tools/pets/thumbs.mjs`。
- [ ] **Step 4:** 重跑測試，Expected: PASS。打開 `public/pets/thumbs.webp` 目視 48 隻都完整、沒有被切到。
- [ ] **Step 5:** Commit `feat: 動物縮圖`

### Task 7: 圖鑑、匯入與座位介面

**Files:** Create `src/garage/animalGallery.ts`、`src/garage/animalImport.ts`、`src/styles/animals.css`、`tests/animals-browser.mjs`；Modify `src/garage/crewEditor.ts`、`src/garage/collection.ts`、`src/garage/hangar.ts:211-217`、`src/garage/confirmRemoval.ts`、`src/styles/style.css`、`src/styles/paint.css`、`package.json`

**Interfaces — Produces:**
```ts
// animalImport.ts。取消時為 undefined；檔案不合格時 throw「無法匯入『檔名』：原因」
export function importAnimal(options?:{missing?:{id:CustomRider,name:string}}):Promise<{card:AnimalCard,ride:boolean}|undefined>
// animalGallery.ts。選定後關閉並回傳；直接關閉為 undefined
export function animalGallery(options:{current?:Rider,uses:(id:CustomRider)=>Promise<number>,removed:()=>void}):Promise<Rider|undefined>
// crewEditor 多一個參數
export function crewEditor(host:HTMLElement,driver:Driver,own:Seat|undefined,changed:(driver:Driver)=>void,
  extra:{uses:(id:CustomRider)=>Promise<number>,names?:CarCard['animalNames']}):void
// collection() 回傳物件多 animalUses(id:CustomRider):Promise<number>
```

- [ ] **Step 1: 寫失敗的瀏覽器測試。** 動物卡在測試中由 `animalFixture.mjs` 產生，用 `setInputFiles` 或 filechooser 交給頁面。`package.json` 加 `"test:animals":"node tests/animals-browser.mjs"`，第一個參數可為 `chromium`（預設）或 `webkit`，並比照 `rooms-browser.mjs` 降低優先權。每個流程用全新的 context：
  1. 新增 → 點「貓咪」→ 圖鑑關閉、座位顯示貓咪、輔助名稱正確。
  2. 新增 → 匯入 → 預覽 →「加入並上車」；重新整理後動物仍在圖鑑裡。
  3. 「只收藏」回到圖鑑且未上車；「取消」什麼都沒留下；再次匯入同一隻時，按鈕為「上車」，且沒有「只收藏」。
  4. 更換動物時，目前那隻標示為選取，換完後座位設定不變。
  5. 匯入 81 KB 的檔案、車輛卡和壞掉的 GLB：圖鑑仍開著，訊息以「無法匯入」開頭。
  6. 存成車輛卡 → 刪除動物，確認視窗寫「1 張車輛卡正在使用」→ 座位顯示「這台電腦沒有這隻動物」→ 其他動物仍在 → 儲存車輛卡 → 重新匯入後坐回原位，座位設定相同。
  7. 缺少柯基時匯入別隻，出現「這不是缺少的『柯基』」；「只收藏」後仍缺少，「改坐這隻」後換成新動物。
  8. 名稱 `<b>壞</b>` 在圖鑑、預覽、座位、車輛卡列表都顯示原文，頁面沒有新增 `<b>` 元素。
  9. 連續快速更換三隻，最後展示台與座位都是第三隻，且沒有頁面錯誤。
  10. 只用鍵盤完成：新增、搜尋、選取、開啟 ⋯、匯出（檢查下載檔可通過 `parseAnimalCard`）；Esc 只關閉最上層視窗，焦點回到開啟它的按鈕。
  11. 三種主題 × 1280×800、1080×1920、375×760：圖鑑、預覽和缺少動物的座位沒有超出畫面或左右捲動。給資料夾參數時保存截圖。
- [ ] **Step 2:** `npm run test:animals`，Expected: FAIL
- [ ] **Step 3: 實作。** 文字、順序和版面照設計文件「介面」一節，可參考 `.superpowers/brainstorm/*/content/animal-flow-v2.html`（不納入 Git）。補充決定：
  - 匯入流程為 `parseAnimalCard` → `openAnimal` → 預覽，全部通過才顯示預覽；檔案先看 `file.size`，超過 80 KB 就不讀取。
  - 預覽回傳後，由呼叫端先 `installAnimal` 成功才更換座位；失敗時顯示原因，不上車。
  - 儲存成功後，再產生並保存縮圖。縮圖失敗不影響收藏。
  - `uses` 失敗時，確認視窗省略張數那一句；為 0 時寫「目前沒有車輛卡使用」。
  - 刪除後重新呼叫 `changed`，展示台立即更新。
  - 移除 `populateRiders`、`.crewAnimal`，以及只有它們使用的樣式。
- [ ] **Step 4:** `npm run test:animals`，通過後再跑 `npm run test:animals -- webkit`。Expected: 兩者 PASS。查看各主題截圖。
- [ ] **Step 5:** `npm test`、`npm run typecheck`、`npm run lint`，再依序跑 `npm run build`、`npm run test:browser`、`npm run test:tour`。Expected: PASS
- [ ] **Step 6:** Commit `feat: 動物圖鑑與匯入`

### Task 8: 連線房間

**Files:** Create `src/room/look.ts`；Modify `src/game/lineup.ts`、`src/room/protocol.ts:8`、`src/room/roomScreen.ts:110-130,226-238`、`src/room/session.ts`、`src/game/raceController.ts:54`、`src/dev/fakeRoom.ts`；Test `tests/lineup.test.mjs`、`tests/roomLook.test.mjs`、`tests/rooms-browser.mjs`

**Interfaces — Produces:**
```ts
// lineup.ts：Look 多 animals?:AnimalCard[]。readLook 一律回傳陣列；自己的造型省略
// room/look.ts
export function sharedLook(paint:Paint,card?:SkinCard,limit=limits.look):{look?:object,dropped?:'animals'|'look'}
```

- [ ] **Step 1: 寫失敗的測試**
  - `readLook` 只留下 `paint` 用到的動物，重複的只留一份；沒有傳來時為 `[]`；格式不合的那隻略過，車子造型仍可讀。
  - 自己收藏了不同內容的 `pet:corgi@1` 時，`readLook` 回傳的是對方那份，且收藏不變。
  - `inSeatColor` 換色後仍保留 `animals`（目前會丟掉其他欄位）。
  - `sharedLook`：同一隻坐兩個位子只放一次；四張各 80 KB 的卡加 16 KB 造型在上限內；`limit` 不夠時 `dropped==='animals'` 且仍有造型，再不夠時 `dropped==='look'`、`look` 為 `undefined`。
  - `protocolVersion===3`。
- [ ] **Step 2:** `node --test tests/lineup.test.mjs tests/roomLook.test.mjs`，Expected: FAIL
- [ ] **Step 3: 實作。** 顯示別人的車時，`roomScreen` 與 `raceController` 都把 `look.animals` 交給 `applyPaint`。提示文字為「自製動物太大，朋友看不到」；整個造型太大時沿用原本文字。
- [ ] **Step 4:** 重跑 Step 2，加上 `npm run typecheck`、`npm run test:room`。Expected: PASS
- [ ] **Step 5:** `rooms-browser.mjs` 的一位玩家先匯入動物再進房，另一位的畫面要載入該動物，且另一位的 `auto-crash-animals` 為空。執行 `npm run test:rooms -- <暫存資料夾> toybox`，Expected: PASS
- [ ] **Step 6:** Commit `feat: 連線時顯示朋友的自製動物`

### Task 9: 製作工具與文件

**Files:** Create `tools/pets/card.mjs`；Modify `tools/pets/kit.mjs`、`tools/pets/preview.mjs`、`skills/create-pet/SKILL.md`、`AGENTS.md`、`docs/skin-cards.md`、`docs/architecture.md`；Test `tests/petTools.test.mjs`

**Interfaces — Produces:** `node tools/pets/card.mjs <id> --name 柯基 [--author A] [--description D] [--revision 1] [--sway]`，讀寫 `example/animals/<id>/<id>.glb` 與 `<id>.json`。模組匯出 `petFolder(id):URL`：內建動物為 `public/pets/`，其他為 `example/animals/<id>/`。

- [ ] **Step 1: 寫失敗的測試**：`petFolder('shiba')` 與 `petFolder('corgi')` 位置正確；在暫存資料夾打包柴犬 GLB，輸出可通過 `parseAnimalCard` 與 `openAnimal`；缺少 `--name` 時結束代碼不為 0。命令加 `--folder` 供測試指定位置。
- [ ] **Step 2:** `node --test tests/petTools.test.mjs`，Expected: FAIL
- [ ] **Step 3: 實作。** `writePet` 改寫入 `petFolder(id)`。`preview.mjs` 從同一位置讀 GLB；自製動物的坐車圖改由頁面匯入動物卡後拍攝，內建動物則從圖鑑選取。
- [ ] **Step 4:** 重跑測試，再執行 `node tools/pets/shiba.mjs`，`git status` 應顯示 `public/pets/shiba.glb` 沒有改變。以柴犬造型檔複製一份到暫存 ID `corgi-test` 走完產生、打包、預覽，完成後刪除自己建立的檔案。
- [ ] **Step 5: 更新文件。** `create-pet` 第 3 步改為「打包成動物卡」，第 5 步改為交付 `example/animals/<id>/`，並移除加入內建清單的說明。`AGENTS.md` 在新造型規則後補一句：新動物一律做成動物卡匯入，放在 `./example/animals/<id>/`，不加入內建清單。`docs/skin-cards.md` 的「動物駕駛」加入圖鑑、匯入、缺少動物、備份提醒與卡片格式。`docs/architecture.md` 更新檔案分工。
- [ ] **Step 6:** Commit `docs: 新動物改為動物卡`

### Task 10: 最終檢查

- [ ] **Step 1:** 同時執行 `npm test`、`npm run typecheck`、`npm run lint`，再執行 `npm run build`。Expected: PASS
- [ ] **Step 2:** 依序執行 `npm run test:browser`、`npm run test:animals`、`npm run test:animals -- webkit`、`npm run test:tour`、`npm run test:playback`、`npm run test:players`、`npm run test:rooms`。Expected: PASS
- [ ] **Step 3:** 用 `npm run dev` 實際匯入一隻動物，看牠在格納庫、比賽和重播裡都正常。確認 `git diff main -- rulesets public/pets/*.glb` 沒有內容。
- [ ] **Step 4:** 給使用者看三種主題的截圖並請對方試用。推送、開 PR 與部署等使用者同意；提醒房間 Worker 與網站要一起部署。
