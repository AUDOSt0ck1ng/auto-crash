# 音訊素材

## sfx/

15 個音效皆由 [tools/gen-sfx.py](../tools/gen-sfx.py) 以 numpy/scipy 程序化合成，固定亂數種子 38，重跑會得到位元相同的檔案。在專案根目錄執行 `python tools/gen-sfx.py` 重新產生；試聽混音輸出到 `.cache/sfx-preview.wav`，不進版控。sound.ts 會載入本資料夾所有 .wav。

## music/

| 檔案 | 來源 | 規格 |
|---|---|---|
| menu.ogg | Claude 作曲 | Opus 128 kbps、48 kHz、立體聲，1 分 16.8 秒（1.4 MB） |

車庫選單的循環背景音樂。原本用 menu.mp3，瀏覽器播到最後會斷掉、接不回開頭（MP3 編碼前後會補空白）；使用者改提供 WAV（13.5 MB，原始檔放在本機 `origin/music/menu.wav`，不進版控），再轉成 OGG：`ffmpeg -i origin/music/menu.wav -c:a libopus -b:a 128k audio/music/menu.ogg`。解碼後長度與 WAV 相同、頭尾沒有空白，瀏覽器循環實測正常。
