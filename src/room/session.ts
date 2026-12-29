import {Race,solo,hz} from '../game/race'
import {inSeatColor,readLook,type Lineup} from '../game/lineup'
import {html} from '../game/names'
import {garage,replayOnScreen,setHome,show,start} from '../game/raceController'
import type {Recording} from '../recording/fields'
import {unpack} from '../recording/pack'
import {recordInWorker} from '../recording/recordInWorker'
import {applyPaint,loadTrack,stockColors} from '../rendering/scene'
import {playerLook} from '../garage/paintEditor'
import {chosen,cruise,keepCar} from '../garage/garage'
import {drawDialog} from '../garage/drawDialog'
import {historyDialog} from '../history/historyDialog'
import {main,ui} from '../ui/chrome'
import {notice,openDialog} from '../ui/dialog'
import {keepAwake} from '../ui/wakeLock'
import {Connection,CreateError,createRoom} from './connection'
import {invitedTo,lastRoom,leftRoom,playerName,rememberRoom,showInAddress,tokenOf} from './memory'
import type {ErrorCode,RaceView,Settings} from './protocol'
import {RoomScreen} from './roomScreen'
import {friendsDialog,startScreen} from './startScreen'

// Takes the player from the start screen into a room, and from there through its races.

// A race of the room on this screen: being worked out or received, then shown, or left for the room.
type Show={id:number,race:RaceView,recording?:Recording,reading?:boolean,draw?:ReturnType<typeof drawDialog>&{since:number},timer?:number,shown:boolean,left:boolean}
let link:Connection|undefined,screen:RoomScreen|undefined,current:Show|undefined
// Settings to open a new room with.
let bring:Settings|undefined
let entering:HTMLDialogElement|undefined
// Says that a race of the room waits behind the replay on screen.
let call:HTMLElement|undefined

const hangarOpen=()=>!!main.querySelector('#paintEditor')
// The free quota comes back at midnight UTC.
function quotaBack(){
  const at=new Date()
  at.setUTCHours(24,0,0,0)
  const day=at.toDateString()===new Date().toDateString()?'今天':'明天'
  return day+at.toLocaleTimeString('zh-TW',{hour:'numeric',minute:'2-digit'})
}
const endings:Record<ErrorCode,string>={
  kicked:'房主請你離開房間','no-room':'這個房間已經關了，再開一間吧',full:'房間已經滿了，最多 8 個人',
  outdated:'遊戲版本不同，請重新整理網頁再試',name:'這個名字不能用，換一個試試',
  replaced:'你在另一個分頁進了這個房間，這邊先停下來','too-many':'動作太快了，休息一下再進來',
  'bad-message':'',busy:'','not-host':'',locked:'','no-refresh':'','not-ready':'','choose-first':'','unknown-member':'',settings:'',upload:'','team-full':''
}

function parade(draw:()=>void){
  const race=new Race(solo(0,0))
  race.cars.forEach((c,i)=>{c.model=(['standard','standard','duck','standard'] as const)[i]})
  show({race,step:dt=>cruise(dt,race)},()=>{
    applyPaint(0,playerLook('standard'))
    draw()
  })
}
function home(){
  setHome()
  garage()
}
export function openGame(){
  keepAwake()
  const query=new URLSearchParams(location.search)
  if(import.meta.env.DEV && (query.has('players') || query.has('playback')))return garage()
  window.addEventListener('hashchange',()=>{
    const code=invitedTo()
    if(code && code!==link?.code)invited(code)
  })
  window.addEventListener('offline',()=>link?.cut())
  window.addEventListener('online',()=>link?.again())
  // A computer that slept may hold a dead connection.
  document.addEventListener('visibilitychange',()=>{
    if(document.visibilityState!=='visible')return
    link?.check(5000)
    link?.again()
  })
  const code=invitedTo()
  first()
  if(code)invited(code)
}
function first(){
  const back=lastRoom()
  parade(()=>startScreen({
    play:home,
    join:()=>friendsDialog({join:enter}),
    ...back?{back:{code:back,go:()=>invited(back)}}:{}
  }))
}
function invited(code:string){
  if(playerName())enter(code)
  else friendsDialog({code,join:enter})
}
// From the garage: the mode, the circuit and the car come along.
export function playWithFriends(){
  friendsDialog({create:()=>void open(chosen().settings),join:enter})
}

