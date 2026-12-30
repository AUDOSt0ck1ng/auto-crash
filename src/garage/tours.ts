import type {Step} from '../ui/tour'

// docs/guide.md repeats these words with pictures: run npm run guide after changing them.
export const raceHintText='車子會自己開，你負責看戲。按這裡切換鏡頭，按 ◀ ▶（或 Q／E）換一台車跟拍，按住 Tab 或「狀態面板」看全場'
export const phoneRaceHintText='車子會自己開，你負責看戲。單指拖曳轉鏡頭，兩指開合拉遠拉近，按「車況」看全場'
const fitStep:Step={target:'.fit>*',title:'看誰適合這張圖',text:'點開看每款車適不適合這條賽道，格子越多越合。只是參考，撞車不看適性。'}
export const garageTour:readonly Step[]=[
  {target:'.raceInfo',title:'先看跑哪裡',text:'按「更改」選模式、賽道、車數和圈數。電腦開什麼車，點名單上的名字就能指定。「競速」比誰先到終點，「惡搞」是 4 對 4 互撞，還會擲骰子出事。'},
  fitStep,
  {target:'.ride',title:'挑一台車',text:'按左右箭頭換車款，下面選技能和駕駛策略。瘋狗見縫就鑽但容易打滑，保險開得穩也早換胎。每台車的極速、彎速和耐撞程度都不同，數字就在下方。'},
  {target:'.tray>.label,.cards',title:'再選一個零件',text:'三選一，選好才能開賽。都不喜歡就按「免費刷新」，刷幾次都不用錢。卡片下面的長條，是它配這台車、跑這張圖合不合。'},
  {target:'#friends',title:'和朋友一起玩',text:'開一間房，把房號傳給朋友，最多 8 個人。'},
  {target:'#paint',title:'格納庫',text:'換外觀、找動物當駕駛、收藏車輛卡都在這裡。第一次進去會再帶你逛一圈。'},
  {target:'#menuButton',title:'其他都在選單裡',text:'比賽紀錄和重播、聲音、實況轉播、介面風格，想重看就按「導覽」。'},
  {target:'.actions .go',title:'開始比賽',text:'選好零件，這顆就會亮。上場後車子自己開、自己撞，你負責看戲。'}
]
// The same on a phone, where things stand elsewhere and some wait behind a button. The guide shows the wide screen.
export const phoneGarageTour:readonly Step[]=[
  {target:'.raceInfo',title:'先看跑哪裡',text:'點這一格選模式、賽道、車數和圈數。「競速」比誰先到終點，「惡搞」是 4 對 4 互撞，還會擲骰子出事。'},
  fitStep,
  {target:'.ride',title:'挑一台車',text:'按左右箭頭換車款，再選技能和駕駛策略。瘋狗見縫就鑽但容易打滑，保險開得穩也早換胎。每台車的極速、彎速和耐撞程度都不同。'},
  {target:'.cards,#refresh',title:'再選一個零件',text:'三選一，選好才能開賽。都不喜歡就按「刷新」，刷幾次都不用錢。卡片下面的長條，是它配這台車、跑這張圖合不合。'},
  {target:'#showStats',title:'看數據',text:'這台車的極速、彎速和胎耗都在這裡。先選零件再按，會列出裝上前後的差別。'},
  {target:'.roster .seats',title:'參賽名單',text:'點電腦車的名字，可以看它開什麼車，也能幫它換車款、技能和策略。'},
  {target:'#friends',title:'和朋友一起玩',text:'開一間房，把房號傳給朋友，最多 8 個人。'},
  {target:'#paint',title:'格納庫',text:'換外觀、找動物當駕駛、收藏車輛卡都在這裡。第一次進去會再帶你逛一圈。'},
  {target:'#menuButton',title:'其他都在選單裡',text:'比賽紀錄和重播、聲音、實況轉播、介面風格，想重看就按「導覽」。'},
  {target:'.actions .go',title:'開始比賽',text:'選好零件，這顆就會亮。上場後車子自己開、自己撞，你負責看戲。'}
]
// Tabs of the hangar: 0 car cards, 1 looks.
export function hangarTour(open:(tab:number)=>void):readonly Step[]{
  return [
    {target:'.turntable',title:'展示台',text:'左右拖曳轉車，滾輪縮放。按「行駛展示」可以看它跑起來的樣子。',before:()=>open(1)},
    {target:'.fleet',title:'換一台看看',text:'所有車款都停在這裡，點一下就換上展示台。按車名下的「車輛數據」，可以跟現在的出賽車輛比較。',before:()=>open(1)},
    {target:'.views,.looks',title:'外觀造型',text:'點縮圖就換上造型，也能匯入別人做的。動物駕駛收在縮圖下面。只改外觀，不影響速度。',before:()=>open(1)},
    {target:'#editPaint',title:'自己改色',text:'挑現成配色，或每個部位自己上色，再存成你的新造型。',before:()=>open(1)},
    {target:'#toCard',title:'存成車輛卡',text:'喜歡這個樣子就存成一張卡，連同車款、造型和駕駛一起收藏。',before:()=>open(1)},
    {target:'.views,.collection',title:'你的車輛卡',text:'收藏都在「開啟圖鑑」裡，可以搜尋、依車款過濾，常用的加 ★，點一張就換上。右邊的「⋯」可以匯入、匯出或分享給別人。',before:()=>open(0)},
    {target:'.communityBar',title:'瀏覽社群',text:'看看大家分享的車輛、動物和主播，喜歡就帶回來。在大廳按 ☰ 也能打開。',before:()=>open(0)},
    {target:'#equip',title:'開它上場',text:'挑好造型就能按「設為出賽車輛」，帶著這台車回到車庫，不用先存卡。',before:()=>open(1)}
  ]
}
