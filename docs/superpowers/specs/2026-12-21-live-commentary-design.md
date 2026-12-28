# 實況轉播（AI 主播）設計

## 目的

比賽是確定性的：同一份 `RaceConfig` 永遠跑出同一場。開賽前先在背景把整場算完，把事件交給本機已安裝的 coding agent（Claude Code 或 Codex）寫轉播講稿，再用 TTS 轉成語音，播放比賽時照時間點念出來，讓每場比賽像有主播在轉播。結束後可合併成一條音軌，方便分享或傳輸。

## 目標

- 面板開關，**預設關閉**。
- 用使用者自己電腦上的 agent 產生講稿；每個人可在設定檔指定自己的指令與路徑。
- 「辦比賽的人付 token，其他人不用」：講稿與音檔以比賽設定的雜湊為鍵快取，重播、收藏、之後的多人參與都直接播快取，不再呼叫 LLM。
- 開賽前生成期間顯示跑馬燈。台詞是後台單元劇而不是進度報告（`src/commentary/stories/`，一齣一個文字檔，放進去就會加入）：隨機抽一齣，照順序一句一句放，演完才換下一齣，跟寫稿、配音的階段無關。兩齣之間插播約 10 秒的假廣告（`ads.ts` 寫腳本、`adBreak.ts` 播放）：用展示台即時演出，占滿畫面，跑馬燈縮小移到最上方並照樣顯示進度；主播好了就等正在播的那一齣（或廣告）演完再開賽，按「直接開賽」可以不等，本來就有快取的比賽直接開始，單元劇、廣告和閒聊都不出現；失敗則立刻收掉，系統設定減少動態效果時不播，配音時附上 `12/39` 進度。
- 每句一個音檔，照時間點播放；比賽結束後可合併成一條 mp3 下載。

## 非目標

- 多人／房間功能（只預留快取鍵，讓之後的參與者能取用房主產出的檔案）。
- 等待動畫（之後再討論，本次只做跑馬燈）。
- 在網頁上填寫執行檔路徑（安全理由，見「限制」）。
- 邊比賽邊生成的串流講稿。
- 付費雲端 TTS（選項 C），之後可透過設定檔的引擎欄位擴充。

## 反目標（做出來也算失敗）

- 主播在講已經過了好幾秒的事件（播放落後太多）。
- 開關關閉時仍有任何多餘的等待、網路請求或 token 消耗。
- 生成失敗卡住開賽：任何失敗都要能退回「無轉播」照常比賽。
- 改到模擬結果：本功能只讀取事件，不改物理、數值、AI 或亂數，因此**不需開新規則版本**。

## 限制

- 網頁無法直接執行命令列，伺服器端點只存在於 Vite dev／preview 伺服器（同收藏功能的 `favoritesPlugin` 做法）。靜態打包時開關顯示為停用並說明原因。
- 這台機器沒有 ffmpeg；Python 相依由 **uv** 管理（使用者已同意引入 uv）。
- 端點沿用收藏功能的同源檢查（拒絕他站的 `Origin`）。

## 討論過的做法

| 做法 | 取捨 | 結果 |
|---|---|---|
| A. 一句一個音檔，依 tick 播放 | 對時準、重播不跑掉；檔案多 | **採用** |
| B. 整場一條音軌（靜音墊時間） | 單一檔案好傳；句長蓋到下一事件、難調整 | 不單獨採用 |
| A＋結束後合併 | 兼得 A 的對時與 B 的單檔分享 | **使用者選定** |
| 邊比賽邊生成 | 不必等待；複雜，且使用者已接受用跑馬燈／動畫擋等待 | 不採用 |

TTS 引擎：原本選定 edge-tts（微軟神經語音，免費、需上網），實測時微軟服務反覆中斷連線，使用者決定**改用 Windows 內建語音**（WinRT `SpeechSynthesizer`，Hanhan／Yating／Zhiwei，本機合成、不連網）。edge-tts 的重試改動收在 `git stash`（"edge-tts: per-line retry and lower concurrency"），原版在 commit `be3a727`。

## 設計

### 流程

1. **開關**：放在選單（`#menuList`，介面風格上方），「實況轉播」開／關＋agent 選擇（claude／codex）。存在 `localStorage`（`auto-crash.commentary`）。開啟時向 `GET /api/commentary/status` 查詢：設定檔是否存在、agent 指令是否找得到、uv 是否可用，並在面板上顯示狀態與設定檔路徑（唯讀）。
2. **開賽**（`start()`，開關開啟時）：
   - 在倒數前蓋上跑馬燈「正在找主播…」，並提供「跳過」按鈕（直接不帶轉播開賽）。
   - 用該紀錄自己的規則版本（`simulator(config.version)`）建一個無畫面 `Race`，訂閱 `race.events` 全部事件，`step()` 到結束，整理成**摘要**：參賽車（名稱、車款、技能、輪胎）、圈數、賽道長度、事件列表（秒數、類型、相關車）、每圈結束時的名次、最終成績。
   - `POST /api/commentary`，送出 `{key, digest, agent}`。`key` 為 `RaceConfig` 的 SHA-256 前 16 碼。
