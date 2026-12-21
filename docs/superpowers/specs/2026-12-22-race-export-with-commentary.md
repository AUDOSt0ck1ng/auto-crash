# 比賽紀錄連同實況語音匯出

## 目的

比賽紀錄的 JSON 可以完整重播一場比賽，但實況語音只存在本機的 `data/commentary/<比賽鍵>/`。JSON 拿到別台電腦，或快取被清掉之後，就聽不到原本的實況。重新請 agent 生成，台詞會不一樣，也要再花一次呼叫。

## 行為

- 結果畫面、「最近 10 場」和「我的最愛」的「匯出」按鈕，按下後會彈出一個小對話框，列出兩個選項：
  - **完整**：紀錄加上實況語音，匯出成一個 `.zip`。只有 `dev`／`preview` 伺服器有這場的實況快取時才能按；沒有快取或不是在 dev 下跑時，選項反灰並寫明原因。
  - **只有數據**：匯出 `.json`，內容跟以前一樣，也是預設選取的選項。
- 「載入紀錄重播」同時接受 `.json` 和 `.zip`。
  - 載入 zip 時，頁面先自己解開 `record.json` 並檢查。如果 zip 裡有實況，就把整個檔案交給伺服器，寫進快取後開始重播。
  - 這次重播一定會帶上實況，就算實況轉播開關是關的也一樣，因為使用者載入 zip 就是想聽原本的實況。
  - 伺服器沒有開（靜態 build）或匯入失敗時，顯示原因，並提供「只重播數據」按鈕。
- 音檔一律以原始 mp3 放在 zip 裡，不用 base64 塞進 JSON。

## 打包格式

```
record.json              比賽紀錄（與 .json 匯出相同）
commentary/script.json   講稿與音檔對照
commentary/lines.json    agent 的原始台詞
commentary/dub.json      配音設定
commentary/NN.mp3        每句語音
```

- `full.mp3` 不放進 zip，因為它只是把每句接起來的結果，需要時可以重新合併。
- zip 檔一律不壓縮（mp3 本來就壓過了）。讀取時也支援 deflate，所以被其他工具重新壓縮過的 zip 一樣能載入。讀寫都在 `zip.ts`，頁面和伺服器共用。

## 伺服器 API（`commentary.mjs`）

- `GET /api/commentary/<key>` 回傳 `{cached}`，告訴頁面這場有沒有實況快取。
- `POST /api/commentary/pack`，內容是 `{record}`：用 `raceKey(record.config)` 找到這場的快取並打包，回傳 `application/zip`；沒有快取時回 404。
- `POST /api/commentary/import`，內容是 zip 原始位元組，上限 64 MB：
  - 比賽鍵由 zip 裡 `record.json` 的設定重新計算，不相信外部傳進來的鍵。
  - 只收白名單內的檔名，所以 `../` 這類路徑無效。
  - `script.json` 裡每一句都要有對應的 mp3，否則拒收。
  - 先寫到 `<key>.import` 暫存資料夾，再整個換掉原本的快取，失敗時舊快取保持原樣。
  - 這場正在生成實況時拒絕匯入。
- 匯入的實況和其他實況一樣，會一直保留原本的主播和配音，只有「重做實況」會換掉（見 [主播卡](2026-12-22-caster-cards.md)）。
