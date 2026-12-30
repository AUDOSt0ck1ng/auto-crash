![鴨鴨車](public/duck-car.png)

# AUTO CRASH · 全自動肇事

**你負責改車，AI 負責肇事。**

一款用 Three.js 和 TypeScript 製作的 3D 自動賽車遊戲。挑車、選零件、換上專屬塗裝，發車後就能放開鍵盤，看你的改裝策略能不能撐過第一個彎。

![鴨鴨車在彎道與對手並排競速，接著衝向終點](docs/images/demo.webp)

## Windows 快速啟動

1. 安裝 [Node.js](https://nodejs.org/) 24 或更新版本，保留隨附的 npm。
2. 下載專案 ZIP 並完整解壓縮，或用 Git 複製專案。
3. 雙擊根目錄的 **`start.bat`**。首次啟動需要連網安裝遊戲套件，完成後會自動開啟瀏覽器。

遊玩時請保持命令視窗開啟，結束時關閉該視窗即可。啟動器會在首次使用或 `package-lock.json` 變更時重新安裝套件。若看到缺少 uv 的提示，仍可正常比賽。

## 環境需求

| 工具 | 用途 | 何時需要 |
| --- | --- | --- |
| Node.js 24 與 npm | 安裝遊戲套件、啟動伺服器、建置與測試 | 本機遊玩和開發 |
| [uv](https://docs.astral.sh/uv/) | 執行 Python 配音腳本並管理其依賴 | 實況配音或錄製工作人員語音 |
| Claude Code 或 Codex CLI | 生成實況講稿 | 開啟 AI 實況時擇一設定，也可自訂指令 |
| Windows 內建語音或本機 VoiceStudio | 將講稿轉成語音 | 配音時擇一 |

## 手動啟動與第一場比賽

使用命令列啟動時，在專案根目錄執行以下指令。已用啟動器開啟遊戲的玩家可直接跳到選車步驟。

```sh
npm ci
npm run dev
```

用瀏覽器開啟終端機顯示的網址，通常是 [localhost:5173](http://localhost:5173/)。一般遊玩無需設定 AI 服務或另外安裝資料庫。

1. 在開始畫面選「開始玩」，挑選車款和零件。想在車群裡一眼認出自己的車，可以先改塗裝。
2. 開始比賽，切換鏡頭觀察各車的表現。所有車輛都會自動駕駛。
3. 賽後重播精彩片段，或匯出整場比賽的 JSON，讓朋友匯入重播。

每個按鈕的用途見[圖解操作導覽](docs/guide.md)，遊戲中也可從 ☰ 選單的「導覽」播放。

## 和朋友一起玩

打開 [auto-crash.pages.dev](https://auto-crash.pages.dev) 就能玩，不必安裝或註冊。網站上的車輛卡、最愛與紀錄存在各自的瀏覽器，可以瀏覽社群或貼上討論串網址匯入，不必登入。網站沒有 AI 主播，也不能一鍵發布到 GitHub。

想在自己的電腦上試，執行 `npm run dev`，按「和朋友一起玩」建立房間後按「複製邀請連結」，貼到另一個分頁或視窗，就會以另一位玩家的身分加入。

邀請連結的網址是 `friend.localhost`。從那裡進來的人沒有你的車輛卡、收藏與主播，資料存在自己的瀏覽器。直接打開 `localhost` 的無痕視窗仍算是你本人，會看到你的資料。

1. 在出賽準備按「和朋友一起玩」建立房間，再把房號或邀請連結給朋友。
2. 每個房間最多 8 人。惡搞模式 8 人都上場，競速型 4 人上場，其他人觀戰，下一場優先。空位由電腦補上。
3. 各自改車、選零件。多人時每場只能刷新零件 3 次。大家都準備好後，由房主開始。
4. 所有人看同一場比賽，結束後回到房間再來一場。

斷線或關掉網頁後，用同一個瀏覽器可以回到原本的房間。惡搞模式可以自己選隊：點對面的空位，或點自己的名字換隊，對面滿 4 人就要請房主幫忙。房主可以把名單上的玩家直接拖到對面：放在空位就換隊，放在別人身上就兩人對調；點玩家可以請他離開。

## 惡搞模式

在出賽準備把模式切到「惡搞」，就會變成 8 台車的 4v4 碰碰車賽跑。你設定自己的車，在「更改」裡選藍隊或紅隊，隊友與對手隨機。

- 起跑前 3 秒不會互撞，之後撞到敵人就彈飛翻滾，還會連環撞。車越輕飛得越遠，重車幾乎不動。踩到加速板會強制暴衝，不能煞車也不能轉向，撞到人就把對方撞飛 40 到 60 公尺，衝進彎道時會賭一把甩尾，失敗就撞牆，像彈珠一樣彈來彈去。隊友之間不會互相撞飛，暴衝時只會把隊友推開。
- 第一台車衝線後倒數 15 秒，來得及衝線的車才有分數。依序得 10、8、6、5、4、3、2、1 分，總分高的隊伍獲勝。
- 每 25 秒擲一次骰子決定突發事件：遣返起點、時空干涉、道刺危機、彈簧風暴、綠色通道。骰面與間隔都能在「進階設定」修改。
- 比賽設定裡的「進階設定」可以調整突發事件、碰撞、加速板、撞飛、AI 與計分，設定會隨比賽紀錄保存。
- 可在三寶森林（預設 10 圈）、A 工業港、B 海岸公路和 C 港邊夜市（預設各 3 圈）比賽，四張圖都約 2 分半，圈數多一點才好玩。本機可以開 AI 實況，多人比賽除外。

## 格納庫與作品分享

在出賽準備點扳手圖示進入「格納庫」。拖曳車身或按左右方向鍵旋轉視角，滾動滑鼠滾輪縮放。

- 按車名下的**車輛數據**可展開各車款的性能與駕駛特性，並與目前的出賽車輛比較。
- **車輛卡**使用 v2 格式保存車名、車款、造型引用及選填的作者與簡介，可另存搭配或設為出賽車輛。「開啟圖鑑」以圖片列出全部收藏，可搜尋，並依車款、有無動物駕駛和 ★ 最愛過濾。
- **外觀造型**以縮圖列出造型，點一下就換上，可依車款過濾。也能沿用選定的模型改色並另存為新造型。選好後按「設為出賽車輛」即可直接出賽，想收藏再按「存成車輛卡」，填寫車名並儲存新卡。
- **瀏覽社群**以圖鑑列出 [GitHub Discussions](https://github.com/AUDOSt0ck1ng/auto-crash/discussions) 的車輛、動物和主播，可搜尋、依類型過濾，或貼上討論串網址。大廳的「☰ → 社群與匯入」也能打開，並匯入任何一種卡片檔案。本機開發和預覽可使用已登入的 GitHub CLI 或遊戲內 GitHub 登入。

車輛卡可匯出 JSON 或分享到 GitHub，卡片會附上自製造型。詳見[匯入造型與分享車輛卡](docs/skin-cards.md)。

## 三種介面風格

![三種介面風格並排比較，鴨鴨車與三台跑車在彎道競速](docs/images/styles-combined.webp)

## 紀錄存在哪裡？

最近 10 場比賽會存在目前瀏覽器的網站資料中。重播檔記錄比賽設定、亂數種子和規則版本，遊戲會用當時的規則重新模擬整場比賽。


| 功能            | 本機開發與預覽                           | 純靜態網站            |
| ------------- | --------------------------------- | ---------------- |
| 我的最愛與備註       | 本機 SQLite，位於 `data/auto-crash.db` | 瀏覽器 localStorage |
| 車輛卡 | `data/cars/<id>/card.json` | 瀏覽器 localStorage |
| 匯入的造型收藏 | 瀏覽器 localStorage | 瀏覽器 localStorage |
| JSON 匯入、匯出與重播 | 支援                                | 支援               |
| AI 實況轉播       | 可選，預設關閉                           | 不支援              |


換瀏覽器、換網址或清除網站資料前，請先將想保留的造型存成車輛卡，再匯出比賽和車輛卡。比賽 JSON 不含實況語音。

## 本機 AI 實況轉播（選用）

用主播卡設定主播的個性、招牌梗和聲音。下圖是熱血體育台主播「阿狗」的設定。

![阿狗的主播卡，使用 Claude 生成講稿、VoiceStudio 配音](docs/images/a-go.webp)

雙擊啟動器、執行 `npm run dev` 或 `npm run preview` 都能使用本機後端。文字生成工具可能會把比賽摘要和主播設定傳給外部服務，並依使用方案計費。

配音服務和 `npm run staff` 會自動呼叫 `uv run tools/commentary_tts.py`。這支腳本用 PEP 723 在檔頭宣告 Python 版本和依賴，uv 首次執行時會準備環境，無須手動執行 `pip install` 或 `uv sync`。另行重製音效時，請參閱[音效合成說明](assets/audio/SOURCES.md)。

- `data/commentary.json` 首次使用時自動建立，管理本機指令與配音方式。
- `data/commentary-prompt.json` 首次使用時從[範本](server/commentary-prompt.default.json)自動建立，可自行修改；欄位說明見[轉播設計](docs/superpowers/specs/2026-12-21-live-commentary-design.md)。
- 主播會拿你出賽車輛卡的車名、簡介（前 50 字）、造型和動物駕駛來吐槽。沒寫簡介時改用造型的簡介。
- 可以加一位賽評一起報，主播報賽況、賽評吐槽。在「實況轉播設定」上方點「賽評」再選一張主播卡，不找就是單人轉播。
- 主播卡位於 `data/casters/<id>/card.json`，詳見[主播卡說明](docs/superpowers/specs/2026-12-22-caster-cards.md)。

請只在信任的本機環境執行轉播服務。`data/` 包含私人設定、收藏與快取，已排除於版本控制之外。

## 開發與貢獻

先看[專案架構](docs/architecture.md)找到要改的模組，再依[貢獻指南](CONTRIBUTING.md)準備工具和執行檢查。

| 指令                | 用途                                        |
| ----------------- | ----------------------------------------- |
| `npm run lint` | 用 ESLint 檢查 TypeScript 和 JavaScript |
| `npm run lint:py` | 透過 uvx 執行 Ruff 檢查 Python 工具 |
| `npm run typecheck` | 只執行 TypeScript 型別檢查 |
| `npm run test:browser` | 用 Chromium 驗證建置後的遊戲，首次執行前請先[安裝瀏覽器](CONTRIBUTING.md) |
| `npm test`        | 執行自動化測試                                   |
| `npm run build`   | 檢查 TypeScript 型別並建置到 `dist/`              |
| `npm run preview` | 建置後在本機預覽，包含本機後端                           |
| `npm run balance` | 執行[無畫面平衡模擬](skills/race-balance/SKILL.md) |
| `npm run fit` | 重新模擬車庫顯示的[車款與零件適性](rulesets/README.md) |

其他指令（導覽、連線房間與重播測試、規則版本凍結、部署等）見[貢獻指南](CONTRIBUTING.md)、[規則版本指南](rulesets/README.md)和 `package.json`。


回報比賽問題時，請附上重現步驟和可公開的比賽 JSON。提交修改前請執行測試與建置。

為了讓舊紀錄能重播，請保留已發布的規則版本。若修改物理、數值、賽道、AI 或亂數會影響比賽結果，請先依[規則版本指南](rulesets/README.md)建立新版本。

## 授權與素材

本專案的原創程式碼與文件採用 [MIT License](LICENSE)。第三方套件與素材沿用各自的授權。

- Three.js 採 MIT，透過 Fontsource 使用的 Barlow Condensed、Lilita One 和 Noto Sans TC 採 SIL OFL 1.1。
- Kenney 素材包皆採 CC0：[Racing Kit 2.0](assets/art/racing-kit/License.txt)、[City Kit Industrial 2.0](assets/art/industrial/License.txt)、[City Kit Commercial 2.1](assets/art/commercial/License.txt)、[City Kit Roads 2.2](assets/art/roads/License.txt)、[Mini Shop 2.1](assets/art/shop/License.txt) 和 [Cube Pets 3.0](public/pets/License.txt)。詳見[美術來源](assets/art/SOURCES.md)。
- 展示台以外的音效由[合成程式](tools/gen-sfx.py)產生。背景音樂與轉檔紀錄見[音訊來源](assets/audio/SOURCES.md)。

鴨子模型由作者提供照片，使用 ChatGPT 輔助建模，`public/` 的 duck-car.png 與 favicon.png 由此模型算圖。選單音樂、格納庫音樂和展示台音效由作者使用 Claude Code 製作。飄移煙霧貼圖使用 ChatGPT 為本遊戲生成。柴犬、黑冠麻鷺和白色長毛狗三隻 cube 動物為自製。上述素材的製作來源與授權分開記錄，請勿直接套用程式碼的 MIT 授權。
