---
name: race-balance
description: 在全自動肇事專案跑模擬、批次試跑、比較車款、零件、起跑位勝率或驗證改版平衡時使用。適用於 headless balance simulation，不含瀏覽器操作測試。
---

# 全自動肇事平衡測試

在有 package.json 的專案根目錄使用 Node 24 執行既有模擬器。PowerShell 使用 npm.cmd。用 `npm run balance -- --help` 確認參數。沿用遊戲的 draw、solo 和 Race，避免另寫一套競速邏輯。

- 一般「跑模擬」執行 `npm run balance`。預設模擬單機起跑位和標準型對手，從三件中均勻任選一件，不刷新。說明這是選件假設，真人可自由刷新。
- 要看特定零件可用 `npm run balance -- --prefer 1 --refresh 2 --seed 42`，偏好編號由 1 起算，未抽到才刷新，用完次數後隨機選。比較指定搭配時查看該零件的分組場次。
- 要排除起跑位與抽選頻率的影響，執行 `npm run balance -- --mode grid`。分開解讀兩種模式。
- 比較起跑公平性時，grid 可加 `--delay 0,0.125,0.25,0.3`（各格延遲秒數）或 `--lead 6,4,2,0`（各格前移公尺）。指定 --delay 會取代遊戲內建的內道延遲（v23 起由外到內依序為 0、14、29、39 Tick，每秒 120 Tick），齊頭對照用 `--delay 0,0,0,0`。分別比較各車款跨車道勝率極差。各格僅計被測車，對手不計入分母。
- 比較其他賽道時加 `--track industrial-a`（A 工業港）、`--track coast-b`（B 海岸公路）或 `--track night-market-c`（C 港邊夜市），省略則為森林賽道。這三張有坡度，每場模擬時間約為森林的四倍，可先減少 `--runs`。
- 比較駕駛策略時加 `--driving aggressive` 或 `--driving safe`（僅限 solo、grid），只套用在受測車，對手維持標準。搭配 `--rotate` 並以同參數去掉 `--driving` 做對照。
- 改版前後使用相同模式、場數、選件策略與 Seed，分別加上 `--out before.json` 和 `--out after.json`，比對同車款和零件的勝率百分點、平均排名、完賽時間及碰撞。可用另一批 Seed 複核抽樣結果。

回報實際命令、Seed、每組場數、對手和起跑位假設。留意樣本少的組合。對手固定標準型，25% 僅是四車對稱時的參考值。使用者只要求模擬時保留原遊戲數值。
測試現行玩家亞空間跳躍時使用 npm run balance -- --warp --seed 42。以同參數去掉 --warp 做無技能對照。整體勝率看起跑位第一格，跳躍與骰點是條件分組，不可當成全場勝率。
技能對抗使用 npm run balance -- --mode duel --runs 500 --seed 42，可加 --dash-speed 1.65 測試衝鋒極速倍率。每組同車款和裝備配置輪換六種技能排列，每場兩台衝鋒、兩台跳躍。單車勝率以出賽車次為分母，技能奪冠占比以比賽場數為分母。
對抗模式可加 --dash-seconds 2 測試衝鋒時間上限。入彎會提前結束，報告中的 dashSeconds 為實際平均持續秒數。
鴨車配對測試使用 npm run balance -- --mode duel --duck-match --seed 42 --runs 250。固定同一批零件和技能，受測車輪流放四格，每格分別用標準型和橡皮鴨，下一格為靈活型，其餘兩台為標準型。每個 seed 48 場，只統計受測車，每車款每技能 12 筆。比較同技能的勝率差，另以 hits、misses、leakPct 檢查被動觸發情況。
所有模式可加 --laps 10 指定賽事圈數（1 至 30，預設 3）。對照測試請保持圈數一致，單圈無法觸發亞空間跳躍。
比較車數時使用 npm run balance -- --mode duel --duck-match --duck-field 4 --leak-step 3 --laps 10 --seed 42 --runs 120。--duck-field 接受 2、3、4，輪換受測車起跑格，全員無技能且對手均為標準型，每車款出賽次數為 runs × 車數。--leak-step 是每階減速百分點（0 至 5），只影響該次模擬。
亞空間跳躍依距離充能，各賽道相同：跑完 490 公尺（森林一圈）後第一次，之後每 1470 公尺補充一次，最多保留一次。solo --warp 的跳躍次數以每場計，骰點以每次成功發動計。duel 的 casts 為每車平均發動次數。
蟲洞開始前搖即消耗充能。被打斷或取消不退還。portals 統計開啟次數，跳躍的 casts 只計成功跳躍。
車庫顯示的適性格數用 `npm run fit -- --workers 8 --report fit.json` 更新：四張賽道各測短程與長程，輪換四個起跑格，每種「車款 × 零件」80 至 120 場，寫入 `src/garage/trackFit.json`。門檻是勝率 15%、22%、30%、40%。只改門檻時用 `npm run fit -- --from fit.json` 重算，不必重跑。
