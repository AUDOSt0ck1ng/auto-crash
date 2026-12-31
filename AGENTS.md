# 全自動肇事

所有開發與多分支整合都在功能分支進行，推送功能分支後在 GitHub 開 PR，由遠端合併至 `main`。合併完成後才切回本機 `main`，執行 `git pull --ff-only origin main` 更新。禁止直接在本機 `main` 提交、cherry-pick、合併分支或直接推送至遠端 `main`。

**提交前檢查漏傳的檔案**：對這次改動會讀取的每個檔案路徑執行 `git check-ignore -v <路徑>`，並看 `git status` 有沒有未追蹤的檔案。被忽略的檔案（`data/`、`example/` 等）若是功能必需，剛 clone 的人也要能用：由程式自動建立預設值，或把不含個人資料的範本放進 Git、缺檔時自動複製，並用測試涵蓋缺檔的情況。改了本機檔案的通用內容時，同步更新它在 Git 裡的範本。檢查結果（哪些檔案沒上傳、會不會影響別人）要告訴使用者。

製作或修改現有車款的造型時，先讀取 [create-skin Skill](skills/create-skin/SKILL.md)。

製作人形駕駛或替換人形表情時，先讀取 [create-humanoid Skill](skills/create-humanoid/SKILL.md)。

製作或修改 cube 動物駕駛時，先讀取 [create-pet Skill](skills/create-pet/SKILL.md)。

**現有車款的新造型**一律透過遊戲的「匯入檔案」加入本機，公開分享時先存成車輛卡，再上傳至 GitHub，不加入內建造型清單。完成後將造型 JSON 放在專案根目錄的 `./example/<model>/<id>/<id>.json`，預覽圖與 JSON 放在同一資料夾。此資料夾不納入 Git 版本管理，測試也不可依賴其中的檔案。

**新的動物駕駛**一律做成動物卡，由玩家在遊戲的動物圖鑑「匯入檔案」，不加入內建清單。GLB、動物卡 JSON 和預覽圖放在 `./example/animals/<id>/`，同樣不納入 Git。

當使用者要求跑模擬、比較車款或零件勝率、驗證平衡性時，先讀取 [race-balance Skill](skills/race-balance/SKILL.md)，使用 `npm run balance` 執行共用的無畫面模擬器。

改動模擬結果（物理、數值、賽道、AI、隨機數）時，不可修改已發布的規則版本，先依 [rulesets/README.md](rulesets/README.md) 開新版本。

Kenney 等原始素材包放在專案外、多個專案共用的 `../asset-library/`（內容見其中的 `PACKS.md`），不放進專案。只把用到的檔案複製到 `assets/art/<素材包>/`，並在 [SOURCES.md](assets/art/SOURCES.md) 記下名稱、版本與授權。開發用的預覽頁放在 `previews/`，程式放在 `src/dev/`，不放在根目錄。

實況轉播（預設關閉）只在 `npm run dev`／`preview` 下運作：agent 指令與配音方式（Windows 內建語音或本機 VoiceStudio，`dubs`）在 `data/commentary.json`（第一次使用自動建立），提示詞模板只在 `data/commentary-prompt.json`（程式裡不放提示詞；第一次使用從進 Git 的範本 `server/commentary-prompt.default.json` 複製），每位主播是一張主播卡 `data/casters/<id>/card.json`（名字、人設、招牌梗、經紀公司、配音、聲音、轉簡體；頭像 `avatar.*` 放同一個資料夾），都需要 uv。快取在 `data/commentary/<比賽鍵>/`，一場只有一份：重播永遠是當初報的主播，只有「重做實況」會由目前選的主播重做。設計見 [docs/superpowers/specs/2026-12-21-live-commentary-design.md](docs/superpowers/specs/2026-12-21-live-commentary-design.md) 與 [docs/superpowers/specs/2026-12-22-caster-cards.md](docs/superpowers/specs/2026-12-22-caster-cards.md)。
