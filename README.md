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

1. 在車庫挑選車款，選擇零件。想在車群裡一眼認出自己的車，可以先改塗裝。
2. 開始比賽，切換鏡頭觀察各車的表現。所有車輛都會自動駕駛。
3. 賽後重播精彩片段，或匯出整場比賽的 JSON，讓朋友匯入重播。

## 格納庫與作品分享

在車庫點扳手圖示進入「格納庫」。拖曳車身或按左右方向鍵旋轉視角，滾動滑鼠滾輪縮放。

- **車輛資訊**可比較各車款的性能與駕駛特性。
- **車輛卡**可編輯原車塗裝、命名並儲存不同配色。選好卡片後，按「設為出賽車輛」。
- **特殊外觀**可直接匯入造型 JSON，或貼上 GitHub Raw 的 JSON 直連下載收藏。選擇相容的車輛卡後，就能預覽、改色與套用。解除套用會恢復原車塗裝。

點「瀏覽社群」可前往 [GitHub Discussions](https://github.com/AUDOSt0ck1ng/auto-crash/discussions)。公開作品免登入即可瀏覽。想投稿時，在「車輛卡 → ⋯ → 匯出／分享車輛卡」或「特殊外觀 → 匯出／分享造型」點「分享到 GitHub」，先檢查即將公開的作者、簡介與配色，再選擇發文方式。

- **手動發文**可複製內文，登入 GitHub 後貼到 Show and tell 自行發布，無須授權遊戲。
- **遊戲內直接發布**需以 `npm run dev` 或 `npm run preview` 啟動。點「使用 GitHub 登入」，到 GitHub 輸入登入碼並授權。回到遊戲核對帳號，按「確認公開發布」才會送出，成功後可複製分享連結。玩家無須自行建立 GitHub App 或權杖。登入權杖只存在分頁記憶體，重新整理、登出或到期後需重新登入。

也可以直接匯出 JSON 私下交換。收藏討論區作品時，請把貼文中的 JSON 存成 `.json` 檔再匯入。討論串網址無法當作 Raw 直連。完整步驟見[分享車輛卡和造型](docs/skin-cards.md)。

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


換瀏覽器、換網址或清除網站資料前，請先匯出想保留的比賽、車輛卡和造型。比賽 JSON 不含實況語音。

## 本機 AI 實況轉播（選用）

用主播卡設定主播的個性、招牌梗和聲音。下圖是熱血體育台主播「阿狗」的設定。

![阿狗的主播卡，使用 Claude 生成講稿、VoiceStudio 配音](docs/images/a-go.webp)

雙擊啟動器、執行 `npm run dev` 或 `npm run preview` 都能使用本機後端。文字生成工具可能會把比賽摘要和主播設定傳給外部服務，並依使用方案計費。

配音服務和 `npm run staff` 會自動呼叫 `uv run tools/commentary_tts.py`。這支腳本用 PEP 723 在檔頭宣告 Python 版本和依賴，uv 首次執行時會準備環境，無須手動執行 `pip install` 或 `uv sync`。另行重製音效時，請參閱[音效合成說明](assets/audio/SOURCES.md)。

- `data/commentary.json` 首次使用時自動建立，管理本機指令與配音方式。
- `data/commentary-prompt.json` 需自行建立。可參考[模板欄位](server/commentary.mjs)和[轉播設計](docs/superpowers/specs/2026-12-21-live-commentary-design.md)。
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


回報比賽問題時，請附上重現步驟和可公開的比賽 JSON。提交修改前請執行測試與建置。

為了讓舊紀錄能重播，請保留已發布的規則版本。若修改物理、數值、賽道、AI 或亂數會影響比賽結果，請先依[規則版本指南](rulesets/README.md)建立新版本。

## 授權與素材

本專案的原創程式碼與文件採用 [MIT License](LICENSE)。第三方套件與素材沿用各自的授權。

- Three.js 採 MIT，透過 Fontsource 使用的 Barlow Condensed、Lilita One 和 Noto Sans TC 採 SIL OFL 1.1。
- Kenney Racing Kit 2.0 採 [CC0](assets/art/racing-kit/License.txt)。詳見[美術來源](assets/art/SOURCES.md)。
- 音效由[合成程式](tools/gen-sfx.py)產生。背景音樂與轉檔紀錄見[音訊來源](assets/audio/SOURCES.md)。

鴨子模型由作者提供照片，使用 ChatGPT 輔助建模。選單音樂由作者使用 Claude Code 製作。飄移煙霧貼圖使用 ChatGPT 為本遊戲生成。上述素材的製作來源與授權分開記錄，請勿直接套用程式碼的 MIT 授權。
