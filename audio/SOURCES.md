# 音訊素材

## sfx/

15 個音效皆由 [tools/gen-sfx.py](../tools/gen-sfx.py) 以 numpy/scipy 程序化合成，固定亂數種子 38，重跑會得到位元相同的檔案。在專案根目錄執行 `python tools/gen-sfx.py` 重新產生；試聽混音輸出到 `.cache/sfx-preview.wav`，不進版控。sound.ts 會載入本資料夾所有 .wav。

## music/

| 檔案 | 來源 | 規格 |
|---|---|---|
| menu.mp3 | Claude 作曲 | MP3 192 kbps、44.1 kHz、立體聲 |

車庫選單的循環背景音樂。