function waitFor(text:string,cancel:()=>void){
  entering?.close()
  entering=openDialog('notice entering',text,`<strong>${text}</strong><p role="status"></p><button>取消</button>`,{fixed:true})
  entering.querySelector('button')!.onclick=()=>{
    entering?.close()
    entering=undefined
    cancel()
  }
}
function arrived(){
  entering?.close()
  entering=undefined
}
async function open(settings:Settings){
  let wanted=true
  waitFor('正在建立房間…',()=>{wanted=false})
  try{
    const code=await createRoom()
    if(!wanted)return
    bring=settings
    enter(code)
  }catch(error){
    if(!wanted)return
    arrived()
    const reason=error instanceof CreateError?error.reason:'unreachable'
    notice({unreachable:'連不到伺服器，請檢查網路。自己玩不受影響',missing:'這裡沒有連線功能，只能自己玩',
      busy:`今天的連線額度可能用完了，${quotaBack()}恢復。自己玩不受影響`}[reason])
  }
}
function enter(code:string){
  drop()
  waitFor(`正在進入房間 ${code}…`,()=>{
    drop()
    showInAddress()
  })
  const {car}=chosen()
  link=new Connection(code,{name:playerName(),car},tokenOf(code),{
    change:update,
    refused:code=>screen?.refused(code),
    welcome:token=>rememberRoom(code,token),
    ended:error=>ended(code,error)
  })
}
// Lets go of the room without a word to the server.
function drop(){
  link?.close()
  link=undefined
  screen?.close()
  screen=undefined
  forget()
}
function hangUp(){
  call?.remove()
  call=undefined
  document.documentElement.style.removeProperty('--call')
}
function callBack(){
  if(call)return
  call=document.createElement('div')
  call.className='roomCall'
  call.setAttribute('role','status')
  call.innerHTML=`<span>房間的比賽開始了</span><button class="go">回去看${ui.go}</button>`
  call.querySelector('button')!.onclick=showRoom
  document.body.append(call)
  // In a race the hints keep below it.
  document.documentElement.style.setProperty('--call',`${call.offsetHeight+8}px`)
}
function forget(){
  hangUp()
  if(!current)return
  clearTimeout(current.timer)
  current.draw?.dialog.close()
  current=undefined
}
function ended(code:string,error:ErrorCode){
  const inRoom=!!screen,watching=!!current?.shown && !current.left
  // The token stays, or anybody sent away could come back as somebody new.
  leftRoom(code,error==='no-room')
  arrived()
  const text=endings[error]||'連線結束了'
  const say=()=>{
    home()
    notice(text)
  }
  showInAddress()
  if(watching && link){
    // Whoever is watching a race sees it through.
    link=undefined
    screen?.close()
    screen=undefined
    current=undefined
    return setHome(say,true)
  }
  drop()
  if(!inRoom)return notice(text)
  if(!hangarOpen())return say()
  main.querySelector('#paintEditor')!.addEventListener('close',()=>setTimeout(say))
}
function leave(){
  const {code}=link!
  link!.send({type:'leave'})
  leftRoom(code)
  drop()
  showInAddress()
  home()
}

