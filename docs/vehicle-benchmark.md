# 六款預設車輛的建模基準

在根目錄執行 npm ci。使用 Node 24 和支援 WebGL 的 Chromium。可用環境變數 CHROMIUM_PATH 指定執行檔，否則優先使用 Windows 預設位置的 Edge，再使用 Playwright Chromium（可用 npx playwright-core install chromium 安裝）。

- `npm run bench:vehicles` 輸出各車耗時、建構清單、未使用車身次數、GLB 請求與資源統計。
- `npm run test:vehicles` 獨立跑五輪，核對六車幾何、建構探針、換色不重建、鴨子只下載一次，以及第二輪後資源數穩定。一般 npm test 不需要瀏覽器。
- `npm run test:vehicles -- --lazy` 是工廠整合後的額外驗收。啟動只允許 standard（場景也有展示車），選 duck 前下載次數須為零，每個新車位只建指定車身一次。2e5fab4 會因預載 duck 而失敗。

## 2e5fab4 實測

Windows，Node v24.22.1，無頭 Edge 159.0.4402.78，AMD Ryzen 7 5700X3D。時間為毫秒，中位數 / P95。0 表示低於量測解析度。換機、背景負載、JIT 及垃圾回收會影響時間，測試不設耗時門檻。

| 車款 | 可見 Mesh | 三角形 | 每次新建多做的車身 | 首次建立 | 換車 | 換色 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| standard | 47 | 9010 | 3 | 8.7 / 10.4 | 1.6 / 1.8 | 0.1 / 0.1 |
| duck | 60 | 19362 | 3 | 6.95 / 10.4 | 2.85 / 4.1 | 0 / 0.1 |
| agile | 53 | 10810 | 3 | 9.25 / 11.9 | 1.8 / 2 | 0.1 / 0.2 |
| jeep | 64 | 11690 | 3 | 10.3 / 13.6 | 2.6 / 4.1 | 0 / 0 |
| growth | 34 | 17954 | 4 | 12.5 / 13.7 | 4.95 / 5.7 | 0.8 / 1 |
| motorcycle | 33 | 14018 | 4 | 11.75 / 14.8 | 4.6 / 5.4 | 0.9 / 1.4 |

基準啟動共建 18 個車身（含場景展示車），四個車位各預建 standard、agile、jeep、duck。growth 和 motorcycle 另建車殼。Playwright 排除 Vite 的 script 請求後，記錄五個場景 GLB 及一個 duck.glb，選 duck 前已下載一次。

## 量測範圍與限制

- 獨立 Vite 伺服器只在記憶體中擷取 scene.ts 的 colors.map 回呼，並在 carShell、jeepBody、duckBody、buildShell 函式入口計數。若改名、參數或工廠介面變更，須同步更新探針。先顯示 standard，再等 duck 達到基準三角形數才採樣。若刻意調整鴨子幾何，需同步檢查工具與測試。
- 新車位依 modelIds 輪換起始車款，從建立第 0 車位、applyPaint 套用 defaultPaint 到 showModel 靜止狀態計時。每次移除新增場景物件並釋放陰影。另以原車位按固定順序循環六車，每次先換車再將車身改成 #123456。各暖身 5 輪、採樣 20 輪，排序後取第 10、11 筆平均與第 19 筆。
- 每次換色後遍歷原車位 root（含隱藏節點），按物件身分累計 geometry 和 material 並監聽 dispose。第一輪至第 25 輪累計看過 154 → 754，收到釋放事件的物件 13 → 613，差額維持 141，輪末掛載 134。差額包含共用資源，未追蹤貼圖、兩次取樣間短暫物件或 GPU 記憶體，不能據此排除所有洩漏。
- traverseVisible 計入陰影，排除隱藏分支、線條、精靈和外掛特效。三角形取 drawRange 內索引或頂點數除以三取整，再乘實例數。未執行繪製或比賽，無法推算 draw calls 或 FPS。同步耗時排除場景冷啟動、網路及首次 GPU 上傳。
