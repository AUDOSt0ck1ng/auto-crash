---
name: create-humanoid
description: 為全自動肇事製作人形駕駛、替換臉部表情或變更服裝，將完整臉部貼圖貼到圓柱頭並輸出遊戲動物卡。
---

# 人形駕駛

在專案根目錄用 Node 24。沿用動物卡匯入流程，保留自訂臉部和獨立頭身。角色產物放在忽略版控的 example/animals/<id>/，不加入內建清單。

## 畫臉

以 [face.svg](face.svg) 作為可編輯範本。另存原稿，將膚色、頭髮、五官與表情一起畫進正方形 SVG 或 PNG。用 512 × 512 畫布時，中心線 x=256，眼睛中心約 (170,300) 和 (342,300)，嘴巴中心約 (256,393)。左右外緣及頂端會被頭套擋住，留給頭髮和陰影。直接畫正面，讓圓柱和鏡頭產生透視。透明區會補上淡膚色。修改舊角色時優先沿用完整原稿，避免反覆壓縮。

## 建立與改版

```sh
npm run humanoid -- my-driver --name 暖暖 --face skills/create-humanoid/face.svg --color mist
```

- ID 用小寫英數和連字號。預設為 hoodie，--outfit penguin 使用企鵝裝、蝴蝶結和手機口袋。--color 可用 ink、mist、pink、white、cream、orange、dark、red、rust、bark、ivory、gold。加 --sway 啟用預設搖擺。
- --author、--description 可填作者與簡介。同 ID 更新要指定更大的 --revision，並帶齊服裝、顏色及其他選項。舊檔移存到 v<舊版號>/。要並存兩個不同表情，建議換 ID。
- 工具從 512px 起嘗試壓縮到整張卡 80 KB 以內，輸出 <id>-print.png、<id>.glb 和 <id>.json。保留原稿另存，別用輸出檔名作為輸入。
- 新服裝在 tools/pets/humanoidParts.mjs 擴充，保留原有臉部 UV。首飾要區分畫在髮上的圖案及固定在頭套的立體物件。

## 驗證

預設用 Chrome 在空白瀏覽器匯入實際 JSON。找不到 Chrome 時設定 CHROMIUM_PATH 指向可執行檔。檢視同資料夾的 <id>.png 及 <id>-seat.png，確認眼尾、下巴、瀏海沒有被裁掉，坐進車裡仍能辨認表情。--no-preview 只做打包。若只需重跑預覽，在 PowerShell 設定 $env:PET_CARD 指向該 JSON，執行 node tools/pets/preview.mjs <id>，把 .cache/pets/ 的兩張圖複製到角色目錄。

交付時提供 JSON 和預覽圖，說明從「格納庫 → 外觀造型 → 動物駕駛 → 新增動物 → 匯入檔案」選 JSON。需要支援內嵌 PNG 的遊戲版本。