3. **伺服器**（新檔 `commentary.mjs`，Vite 外掛，結構仿 `favoritesDb.mjs`）：
   - 快取命中（`data/commentary/<key>/script.json` 存在）就直接回傳。
   - 否則用設定檔中該 agent 的指令啟動子程序，**提示詞從 stdin 傳入**（避免 Windows 指令長度上限），工作目錄設在暫存資料夾，關閉工具使用。要求輸出 JSON 陣列 `[{t:秒, text}]`：繁體中文、每句約 30 字內、句子間隔至少約 3 秒、涵蓋起跑、超車、碰撞、技能、最後一圈、衝線與總結。解析失敗重試一次。
   - 把每句交給 `uv run tools/commentary_tts.py`（PEP 723 內嵌相依：`edge-tts`、`imageio-ffmpeg`），產生 `NN.mp3` 並回報每句長度。
   - 寫入 `script.json`：`[{t, text, file, duration}]`，回傳給前端。
   - 整體逾時（預設 180 秒）或任何錯誤時回傳錯誤；前端顯示「主播請假了」並照常開賽。
4. **播放**：音檔用 `sound.ts` 既有的 `AudioContext` 解碼。純函式 `schedule(lines)` 算出實際開播時間：`start_i = max(t_i, end_{i-1})`，若 `start_i - t_i > 4 秒`就丟掉該句。比賽中 `race.tick` 到達 `start_i` 就播放，同時在畫面下方顯示字幕。音量跟隨既有的音效開關。時間軸以「GO」為 0。
5. **合併**：結算畫面出現「下載轉播音軌」。按下後 `POST /api/commentary/<key>/merge`，伺服器用同一個 `schedule()` 結果呼叫 `commentary_tts.py merge`，透過 imageio-ffmpeg 的 ffmpeg 把各句依開播時間疊到靜音底上，輸出 `full.mp3` 並快取；前端下載。
6. **重播／收藏**：同一個 config 的 key 相同，直接取快取，不需等待、不花 token。

### 設定檔 `data/commentary.json`

第一次使用時以預設值建立（`data/` 已在 .gitignore）：

```json
{
  "agent": "claude",
  "agents": {
    "claude": {"command": "claude", "args": ["-p", "--output-format", "text"]},
    "codex":  {"command": "codex",  "args": ["exec", "-"]}
  },
  "uv": "uv",
  "voice": "Microsoft Zhiwei",
  "rate": "+40%",
  "timeoutSec": 180
}
```

想用別的路徑，就把 `command` 改成完整路徑。

### 配音：Windows 語音或 VoiceStudio

使用者決定加一個語音來源：本機的 VoiceStudio（`POST /generate`，一句呼叫一次；不串流時回應本體就是 WAV，本機呼叫不需驗證）。設定檔的 `dubs` 跟 `agents` 一樣是一張表，「實況轉播設定」的「配音」選單從裡面挑，選擇存在瀏覽器（跟主播一樣）。每個項目原樣交給 `commentary_tts.py speak` 當 `options`：

```json
"dubs": {
  "windows": {"provider": "windows"},
  "voicestudio": {"provider": "voicestudio", "url": "http://127.0.0.1:3900", "profile_id": "3e2f195e", "language": "zh"}
}
```

`windows` 用上面的 `voice`、`rate`。VoiceStudio 另可設 `engine`（它自己的 TTS 引擎 id）、`speed`（沒設就由 `rate` 換算，`+40%` 變 1.4）、`params`（其他 `/generate` 表單欄位，如 `seed`、`instruct`）、`apiKey`、`simplify`（`true` 時，送給 VoiceStudio 唸的文字先用 OpenCC `tw2s` 轉成簡體；使用者發現繁體字常被唸錯。字幕仍是原文）。

語速：VoiceStudio 的 `speed` 是先把預估長度除以倍率、再叫模型在這段時間內念完，不是真的加快語速。用 `rate +40%` 換算的 1.4 時，每秒擠到約 8 字，會趕、會吞字；使用者的設定固定 `speed: 1`（每秒約 5.7 字，整場 33 句都排得進去）。連不上 VoiceStudio 時選單標「未連線」但仍可選。實測一句約 3 秒，整場 30 多句可能超過 180 秒，`timeoutSec` 要調高。

