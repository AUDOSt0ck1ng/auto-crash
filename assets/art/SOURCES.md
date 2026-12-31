# 美術素材

## 車輛與特效

| 檔案 | 來源與製作方式 |
|---|---|
| [duck.blend](duck.blend)、[duck.glb](duck.glb) | 依作者說明，以作者提供的照片為參考，使用 ChatGPT Astra 6.3 輔助建模。 |
| [drift-smoke.png](drift-smoke.png) | 使用 ChatGPT 依文字描述生成的透明 PNG（1254 × 1254），用於後輪飄移與打滑煙霧。 |
| [duck-car.png](../../public/duck-car.png)、[favicon.png](../../public/favicon.png) | 由上列鴨鴨車模型（duck.glb）算圖而成。 |

## 三寶森林素材

[Kenney Racing Kit 2.0](https://kenney.nl/assets/racing-kit) 由使用者提供 kenney_racing-kit.zip，原包標記日期 07-11-2018，採 [CC0](racing-kit/License.txt)。保留 Models/GLTF format 中 112 個同名 GLB。模型未改寫，按實際包圍盒置中、貼地、等比縮放。三寶森林使用下表各種。A 工業港與 C 港邊夜市另外使用 raceCarRed、raceCarOrange、raceCarGreen、raceCarWhite、pitsGarage、treeLarge 與 lightPostModern（[industrialA.ts](../../src/rendering/maps/industrialA.ts)、[nightMarket.ts](../../src/rendering/maps/nightMarket.ts) 第 19 行）。其他模型供 [開發預覽](http://localhost:5173/previews/models.html) 使用。既有 duck.blend、duck.glb 為專案原有素材，不屬於此包。

| GLB 原名 | 目標尺寸 |
|---|---|
| grandStandCovered.glb | 寬 9 m |
| pitsGarage.glb、pitsGarageClosed.glb、pitsOffice.glb、pitsOfficeRoof.glb | 寬 9 m |
| radarEquipment.glb | 放大 4 倍 |
| tent.glb | 寬 6 m |
| treeLarge.glb | 高 5–10 m |
| flagCheckers.glb | 高 4 m |
| lightPostModern.glb | 高 7 m |

[car](car/) 使用 Kenney Car Kit 3.1 的輪胎、零件、紙箱、三角錐、救護車、拖吊車、貨車與轎車，附共用貼圖及 [CC0 授權](car/License.txt)，用於三寶森林的維修區、A 工業港的貨車與停車場。

[nature](nature/) 使用 Kenney Nature Kit 2.1 的樹、灌木、草叢、花、睡蓮與石頭，附 [CC0 授權](nature/License.txt)，用於四張地圖的綠地、賽道旁的花叢與海岸的礁石。葉子、樹幹與石頭的顏色在程式中調整。

## 道路模組尺寸

以實際 road 材質索引頂點量測，原生直線寬約 0.69，路面高度 0.01，模型上軸 +Y。下表以入口為原點、前進 +Z、左轉出口方向 −X 表示，距離為原始模型單位。

| 名稱 | 出口 X,Z | 半徑 | 中線長 | 等比放到 15 m 寬的半徑 |
|---|---|---|---|---|
| roadStraight | 0,1 | — | 1 | — |
| roadCornerSmall | −0.5,0.5 | 0.5 | π/4 | 10.87 m |
| roadCornerLarge | −1.5,1.5 | 1.5 | 3π/4 | 32.61 m |
| roadCornerLarger | −2.5,2.5 | 2.5 | 5π/4 | 54.35 m |

原場 132 m 直線、36 m 半徑、15 m 鋪面。按寬度放大約 21.74 倍無法同時對齊彎道。若未來使用原生 Large 模組搭建新圖，可考慮 24 倍，半徑 36 m、路寬約 16.56 m，需重新設計路緣和接縫。本圖保留程序生成道路、紅白路緣、格線、護欄與山景。維修區由 pitsGarage、pitsGarageClosed、pitsOffice 與 pitsOfficeRoof 疊成，停放遊戲標準型車身。看台沿彎道變形相接。自製品牌拱門、燈號、路牌與輪胎牆。沒有使用 Starter Kit。

## 工業區街區預覽

[industrial](industrial/) 使用 Kenney City Kit Industrial 2.0 的廠房、貨櫃、水塔、煙囪與儲槽，附原包共用貼圖及 [CC0 授權](industrial/License.txt)。

[commercial](commercial/) 使用 Kenney City Kit Commercial 2.1 的店面、大樓、雨棚與陽傘，附原包共用貼圖、兩組替代配色及 [CC0 授權](commercial/License.txt)，用於 C 區港邊夜市。

[shop](shop/) 使用 Kenney Mini Shop 2.1 的攤位商品與人物，附共用貼圖及 [CC0 授權](shop/License.txt)。攤位、燈籠、牌樓、機車、漁船與燈塔由程式產生。

[roads](roads/) 使用 Kenney City Kit Roads 2.2 的直路、彎道、丁字路口、行人穿越道與道路終點，附共用貼圖及 [CC0 授權](roads/License.txt)。

[train](train/) 使用 Kenney Train Kit 1.1 的柴油機車、貨櫃與油罐車廂及鐵軌，附共用貼圖及 [CC0 授權](train/License.txt)，用於 A 工業港的調度軌道。

[watercraft](watercraft/) 使用 Kenney Watercraft Kit 2.1 的貨船、渡輪、拖船、漁船與浮標，附共用貼圖及 [CC0 授權](watercraft/License.txt)，用於 A 工業港、B 海岸公路與 C 港邊夜市的水面。

[suburban](suburban/) 使用 Kenney City Kit Suburban 2.0 的八種住宅與四組配色，附 [CC0 授權](suburban/License.txt)，用於 B 海岸公路的漁村與民宿街。

## 動物駕駛

[public/pets](../../public/pets/) 的動物取自 Kenney Cube Pets 3.0，採 [CC0](../../public/pets/License.txt)，模型已移除未使用的動畫。

柴犬（shiba）、黑冠麻鷺（malayan-night-heron）與白色長毛狗（shaggy-dog）是仿照同一風格自製的，分別由 [shiba.mjs](../../tools/pets/shiba.mjs)、[malayan-night-heron.mjs](../../tools/pets/malayan-night-heron.mjs) 與 [shaggy-dog.mjs](../../tools/pets/shaggy-dog.mjs) 產生，共用部件在 [petParts.mjs](../../tools/pets/petParts.mjs)，沿用原包的調色盤。[Textures/colormap.png](../../public/pets/Textures/colormap.png) 已修改：黑冠麻鷺的毛色加在原本空白的第一列。說明見 [車輛卡文件](../../docs/skin-cards.md)。
