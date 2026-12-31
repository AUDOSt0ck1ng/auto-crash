---
name: create-pet
description: 為《全自動肇事》製作或修改 cube 風格的動物駕駛（Kenney Cube Pets 風格的 GLB），例如「照這張照片做一隻 cube 柯基」「柴犬的耳朵改短」。
---

# 製作 cube 動物

動物由程式產生：共用零件在 [petParts.mjs](../../tools/pets/petParts.mjs)，每隻動物一份造型檔，範例是 [shiba.mjs](../../tools/pets/shiba.mjs)。在專案根目錄用 Node 24 執行指令。

## 1. 抓特徵

從照片或名稱挑出 4～6 個遠看就能認出牠的特徵，例如柴犬是白臉頰、眉點、立耳、張嘴笑、捲尾巴。先看 `src/garage/riders.ts` 有沒有相近的動物，新動物要能跟牠一眼分開。

完成條件：每個特徵都對應到一個零件或一塊毛色。

## 2. 寫造型檔並產生

照 `shiba.mjs` 寫 `tools/pets/<id>.mjs`，執行它會輸出 `example/animals/<id>/<id>.glb`。ID 用小寫英數與連字號。

風格規則：

- **同一個方塊**：身體用 `cube()`，眼睛由 `writePet` 自動加上，兩者的形狀和位置維持原樣。個性靠耳朵、口鼻、尾巴、毛色表現。
- **只用調色盤**：顏色取自 `public/pets/Textures/colormap.png`。`colors` 缺色時加一欄，值為 `[u, 上緣 v, 下緣 v]`，漸層欄會讓下半部變深。
- **零件少而誇張**：用 `hull`、`chunk`、`ball` 堆大塊形狀。檔案跟原包一樣在 70～150 KB。
- **毛色分界**用 `clip(cube(.008), …)` 貼在身體外，再用 `tint` 上色，保留柔和的法線。`paint` 會重算法線，用在獨立零件。

座標：+Z 是臉，+Y 向上，身體底部 y=0、頂部 1.25、正面 z=.625。眼睛中心約 y=.75，下緣約 .59。

容易出錯的地方：

- 淺色毛的上緣停在眼睛下方（正面 y≤.55），留一道深色毛，眼白才看得出輪廓。
- 對稱零件只做 +X 側，再用 `mirror`。它會修正翻面，直接 `scale(-1,1,1)` 會讓面朝內。
- 尾巴以接在身體的位置為原點，遊戲會繞 Y 軸左右擺動。

## 3. 打包成動物卡

```sh
node tools/pets/card.mjs <id> --name <中文名> [--author <作者>] [--description <簡介>] [--sway]
```

卡片寫到 GLB 旁邊的 `<id>.json`，並經過與遊戲匯入相同的檢查：整張卡 80 KB、5,000 個三角面、6,000 個頂點、每軸 ±3。`--sway` 讓身體左右搖擺。改版時加 `--revision 2`，已分享的版本維持不變。

新動物不加入 `src/garage/riders.ts` 的內建清單。

## 4. 看圖修正

```sh
CHROMIUM_PATH=<Chrome 路徑> node tools/pets/preview.mjs <id> fox dog
```

第一個是新動物，會自動匯入一個空白瀏覽器再坐上車，不影響你的收藏。後面放一兩隻相近的原包動物當對照。輸出在 `.cache/pets/`：`<id>.png` 是四個角度，`<id>-seat.png` 是坐上微型的樣子。打開兩張圖，對照原始照片修改後重跑。

完成條件：

- 第 1 步的每個特徵在正面或斜面都認得出來。
- 身體的圓潤程度和明暗跟對照動物一致，沒有破面、穿插或懸空的零件。
- 坐進車斗後，露出來的部分仍認得出是什麼動物。車斗會擋住嘴巴以下，所以耳朵、眼周或頭頂要有辨識特徵。

## 5. 驗證與交付

重新執行第 3 步，讓動物卡包含最後的模型，再執行 `npx eslint tools`。

把 `.cache/pets/` 的兩張圖複製到 `example/animals/<id>/`，與 GLB、動物卡放在一起。此資料夾不納入 Git。把圖給使用者看，並說明匯入方式：「格納庫 → 外觀造型 → 動物駕駛 → 新增動物 → 匯入檔案」，選擇 `<id>.json`。

修改內建動物時，GLB 會寫回 `public/pets/`。改完執行 `node tools/pets/thumbs.mjs` 更新縮圖，再跑 `npm test`。