function showRoom(){
  hangUp()
  if(!link?.view)return home()
  if(current?.shown)current.left=true
  screen?.close()
  screen=new RoomScreen(link,{
    leave,
    // Something kept the race waiting, such as the hangar.
    free:update,
    watch:()=>{
      if(current)current.left=current.shown=false
      update()
    },
    // A replay takes the page over and leads back here.
    records:()=>historyDialog((...race)=>{
      screen?.hide()
      return start(...race)
    }),
    car:keepCar
  })
  update()
}
function update(){
  const {view}=link??{}
  if(!link || !view){
    if(link?.lostAt!==undefined && Date.now()-link.lostAt>1500 && entering)
      entering.querySelector('p')!.textContent='還連不上，正在再試。可能是網路不通，或今天的連線額度用完了'
    return
  }
  if(!screen){
    arrived()
    showInAddress(link.code)
    setHome(showRoom,true)
    if(bring && view.host===view.you)link.send({type:'settings',settings:bring})
    bring=undefined
    return showRoom()
  }
  const {race}=view
  if(race && race.id!==current?.id)prepare(race)
  else if(race && current)current.race=race
  else if(!race && current && !current.shown){
    // Called off, or over before it got here.
    const off=view.cancelled===current.id
    forget()
    if(off)screen.say('這場取消了，零件和準備都還在，再開始一次就好')
  }
  screen.update(current && (!current.shown || current.left)?{shown:current.shown,ready:!!current.recording}:undefined)
  advance()
}
function prepare(race:RaceView){
  const {you}=link!.view!
  forget()
  const next:Show=current={id:race.id,race,shown:false,left:false}
  void loadTrack(race.config.track).catch(()=>{})
  if(race.phase!=='making' || race.host!==you)return
  // The host works the race out for everybody.
  recordInWorker(race.config).then(async bytes=>{
    const recording=await unpack(bytes)
    if(current!==next || !link)return
    link.upload(race.id,bytes,recording.ticks/hz)
    next.recording=recording
    update()
  }).catch(error=>{
    console.error('Race',error)
    screen?.say('這場比賽算不出來，請再開始一次')
  })
}
async function read(next:Show,bytes:Uint8Array<ArrayBuffer>){
  next.reading=true
  try{
    const recording=await unpack(bytes)
    // It must be the race the server announced.
    if(JSON.stringify(recording.config)!==JSON.stringify(next.race.config))throw Error('another race')
    next.recording=recording
  }catch(error){
    console.error('Recording',error)
    if(current===next)screen?.say('房主傳來的比賽看不了，這場先跳過')
    // It stays unread, and the others go ahead without waiting for this browser.
    return
  }
  if(current!==next)return
  link?.send({type:'received',race:next.id})
  update()
}
export function lineupIn(race:RaceView):Lineup{
  const {you}=link!.view!
  return {me:race.seats.indexOf(you),names:[...race.names],humans:[...race.humans],looks:race.seats.map((id,i)=>{
    const {model}=race.config.cars[i],raw=id && id!==you?link!.looks.get(id):undefined
    if(id===you)return inSeatColor({paint:playerLook(model)},stockColors[i])
    if(!raw)return undefined
    // What came from somebody else's browser is checked here. A bad one shows as the stock car.
    try{return inSeatColor(readLook(raw,model),stockColors[i])}catch{return undefined}
  })}
}
// Seconds before GO when the draw makes way for the grid.
const gridTime=3200
function advance(){
  const next=current
  if(!link || !next || next.shown || next.left)return
  if(!next.recording && !next.reading && link.recording?.race===next.id)void read(next,link.recording.bytes)
  if(hangarOpen())return
  if(replayOnScreen())return callBack()
  const {race}=next,left=race.startsAt===undefined?Infinity:link.local(race.startsAt)-performance.now()
  if(left<gridTime && next.recording)return void go(next)
  if(left>=gridTime){
    if(!screen?.visible)showRoom()
    if(!next.draw && !hangarOpen()){
      const draw=drawDialog(structuredClone(race.config),lineupIn(race))
      next.draw={...draw,since:performance.now()}
      draw.dialog.querySelector('button')!.remove()
      draw.dialog.oncancel=e=>e.preventDefault()
      draw.dialog.addEventListener('close',()=>draw.dialog.remove())
      draw.dialog.showModal()
      setTimeout(draw.reveal,650)
    }
  }
  if(next.draw)receiving(next)
  clearTimeout(next.timer)
  if(isFinite(left) && left>=gridTime)next.timer=window.setTimeout(advance,left-gridTime+20)
}
function receiving({draw,race}:Show){
  const line=draw!.dialog.querySelector<HTMLElement>('.receiving')!,{members}=link!.view!
  const waiting=members.filter(m=>m.online && !race.received.includes(m.id)).map(m=>html(m.name))
  line.hidden=false
  const text=race.phase==='making'?'房主的電腦正在跑這場比賽…':race.phase==='running'||!waiting.length?'大家都收到了，準備出發':`等${waiting.join('、')}收到比賽，就一起出發`
  if(line.innerHTML!==text)line.innerHTML=text
}
async function go(next:Show){
  next.shown=true
  clearTimeout(next.timer)
  next.draw?.dialog.close()
  const startsAt=link!.local(next.race.startsAt!)
  screen?.hide()
  await start(structuredClone(next.race.config),true,lineupIn(next.race),false,{recording:next.recording,startsAt})
}
