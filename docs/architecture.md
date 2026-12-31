# 專案架構

[遊戲入口](../src/main.ts) 載入樣式後呼叫 `runGame()`，先顯示開始畫面。[比賽控制器](../src/game/raceController.ts) 管理目前的比賽、播放時鐘、暫停、鏡頭與畫面切換。出賽準備、歷史紀錄和結算畫面透過傳入的 `start` 函式啟動比賽或重播。

## 從功能找檔案

| 想改的功能 | 從這裡開始 |
| --- | --- |
| 選車、零件、出賽準備 | [garage.ts](../src/garage/garage.ts) |
| 塗裝、造型 | [paintEditor.ts](../src/garage/paintEditor.ts) 和 [looks.ts](../src/garage/looks.ts) |
| 開始畫面、連線房間 | [room](../src/room/) 中的 session.ts（流程）、roomScreen.ts（畫面）、connection.ts（連線）和 room.ts（規則） |
| 賽道、車體、攝影機與視覺特效 | [rendering](../src/rendering/) ：主場景 scene.ts，[maps](../src/rendering/maps/)（各賽道與布景）、[vehicles](../src/rendering/vehicles/)（車體、駕駛與動作）、[effects](../src/rendering/effects/)（技能、碰撞、速度感與車頂標示） |
| 比賽結算、回放時間軸 | [results.ts](../src/game/results.ts) 和 [timeline.ts](../src/game/timeline.ts) |
| 肇事報告（事件偵測、原因規則、報告模板） | [incidents.ts](../src/game/incidents.ts) 和 [incidentReport.ts](../src/game/incidentReport.ts) |
| 肇事報告連動重播（跳轉時間、進度條標記、比賽中觸發提示） | [incidentHints.ts](../src/game/incidentHints.ts)，畫面接在 [raceController.ts](../src/game/raceController.ts) 和 [results.ts](../src/game/results.ts) |
| 紀錄、收藏、匯入匯出 | [history](../src/history/) 中的 historyDialog.ts、favorites.ts 和 exportDialog.ts |
| 主播設定、頭像、配音播放 | [commentary](../src/commentary/) 中的 casterDialog.ts、casterEditor.ts 和 broadcast.ts |
| 背景音樂、音效、語音混音 | [sound.ts](../src/audio/sound.ts) |
| 惡搞模式 | [chaos.ts](../src/game/chaos.ts) 轉出規則給遊戲並算隊伍勝負，[chaosSettings.ts](../src/garage/chaosSettings.ts) 是比賽設定中的進階設定面板。規則檔在 rulesets/v26，見[規則版本指南](../rulesets/README.md#惡搞模式) |
| A 工業港、B 海岸公路、C 港邊夜市地圖 | [cityTracks.ts](../src/game/cityTracks.ts) 列出可選的城市賽道，場景在 [industrialA.ts](../src/rendering/maps/industrialA.ts)、[coast.ts](../src/rendering/maps/coast.ts) 和 [nightMarket.ts](../src/rendering/maps/nightMarket.ts) |
| 維修站 | [pit.ts](../rulesets/v26/pit.ts)（進站判斷、路線與秒數），車頂看板的文字在 [pitSign.ts](../src/game/pitSign.ts)，畫面在 [pitScene.ts](../src/rendering/effects/pitScene.ts) |
| 新手導覽 | [tours.ts](../src/garage/tours.ts)（車庫、格納庫的步驟與文字）和 [tour.ts](../src/ui/tour.ts)（遮罩、框選與已看過紀錄） |
| 錄製與重播 | [recording](../src/recording/) 中的 record.ts（錄製）、pack.ts（壓縮與檢查）、playback.ts（播放）和 worker.ts（背景計算） |
| 動物駕駛 | [riders.ts](../src/garage/riders.ts)（內建清單、座位與資料檢查）、[animalCard.ts](../src/garage/animalCard.ts)（動物卡與收藏）、[animalModel.ts](../src/garage/animalModel.ts)（檢查匯入的模型）、[animalGallery.ts](../src/garage/animalGallery.ts)（圖鑑）、[rider.ts](../src/rendering/vehicles/rider.ts)（載入與擺放模型）和 [tools/pets](../tools/pets/)（自製動物的產生程式） |
| 主題、共用圖示、畫面樣式 | [ui](../src/ui/) 和 [樣式入口](../src/styles/style.css)，後者決定 CSS 載入順序 |

## 開發用的預覽頁

[previews](../previews/) 裡的頁面只在 `npm run dev` 下開啟，不會進正式版，程式在 [src/dev](../src/dev/)。

| 網址 | 用途 |
| --- | --- |
| `/previews/models.html` | 逐一檢視 Racing Kit 模型的尺寸與三角面數 |
| `/previews/map-walk.html` | 自由視角走進任何一張地圖 |
| `/previews/industrial-a.html`、`coast-b.html`、`night-market-c.html` | 各城市賽道的固定視角導覽 |

## 模擬與重播

[規則版本索引](../rulesets/index.ts) 載入比賽紀錄指定的版本。新比賽使用最新版，遊戲透過 `src/game/` 中的 race.ts、vehicles.ts、track.ts 等檔案引用。重播用保存的設定和亂數種子重跑，已發布的 [rulesets](../rulesets/README.md) 必須維持相容。

## 執行環境與資料

- [Vite 設定](../vite.config.mjs) 在開發與預覽時掛載 [SQLite 收藏](../server/favoritesDb.mjs) 和 [實況服務](../server/commentary.mjs)。收藏、主播卡與語音快取都放在本機 `data/`。
- [房間伺服器](../worker/index.ts) 是 Cloudflare Worker。開發與預覽時由 [rooms.mjs](../server/rooms.mjs) 在本機模擬，第一次有人建立或加入房間才啟動，不會連到 Cloudflare。
- 車輛卡、收藏、主播與 GitHub 登入只給在這台電腦開啟 `localhost` 的人，由 [owner.mjs](../server/owner.mjs) 判斷。其他人只能使用房間，資料存在自己的瀏覽器。
- 公開網站放在 Cloudflare Pages，設定與轉接程式在 [worker/site](../worker/site/)，房間連線轉給上述的 Worker。合併到 `main` 不會自動部署；在 GitHub 的 Actions 執行 [Deploy](../.github/workflows/deploy.yml) 才會測試、建置並部署兩邊，需要 `CLOUDFLARE_API_TOKEN` 與 `CLOUDFLARE_ACCOUNT_ID` 兩個 secret。也可以在本機執行 `npx wrangler login` 後用 `npm run deploy`。
- 直接提供 `dist/` 的靜態網站時，收藏使用瀏覽器儲存空間，沒有本機實況服務。最近比賽紀錄在兩種模式下都由瀏覽器保存。
- [assets](../assets/) 存放程式引用的模型、貼圖與音訊。[public](../public/) 中的圖示、工作人員檔案與[動物駕駛模型](../public/pets/)會原樣複製到建置目錄。本專案的原始素材放在不入版控的 `origin/`，多個專案共用的素材包（Kenney 等）放在專案外的 `../asset-library/`，只複製用到的檔案進 `assets/art/`。
- [tools](../tools/) 收納平衡模擬、語音和音效工具。[tests](../tests/) 收納自動化測試與替身程式。舊版規則的重播基準在 [tests/fixtures](../tests/fixtures/)。
