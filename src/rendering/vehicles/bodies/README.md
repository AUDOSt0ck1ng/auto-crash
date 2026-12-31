# 內建車身資料

在 ../bodyFactory.ts 的 stockBodies 登錄每款車的渲染方式與來源。road 以車身 ID 選擇 carShell 的截面定義，agile 另裝尾翼。assembly 由 jeepBody 合併零件。shell 使用 garage/looks.ts 的 growthShell 和 motorcycleShell 資料，沿用場景傳入的同一份陣列。inflatable 按需載入 duck.glb 並保留漏氣動畫。

這些是隨程式發布的內部建模參數。玩家造型仍走既有匯入流程。座標依序為 X、Y、Z，朝上為 +Y，車頭朝 +Z。顏色用 #rrggbb，色槽名稱對應 modelLooks。defaults 是重塗前的材質初值。

## standard.json

- profile 從車尾走到車頭，每列依序為 Z、半寬、肩高、頂高、頂部半寬。相鄰列之間以 Catmull-Rom 曲線細分 steps 段。
- section 從中央向外定義半截面。每點為 [水平基準, 倍率, 垂直基準, 偏移]。水平基準 fixed、width、roof 分別取 1、半寬、頂部半寬。垂直基準 fixed、top、edge、bottom 分別取 0、頂高、肩線、底線。side 時最後一欄為底線至肩線的插值比例。
- fractions 對應每個截面的點，控制前後端收束時的寬度比例。arch 控制輪拱，nose 和 rear 控制車頭收束與後輪拱銜接。演算法依賴目前 12 點的順序和列號，變更拓樸須同步調整 carShell.ts。
- finishes 按順序取第一個符合的 [起始列, 結束列, 起始欄, 結束欄, 色槽或色碼]。列含起點、不含終點，可用小數。欄為半截面兩點間的面，含兩端。預設 body。trim 為固定飾條，headlamp 在車身底色上用 shader 畫燈，其他固定色使用燈片 UV。

## agile.json

共用標準車的截面。canopy、nose、lip 控制車頂降低、車頭延伸與下唇外擴。優先套用自己的 finishes，再套用排除 omit 色槽的標準車規則。supports 左右鏡射，wing 只生成一次。slot 對應場景重塗用的網格名稱，缺少 color 時使用車色。

## underside.json

標準車與靈活車的車底：底板、車軸、傳動軸與排氣管。carShell 的車身下方是開口，翻車和格納庫翻轉展示時會看到內部，所以另外補上。parts 兩款共用，agile 只加在靈活車（車頭較長）。at 為中心座標，box 的 size 為寬、高、深，tube 為沿 axis 的圓柱，size 為半徑、長度。整份合併成一個網格，同款車共用。

## jeep.json 與尾翼零件

at 為中心座標，tilt 為繞 X 軸的弧度。box 和尾翼的 size 依序為寬、高、深、圓角半徑。disc 為沿 Z 軸的圓柱，size 為半徑、深度。吉普依 parts 順序建模，按 finish 分組合併並跨車共享幾何。備胎仍由底盤掛載。

## 驗證

執行 node --test tests/stockBodies.test.mjs 比對既有的幾何緩衝、變換與材質摘要。升級 Three.js 或刻意修改外觀時，先檢視模型差異再更新摘要。使用 npm run test:vehicles -- --lazy 檢查整車數量與資源生命週期。
