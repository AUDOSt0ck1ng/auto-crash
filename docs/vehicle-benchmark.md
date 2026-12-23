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

## 第二波整合結果

同一台 Windows 主機，Node 24.22.1、Chromium 153。場景啟動只建一個場景用 standard，四個車位與比較車不再預建車身。選取 duck 前未下載 duck.glb，整輪測量只下載一次。六車可見 Mesh 與三角形數和上表一致。

| 車款 | 額外車身 | 新車位中位數 / P95（ms） | 切換中位數 / P95（ms） |
| --- | ---: | ---: | ---: |
| standard | 0 | 3.95 / 4.7 | 1.6 / 1.9 |
| duck | 0 | 1.7 / 1.9 | 2.85 / 3.2 |
| agile | 0 | 5.7 / 7.3 | 1.8 / 2 |
| jeep | 0 | 3.4 / 4.8 | 2.65 / 3.6 |
| growth | 0 | 12.2 / 15.1 | 11.7 / 13 |
| motorcycle | 0 | 10.5 / 12.3 | 10.25 / 11.3 |

新版每次移除測試車會釋放車身、底盤私有資源與陰影。舊工具只釋放陰影，可能讓 JSON 車殼在後續測量命中快取。瀏覽器版本亦不同，避免直接以兩表推算加速比。第 1 與 25 輪末掛載資源皆為 63，已見且未收到釋放事件的物件皆為 134，包含已卸下但快取供重用的車身。

## 量測範圍與限制

- 獨立 Vite 伺服器只在記憶體中擷取 scene.ts 的 colors.map 回呼，並在 carShell、jeepBody、duckBody、buildShell 函式入口計數。若改名、參數或工廠介面變更，須同步更新探針。先顯示 standard，再選取 duck 並等待 prepareThumbnail 載入完成才採樣。若刻意調整鴨子幾何，需同步檢查工具與測試。
- 新車位依 modelIds 輪換起始車款，從建立第 0 車位、applyPaint 套用 defaultPaint 到 showModel 靜止狀態計時。每次移除新增場景物件並釋放陰影。另以原車位按固定順序循環六車，每次先換車再將車身改成 #123456。各暖身 5 輪、採樣 20 輪，排序後取第 10、11 筆平均與第 19 筆。
- 每次換色後遍歷原車位 root（含隱藏節點），按物件身分累計 geometry 和 material 並監聽 dispose。舊版第一輪至第 25 輪累計看過 154 → 754，收到釋放事件的物件 13 → 613，差額維持 141，輪末掛載 134。差額包含共用資源，未追蹤貼圖、兩次取樣間短暫物件或 GPU 記憶體，不能據此排除所有洩漏。
- traverseVisible 計入陰影，排除隱藏分支、線條、精靈和外掛特效。三角形取 drawRange 內索引或頂點數除以三取整，再乘實例數。未執行繪製或比賽，無法推算 draw calls 或 FPS。同步耗時排除場景冷啟動、網路及首次 GPU 上傳。

## 車輛 WebGL 基準

在 d936130 加上本次測量工具後，使用 Windows、Node v24.22.1、無頭 Edge 159.0.4402.78、Ryzen 7 5700X3D 實測。Playwright 啟用 --enable-unsafe-swiftshader 允許軟體備援，沒有強制指定 GPU。可用 CHROMIUM_PATH 指定 Chromium 執行檔。

| 車款 | 單車 calls | 同款四車 calls | 單車提交三角形 | 四車提交三角形 |
|---|---:|---:|---:|---:|
| standard | 26 | 104 | 8386 | 33544 |
| duck | 39 | 156 | 18738 | 74952 |
| agile | 32 | 128 | 10186 | 40744 |
| jeep | 43 | 172 | 11066 | 44264 |
| growth | 33 | 132 | 17370 | 69480 |
| motorcycle | 12 | 48 | 13394 | 53576 |

### 第三波整合後

以相同 Edge 環境量測，六款車各拍單車與四車，12 張固定角度 PNG 解碼後逐像素比對 RGBA，差異均為 0。各車三角形數維持不變。成長型與機車使用自訂車殼的輪組，未使用本次合批的底盤零件。

| 車款 | 單車 calls | 四車 calls | 降幅 |
| --- | ---: | ---: | ---: |
| standard | 14 | 56 | 46.2% |
| duck | 27 | 108 | 30.8% |
| agile | 20 | 80 | 37.5% |
| jeep | 27 | 108 | 37.2% |
| growth | 33 | 132 | 0% |
| motorcycle | 12 | 48 | 0% |

### 重現與比較

在套用測量工具的基準版與整合後的工作樹各跑一次下列 PowerShell 命令。第二次把 before 改成 after。省略環境變數即可跳過截圖。

~~~powershell
npm ci
$env:VEHICLE_SCREENSHOTS = "$env:TEMP/vehicle-before"
npm run bench:vehicles
npm run test:vehicles -- --lazy
~~~

比較第二張表中相同 model、count 的 calls，降幅為 (舊值 − 新值) / 舊值。並排檢查兩個目錄中同名 PNG 的輪胎、車身、配色及接地陰影。每次會覆寫該目錄的 12 張圖。跨瀏覽器或 GPU 的反鋸齒可能有差異。測試嚴格比對 drawBaseline，即使降低也會報錯。整合者確認外觀與實測後再更新 tests/vehicle-rendering.mjs 的 drawBaseline 與受影響的幾何 baseline，保留建模、按需載入與資源檢查。

### 測量範圍

原有建模與資源測試完成後，等待 prepareThumbnail 載入預設造型，拒絕 pending 模型。只將車輛根節點放進有固定光源的獨立場景。地圖資源可能在初始化時下載，場景沒有地圖、車庫、介面或地板。關閉失誤提示、煙霧與軌跡，保留貼圖陰影。固定正交相機從 (8,10,12) 看向 (0,0.7,0)，640 × 640、DPR 1，單車倍率 0.8、四車 0.38。

每組預熱兩幀，每幀重設 renderer.info，直接讀取一次 render 後的 renderer.info.render.calls 和 triangles，要求連續四幀一致。額外隱藏陰影重畫，確認每車少一次呼叫。第一張表統計節點幾何，包含部分特效，與實際提交量口徑不同。這裡只涵蓋靜止預設車款，無法推算比賽幀率、GPU 時間或動態特效成本。若車輛工廠或陰影階層改動，需同步檢查 Vite 插樁與陰影辨識。