Windows 的聲音也不寫死（使用者發現原本固定是男聲 Zhiwei）：`commentary_tts.py voices` 列出本機安裝的語音（id 取登錄路徑最後一段，如 `MSTTS_V110_zhTW_YatingM`，加上名稱、語系、性別），設定檔的 `voice` 仍是預設，可寫 id 或名稱片段。設定畫面「語系」→「聲音」兩層選單，聲音標（男）（女）；換語系就選該語系第一個聲音，存的只有聲音。VoiceStudio 的聲音也有語系時用同一組選單。

VoiceStudio 的聲音不用寫死在設定檔：狀態檢查向 VoiceStudio 要 `GET /profiles`（它存的聲音），選了 VoiceStudio 配音就多一個「聲音」選單列出來，選擇存在瀏覽器。沒選時用設定檔的 `profile_id`。頁面選了聲音就取代 `profile_id`，並拿掉設定的 `language`，改用該聲音自己的語言。聲音 id 只接受英數、`_`、`-`。

查詢與記住（使用者決定）：Windows 語音清單（經 uv 約 1 秒）、VoiceStudio 的聲音與生成模型（約 2 秒）、agent 與 uv 是否安裝（`where`，每個約 0.1 秒），開發伺服器一啟動就在背景查，查到的結果記住，狀態檢查直接回記住的（約 0.01 秒），設定畫面打開不用等。設定畫面標題右邊的重新整理圖示（旁邊有「?」說明）送 `GET /api/commentary/status?refresh=1` 才全部重查（在 VoiceStudio 新增聲音、換模型、裝了新的 Windows 語音之後）。連不上的 VoiceStudio 也記住，視為不支援或不使用，不會自動重試，要用時按重新查詢。改了設定檔裡某個配音的設定，該配音會自動重查。

轉簡體在面板上可開關（使用者決定：不是每個模型都偏好簡體，只是目前用的剛好是）。選了 VoiceStudio 配音，設定畫面才顯示 VoiceStudio 區塊：「生成模型」（設定檔的 `engine`，沒設就是 VoiceStudio `GET /engines/tts` 的 `active`；顯示名稱取括號前，例如 CosyVoice 3；這個端點約 2 秒才回，逾時 5 秒）、「聲音」、「台詞轉簡體」開關。開關預設跟設定檔的 `simplify`，按下後的選擇存在瀏覽器，送出時取代 `simplify`；換配音會回到設定檔的值。

每場用哪個配音、哪個聲音、有沒有轉簡體記在 `data/commentary/<比賽鍵>/dub.json`（`{dub, voice, simplify}`；沒有這個檔的舊快取視為 `windows`，沒有 `simplify` 的舊紀錄不因開關重新配音）。重播時選了不同的配音、聲音或轉簡體，就刪掉 `script.json`、`full.mp3`，用保留的 `lines.json` 重新配音，不會再問 agent。

### 提示詞檔 `data/commentary-prompt.json`

使用者決定：**程式裡不放任何提示詞或主播人設**，全部由這個外部檔案提供（在 `data/` 內，不進 git）。檔案不存在時，從進 git 的範本 `server/commentary-prompt.default.json` 複製一份；已有的檔案不會被覆蓋，範本更新後要自己同步。範本也沒有時選單顯示「缺少提示詞檔」，也不會呼叫 agent。

```json
{"host": {"name": "主播名字", "persona": "主播人設", "gags": ["梗——使用時機"]}, "template": ["第一行，可用 {{name}}、{{persona}}", "…", "{{gags}}", "{{digest}}"]}
```

`template` 可以是字串或逐行陣列；主播放在 `host`，名字、人設、梗綁在一起，換主播就整組換。佔位符：`{{name}}`、`{{persona}}`、`{{duration}}`（GO 到最後一台完賽的秒數）、`{{opening}}`（開場白最多可提早到 GO 前幾秒，目前 30）、`{{maxChars}}`（每秒 3 字的總字數預算）、`{{gags}}`（`host.gags`：主播的梗，陣列會逐行加「- 」列出）、`{{digest}}`（比賽數據 JSON，含 `grid`：起跑格由畫面左到右的車名，1 號格是 id 0）。範本必須要求 agent 只輸出 `[{"t":秒數,"text":"台詞"}]`，否則講稿解析不出來。改了提示詞只影響新比賽；同一場重播用快取。前端只能從 `agents` 已有的鍵中挑選，不能送任意指令。

### 補空檔

5 秒以上沒人講話會像斷線（`commentary.ts` 的 `silence`）。提示詞要求不要冷場，但實際念多久要配完音才知道，所以配音後再檢查一次：

