# 參與 AUTO CRASH · 全自動肇事

回報問題時，請提供作業系統、瀏覽器、操作步驟、預期結果與實際結果。比賽問題可附上去除私人資訊的 JSON 重播檔。請勿上傳整個 `data/` 目錄。

## 開始開發

使用 Node.js 24 和 npm。在專案根目錄執行 `npm ci` 安裝鎖定版本，再用 `npm run dev` 啟動遊戲。可在[架構索引](docs/architecture.md)查找各功能的入口。

改動物理、數值、AI、賽道或亂數前，先依[規則版本指南](rulesets/README.md)建立新版本。請保留歷代規則與重播基準。平衡測試使用 [race-balance](skills/race-balance/SKILL.md) 說明的 `npm run balance`。

## 送出變更前

Python 檢查需要 [uv](https://docs.astral.sh/uv/)，會由 uvx 取得指定版本的 Ruff。瀏覽器測試使用 Playwright 的 Chromium，首次執行或升級 Playwright 後請安裝對應版本。

```sh
npx playwright-core install --only-shell chromium
```

Linux 若缺少系統套件，可在上述指令加上 `--with-deps`。本機已有相容的 Chromium 時，也可將環境變數 `CHROMIUM_PATH` 設為瀏覽器執行檔的完整路徑。

```sh
npm run lint
npm run lint:py
npm test
npm run build
npm run test:browser
```

- 建置包含型別檢查。瀏覽器測試讀取 `dist/`，修改程式後要先重新建置。測試會經過出賽準備、塗裝、歷史紀錄、開賽和返回。
- 移動或改名車庫、格納庫的按鈕後執行 `npm run test:tour`，確認操作導覽仍框到正確的位置。步驟在 `src/garage/tours.ts`。改了步驟、文字或畫面，再執行 `npm run guide` 重拍截圖並更新 `docs/guide.md`。
- 修改車輛圖鑑時另外執行 `npm run test:cars`，後面可加 `-- chromium 截圖資料夾` 留下三種主題與手機的截圖。
- 修改社群圖鑑、匯入流程或造型縮圖時另外執行 `npm run test:community`，參數相同。
- 修改連線房間時另外執行 `npm run test:room`（伺服器）與 `npm run test:rooms`（多個瀏覽器走完整流程，六種組合依序執行，約 5 分鐘）。後者可以只跑一種，例如 `node tests/rooms-browser.mjs 截圖資料夾 toybox-tall`。設定 `ROOMS_URL` 可以改在已部署的網站上執行。
- 測試使用隔離的本機資料或模擬工具，不需要提供 AI 帳號、金鑰或主播卡。
- [CI](.github/workflows/ci.yml) 在對 `main` 的 Pull Request 和手動觸發時執行，推送分支不會觸發。Ubuntu 與 Windows 都跑測試和建置，Ubuntu 另外執行 ESLint、Ruff、`test:room` 和 Chromium 測試。

## Pull Request

請說明改動目的、驗證步驟與結果。介面改動可附上桌機或手機截圖。新增素材時，請在對應的 [美術](assets/art/SOURCES.md) 或 [音訊](assets/audio/SOURCES.md) 文件記錄來源與授權，並確認可以再散布。
