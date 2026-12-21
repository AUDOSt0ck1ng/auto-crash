# 全自動肇事

當使用者要求跑模擬、比較車款或零件勝率、驗證平衡性時，先讀取 [race-balance Skill](skills/race-balance/SKILL.md)，使用 `npm run balance` 執行共用的無畫面模擬器。

改動模擬結果（物理、數值、賽道、AI、隨機數）時，不可修改已發布的規則版本，先依 [rulesets/README.md](rulesets/README.md) 開新版本。

實況轉播（預設關閉）只在 `npm run dev`／`preview` 下運作：agent 指令與語音在 `data/commentary.json`（第一次使用自動建立），主播人設與整份提示詞只在 `data/commentary-prompt.json`（程式裡不放提示詞），配音可在設定選 Windows 內建語音或本機 VoiceStudio（`dubs`），都需要 uv；快取在 `data/commentary/<比賽鍵>/`。設計見 [docs/superpowers/specs/2026-12-21-live-commentary-design.md](docs/superpowers/specs/2026-12-21-live-commentary-design.md)。