- `silences()` 用 `schedule()` 的實際播放時間找空檔，從第一句（沒有開場白則從 GO）算到最後一台車完賽。
- 有空檔就再問同一個 agent 一次，提示詞是提示詞檔的 `fill`，多三個佔位符：`{{gaps}}`（`[{from,to,maxChars}]`）、`{{script}}`（已有的講稿）、`{{silence}}`（`template` 也能用）。舊提示詞檔沒有 `fill` 時用範本的；寫成空字串就是關閉。
- 只配新的句子。`fillIn()` 只留塞得進空檔的，原本的台詞不會被擠掉或延後。補好的句子一起寫回 `lines.json`、`script.json`。
- 只補一次，補完還有空檔就算了。agent 或配音失敗時照用原稿，只在伺服器印警告。
- 「只重新配音」不補，因為它保證不問 agent；已有快取的比賽要選重寫講稿才會補。

### 摘要的事件來源

摘要跟事故報告用同一個偵測器（`src/game/incidents.ts` 的 `IncidentDetector`）。`OnCollision` 的兩台車沒有先後意義，直接照抄會把追撞講反，所以誰追撞誰一律以偵測器為準（重播時間軸也是）。發動技能、進站、最後一圈、突發事件仍取自比賽事件。

- `why`／`otherWhy`：`car`／`other` 當下的原因（輪胎磨光、前車急煞等）。整場不變的配點原因不放進來，改列在 `cars` 的 `part`、`cornerPenalty`、`points`。
- 同一對車 3 秒內重複的同類事件合併成一筆，`count` 是次數、`until` 是最後一次的秒數。超車並拿下第一合併成「超車搶下領先」，打滑接著轉圈只留轉圈。
- 前 5 秒的超車不列，改成一筆「起跑後排名」。甩尾和渦輪太常見，只在 `results` 記次數。
- 只給事實和原因，不給事故報告的現成句子，免得每位主播講一樣的話。

### 惡搞模式

惡搞模式也有實況（多人比賽仍沒有）。摘要多了 `mode:'chaos'`、兩隊名單 `teams`（我方、敵方）、最終比分 `score`、贏的隊伍 `winner`、終點倒數 `countdown`，每圈排名附預估比分，結果附得分 `points` 與沒趕上的 `late`。

- 8 台車的事件太多，所以不列超車，只留每圈排名與領先易主；撞飛和造成它的那次碰撞合成一筆，由撞人的車說起；最後一圈只記第一台。
- 同隊的兩台車標 `mate`，主播才知道誰是豬隊友。
- 規則說明放在提示詞檔的 `chaos`，只有惡搞模式會接在 `{{digest}}` 的數據前面，寫稿與補空檔都有。舊的提示詞檔沒有 `chaos` 時，用範本的。
- 主播偏不偏心由主播卡的人設決定，提示詞不規定。
- 比賽較長，台詞可能超過 100 句，所以音檔編號可以有三位數。

### 開場白

講稿可以有負的 `t`（GO 之前，最早 `-{{opening}}` 秒），這段是開場白：車子停在起跑格上，燈號全紅、不顯示數字也不嗶聲；開場白念完到剩 3 秒時才照常 3、2、1 倒數。起跑等待時間 = `max(3, -第一句的開播時間)`（`commentary.ts` 的 `lead()`）。沒有開場白或沒開轉播時跟原本一樣只等 3 秒。合併音軌從第一句開始算，所以開場白也在音軌裡。


| 檔案 | 內容 |
|---|---|
| `commentary.ts` | 前端：摘要整理、`schedule()`、播放佇列、字幕、跑馬燈 |
| `commentary.mjs` | 伺服器外掛：設定讀取、狀態、生成、快取、合併端點 |
| `tools/commentary_tts.py` | uv 腳本：`speak`（逐句 TTS＋長度，Windows 語音或 VoiceStudio）、`merge`（合併） |
| `commentary.test.mjs` | `schedule()`、摘要、端點驗證與快取的測試（agent／TTS 以假指令替代） |
| `main.ts`、`style.css`、`vite.config.mjs` | 開關、開賽流程、結算按鈕、外掛註冊 |

## 我做的決定（可推翻）

- 預設聲音 Windows `Microsoft Zhiwei`（男聲）、語速 +40%（內建語音偏慢）。
- 快取鍵用 config 雜湊，所以同一場不論誰重播都共用同一份講稿。
- 落後超過 4 秒的句子直接丟掉。
- 加字幕（無聲環境也看得到）。
- 開關放在漢堡選單。

## 交給實作者決定

- 提示詞的確切措辭，以及摘要要保留哪些事件（例如 `OnMiss` 是否太雜）。
- 跑馬燈的樣式（需符合現有三套主題）。
- edge-tts 各句可並行生成的數量。
