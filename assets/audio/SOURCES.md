# 音訊素材

## sfx/

共 16 個音效。其中 15 個由 [tools/gen-sfx.py](../../tools/gen-sfx.py) 以 numpy/scipy 程序化合成，固定亂數種子 38，重跑會得到位元相同的檔案。在專案根目錄執行 `python tools/gen-sfx.py` 重新產生，需要安裝 numpy 與 scipy 的 Python，只有開發者重製音效時才需要，玩遊戲不需要；試聽混音輸出到 `.cache/sfx-preview.wav`，不進版控。

turntable.wav 是格納庫展示台的馬達循環聲（[sound.ts](../../src/audio/sound.ts) 的 `turntableSound`），由作者使用 Claude Code 製作，不由 gen-sfx.py 產生，重跑腳本也不會覆蓋。

sound.ts 會載入本資料夾所有 .wav。

## music/

| 檔案 | 來源 | 規格 |
|---|---|---|
| menu.ogg | 作者使用 Claude Code 製作 | Opus 128 kbps、48 kHz、立體聲，1 分 16.8 秒（1.4 MB） |
| hangar.ogg | 作者使用 Claude Code 製作 | Opus 平均約 112 kbps、48 kHz、立體聲，1 分 20.0 秒（1.1 MB） |

車庫選單的循環背景音樂。原本用 menu.mp3，瀏覽器播到最後會斷掉、接不回開頭（MP3 編碼前後會補空白）；使用者改提供 WAV（13.5 MB，原始檔放在本機 `origin/music/menu.wav`，不進版控），再轉成 OGG：`ffmpeg -i origin/music/menu.wav -c:a libopus -b:a 128k assets/audio/music/menu.ogg`。Chromium 以 48 kHz 解碼時，兩者都是 3,686,400 個取樣幀。為避免 HTML 音訊播放器回到開頭時短暫靜音，車庫使用 Web Audio 的 AudioBufferSourceNode 循環播放整段音訊。

hangar.ogg 是格納庫的循環背景音樂，進入格納庫時取代選單音樂，播放方式相同（[sound.ts](../../src/audio/sound.ts) 第 11–18 行）。
