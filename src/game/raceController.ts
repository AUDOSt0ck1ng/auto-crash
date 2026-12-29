import {temperatureState} from './tires'
import {Race,solo,hz} from './race'
import {type RaceConfig} from './race'
import {createRecord} from '../history/history'
import {simulator,use,newest,active as rules} from '../../rulesets/index.ts'
import {render,colors,applyPaint,resetPaint,setSigns,loadTrack,shiftView} from '../rendering/scene'
import {playerLook} from '../garage/paintEditor'
import {introduce,rememberedStory} from '../garage/carStory'
import {renderEditor} from '../garage/hangar'
import {html,soloLineup,teamLabels,type Lineup} from './lineup'
import {models} from './vehicles'
import {beginSound,stopRaceSound,raceSound,soundButton,enterGarage,holdSound,seekSound} from '../audio/sound'
import {timeline,clock as timeLabel,type Timeline} from './timeline'
import {liveStatus} from './telemetry'
import {type Broadcast,type Redo} from '../commentary/broadcast'
import {main,views,closeMenu,onPhone,teamColors,ui} from '../ui/chrome'
import {finishers,teamOf,teamScore} from './chaos'
import {fateBanner} from './fateText'
import type {Recording} from '../recording/fields'
import {playback} from '../recording/playback'
import {prepareCast} from '../commentary/casterDialog'
import {renderAd} from '../commentary/adBreak'
import {raceHint} from '../ui/tour'
import {phoneRaceHintText,raceHintText} from '../garage/tours'
import {showGarage,switchModel,cruise,trackPreview} from '../garage/garage'
import type {TrackId} from './cityTracks'
import {showResults} from './results'
import {IncidentDetector,partsOf} from './incidents'
import {reportFor} from './incidentReport'
import {HintFeed,allKey,hintLife,incidentMarks,showAll,type IncidentMark} from './incidentHints'
import {debugTools} from '../ui/debugSetting'
import {dashboardHtml,updateDashboard,speedScale,speedTone} from '../ui/dashboard'

let race=new Race(solo(0,0)), mode=0,id=0,zoom=1,snap=true,last=0,active=false
// The config of the race on screen, kept untouched so the finish can be saved for replay.
let current:RaceConfig|undefined
// False while replaying a loaded file or a favourite, which must not push races out of the recent list.
let saving=true
// Only a replay can be paused. pausedAt is when it was paused; resuming moves the race clock on by
// the pause so the race carries on from the same moment.
let replaying=false,pausedAt:number|undefined
// A replay's seek bar: the race played through once, for its length, laps and highlights.
let line:Timeline|undefined
// Who takes part in the race on screen, and their names ready for HTML.
let lineup:Lineup=soloLineup(),names=lineup.names.map(html)
// The car whose laps count for this screen: the own one, or for a spectator the one the camera follows.
const own=()=>lineup.me<0?id:lineup.me
// A name for the standings. Long ones are cut, but who it is stays readable.
function who(car:number){
  const tag=car===lineup.me?'(你)':lineup.humans?.[car]===false?'(電腦)':''
  return `<span class="who"><span>${names[car]}</span>${tag?`<span class="tag">${tag}</span>`:''}</span>`
}
const rowClass=(car:number)=>lineup.humans && car===lineup.me?'row me':'row'
function dress(){
  race.cars.forEach((c,i)=>{
    const look=lineup.looks[i]
    if(look?.paint.model===c.model)applyPaint(i,look.paint,undefined,look.card,look.animals)
    else resetPaint(i)
  })
  setSigns(lineup.names,!!lineup.humans)
}
// The race on screen when it was worked out beforehand, here or by another player, and is only shown.
let recorded:Recording|undefined
const freshRace=()=>recorded?playback(recorded):new rules.Race(structuredClone(current!))
// Hints on screen when something happens to a car, from the crash report's detector watching the race on screen.
// They only read the race. quiet is set while a seek or a late join runs the race forward unseen.
const detector=new IncidentDetector()
let feed=new HintFeed([],[]),quiet=false,allHints=false
function watch(){
  detector.attach(race,hz,current!)
  feed.reset()
}
// Steps the race on screen, letting the detector see every step.
function step(){
  race.step()
  detector.sample()
}
function fastForward(target:number){
  quiet=true
  try{
    while(!race.done && race.tick<target)step()
  }finally{
    quiet=false
  }
}
detector.onIncident=incident=>{
  if(quiet || !active)return
  const hint=feed.take(incident,own(),allHints)
  const box=main.querySelector('#hints')
  if(!hint || !box)return
  const line=document.createElement('p')
  line.textContent=hint.text
  line.style.setProperty('--team',colors[hint.carId])
  box.append(line)
  setTimeout(()=>line.remove(),hintLife*1000)
}
function storedAll(){
  try{return localStorage.getItem(allKey)}catch{return null}
}
function setHints(all:boolean){
  allHints=all
  try{localStorage.setItem(allKey,allHints?'1':'0')}catch{ /* Local storage unavailable. */ }
  main.querySelector('#allHints')?.setAttribute('aria-pressed',String(allHints))
  main.querySelectorAll<HTMLElement>('#carStates [data-hints]').forEach(b=>b.setAttribute('aria-pressed',String((b.dataset.hints==='all')===allHints)))
}
// Live commentary of the race on screen, if the switch is on and a caster was found in time.
let broadcast:Broadcast|undefined
// What the scene shows between races: cars of its own, driving along or, with grid, waiting at the start.
// keys lets the keyboard switch cars and open the preview camera.
export type Stage={race:Race,step?:(dt:number)=>void,track?:()=>TrackId|undefined,grid?:boolean,keys?:boolean}
let stage:Stage
export function setStage(next:Stage){
  stage=next
  race=next.race
  snap=true
}
// Leaves whatever was on screen and lets draw fill it again.
// Whether a replay is on screen, or the results it ended with.
export const replayOnScreen=()=>replaying
export function show(next:Stage,draw:()=>void){
  replaying=false
  shiftView(0)
  stopRaceSound()
  broadcast?.stop()
  broadcast=undefined
  detector.detach()
  if(pausedAt!==undefined)holdSound(false)
  pausedAt=undefined
  use(newest)
  enterGarage()
  // Whoever comes next paints the first car. The others go back to stock.
  for(let i=1;i<8;i++)resetPaint(i)
  setSigns(soloLineup().names,false)
  active=false
  held.clear()
  resetOrbit()
  canvas.classList.remove('orbit')
  mode=id=0
  zoom=1
  setStage(next)
  draw()
}
export function garage(){
  const race=new Race(solo(0,0))
  show({race,step:dt=>cruise(dt,race,trackPreview),track:()=>trackPreview,keys:true},()=>showGarage(race,start,()=>change(1)))
}
// Where a race leads back to: the garage, or the room its players came from.
let home={open:garage,room:false}
export function setHome(open:()=>void=garage,room=false){home={open,room}}
export type StartRace=typeof start
// Every race runs on the simulator of its own ruleset, so a replay matches the race it records.
// given is who takes part, as a room or a replayed record has it. Without it the player drives car 0 against
// the computer in the current look.
let starting=false
// cast plays the race's cached commentary even with the switch off: a loaded pack brought its own.
// redo makes that commentary again before the race, also with the switch off.
// recording is shown instead of running the race; it has to be one of this config.
// startsAt is when it goes off on performance.now(), possibly long ago: then it is joined where it is by now.
// at jumps a replay to that many seconds since GO once it is shown.
type Cast={cast?:boolean,redo?:Redo,recording?:Recording,startsAt?:number,at?:number}
export async function start(config:RaceConfig,save=true,given?:Lineup,replay=false,cast:Cast={}){
  // A second click while the first is still loading or finding a caster would start two races.
  if(starting)return
  starting=true
  try{await begin(config,save,given,replay,cast)}finally{starting=false}
}
async function begin(config:RaceConfig,save:boolean,given:Lineup|undefined,replay:boolean,{cast=false,redo,recording,startsAt,at}:Cast){
  // Development only: ?playback records every race first and then shows the recording.
  if(import.meta.env.DEV && !recording && config.version===newest.ruleset && new URLSearchParams(location.search).has('playback')){
    const [{recordInWorker},{unpack}]=await Promise.all([import('../recording/recordInWorker'),import('../recording/pack')])
    recording=await unpack(await recordInWorker(config))
  }
  const sim=await simulator(config.version)
  await loadTrack(config.track)
  broadcast?.stop()
  const forced=cast || !!redo
  const seated=given?{...given,looks:[...given.looks]}:soloLineup(),{me}=seated
  if(me>=0 && seated.looks[me]?.paint.model!==config.cars[me].model){
    const paint=playerLook(config.cars[me].model)
    seated.looks[me]={paint,story:rememberedStory(paint)}
  }
  // Casters only know the stock names, and what the own car card says.
  const own=seated.looks[me],intro=own && introduce(own)
  broadcast=given?.humans?undefined:await prepareCast(sim,config,forced,redo,intro && {id:me,...intro})
  use(sim)
  closePreview()
  saving=save
  replaying=replay
  lineup=seated
  names=lineup.names.map(html)
  line=replay?timeline(sim,config,names):undefined
  // The crash report's entries, the same as on the results page, are marked on a replay's seek bar.
  const marks=replay?incidentMarks(reportFor(sim,config,lineup.names,me)):[]
  if(pausedAt!==undefined)holdSound(false)
  pausedAt=undefined
  current=structuredClone(config)
  recorded=recording
  race=freshRace()
  feed=new HintFeed(lineup.names,partsOf(race))
  allHints=showAll(me,storedAll())
  watch()
  dress()
  active=snap=true
  mode=1
  id=Math.max(0,me)
  watching=undefined
  unwatched=-1
  // With an opening the cars wait on the grid until it is spoken; the last 3 s are the countdown.
  last=startsAt??performance.now()+(broadcast?.lead??3)*1000
  beginSound()
  if(last<performance.now()){
    const target=(performance.now()-last)*hz/1000
    fastForward(target)
    feed.reset(race.tick/hz)
    seekSound(0)
  }
  shiftView(0)
  main.innerHTML=`<aside></aside><footer></footer><div id="countdown"></div>${dashboardHtml()}${config.mode==='chaos'?'<div id="finishCount" role="timer" hidden></div><div id="fate" role="status" hidden></div>':''}${broadcast?'<p id="caption" aria-live="polite" hidden></p>':''}
    <div id="paused" hidden>暫停中</div><div id="hints" aria-live="polite"></div>${line?scrubBar(line,-(broadcast?.lead??3),marks):''}
    <div class="raceTools">${replay?`<button id="pauseRace" aria-pressed="false" aria-label="暫停">${pauseText(false)}</button>`:''}<button id="allHints" aria-pressed="${allHints}" title="提示所有車的狀況，不只${me<0?'跟拍的車':'自己的車'}">顯示全場</button><button id="abortRace"><span class="wideOnly">${home.room && !replay?'離開比賽':'中斷比賽'}</span><span class="phoneOnly">${home.room || replay?'離開':'中斷'}</span></button>
    ${debugTools?`<details id="debug"><summary>Debug　[D]</summary>
      <label><input type="checkbox" id="hitboxes"> 顯示碰撞框</label>
      <table><thead><tr><th>車輛 / 零件</th><th>速度<br>km/h</th><th>目標<br>km/h</th>
      <th>加速度<br>m/s²</th><th>累積<br>m</th><th>橫移 m<br>內− 外+</th><th>實際<br>重量</th><th>碰撞框 m<br>寬 × 長</th><th>碰撞</th><th>胎量</th><th>抓地力<br>倍率</th><th>抓地力<br>使用率</th></tr></thead><tbody></tbody></table>
    </details>`:''}</div>`
  main.querySelector<HTMLButtonElement>('#pauseRace')?.addEventListener('click',togglePause)
  main.querySelector<HTMLButtonElement>('#allHints')!.onclick=()=>setHints(!allHints)
  wireScrub()
  main.querySelector<HTMLButtonElement>('#abortRace')!.onclick=()=>{
    closePreview()
    home.open()
  }
  const debug=main.querySelector('details')
  if(debug)debug.ontoggle=telemetry
  held.clear()
  hud()
  trackTop()
  // Captions would sit in the same place, so then the next race tells.
  if(!replay && !broadcast)raceHint(onPhone()?phoneRaceHintText:raceHintText,12)
  if(replay && at!==undefined)seek(at)
}
const pauseText=(paused:boolean)=>`<span class="wideOnly">${paused?'繼續':'暫停'}　[空白鍵]</span><span class="phoneOnly">${paused?ui.play:ui.pause}</span>`
function togglePause(){
  if(!active || !replaying || race.done)return
  const now=performance.now()
  if(pausedAt===undefined)pausedAt=now
  else{
    last+=now-pausedAt
    pausedAt=undefined
  }
  const paused=pausedAt!==undefined
  holdSound(paused)
  main.querySelector('#paused')?.toggleAttribute('hidden',!paused)
  const button=main.querySelector<HTMLButtonElement>('#pauseRace')
  if(button){
    button.innerHTML=pauseText(paused)
    button.setAttribute('aria-label',paused?'繼續':'暫停')
    button.setAttribute('aria-pressed',String(paused))
  }
}
// Seconds since GO on the race clock; negative on the grid.
const raceSeconds=()=>((pausedAt??performance.now())-last)/1000
const kindNames={crash:'碰撞',pass:'超車',skill:'技能',fate:'突發事件'}
// Lap starts and highlights sit over the slider where its thumb would be at that time.
function scrubBar(line:Timeline,start:number,incidents:IncidentMark[]){
  const at=(t:number)=>((t-start)/(line.duration-start)).toFixed(4)
  const laps=line.laps.map(({lap,t})=>{
    const last=lap===current!.laps
    return `<i class="lap${last?' final':''}" style="--at:${at(t)}" title="${last?'最後一圈':`第 ${lap} 圈`} · ${timeLabel(t)}"></i>`
  }).join('')
  const marks=line.moments.map(m=>{
    const label=`${timeLabel(m.t)} ${kindNames[m.kind]}：${m.lines.join('、')}`
    return `<button class="mark ${m.kind}" style="--at:${at(m.t)}" data-t="${m.t}" title="${label}" aria-label="跳到 ${label}"></button>`
  }).join('')+incidents.map(m=>{
    const label=html(`肇事報告 ${m.title}`)
    return `<button class="incidentMark" style="--at:${at(m.t)}" data-t="${m.t}" data-seek="${m.seek}" data-kind="${m.kind}" title="${label}" aria-label="跳到 ${label}"></button>`
  }).join('')
  return `<div id="scrub" role="group" aria-label="重播進度">
    <span class="now">${timeLabel(start)}</span>
    <div class="rail"><div class="marks"><i class="lap go" style="--at:${at(0)}" title="GO"></i>${laps}${marks}</div>
      <input type="range" min="${start}" max="${line.duration}" step="0.1" value="${start}" aria-label="重播時間" title="拖曳跳轉 · ← → 前後 5 秒"></div>
    <span class="total">${timeLabel(line.duration)}</span></div>`
}
// Dragging pauses the replay and lets it play on afterwards if it was playing.
function wireScrub(){
  const bar=main.querySelector<HTMLElement>('#scrub')
  if(!bar)return
  const range=bar.querySelector('input')!
  let resume=false
  range.addEventListener('pointerdown',()=>{bar.classList.add('held')})
  range.addEventListener('input',()=>{
    if(pausedAt===undefined){
      togglePause()
      resume=true
    }
    seek(Number(range.value))
  })
  range.addEventListener('change',()=>{
    bar.classList.remove('held')
    if(resume && pausedAt!==undefined)togglePause()
    resume=false
  })
  // A highlight starts a moment early, so the lead-up is seen.
  bar.querySelectorAll<HTMLButtonElement>('.mark').forEach(mark=>mark.onclick=()=>seek(Number(mark.dataset.t)-1.5))
  // A report entry starts 3 s early, as from the results page.
  bar.querySelectorAll<HTMLButtonElement>('.incidentMark').forEach(mark=>mark.onclick=()=>seek(Number(mark.dataset.seek)))
}
// A press on the slider that never moves it fires no change, so letting go anywhere ends the hold.
window.addEventListener('pointerup',()=>main.querySelector('#scrub')?.classList.remove('held'))
function updateScrub(seconds:number){
  const bar=main.querySelector<HTMLElement>('#scrub')
  if(!bar)return
  const range=bar.querySelector('input')!
  if(!bar.classList.contains('held'))range.value=String(seconds)
  const shown=Number(range.value),min=Number(range.min),max=Number(range.max)
  bar.style.setProperty('--p',String((shown-min)/(max-min)))
  const now=bar.querySelector('.now')!,text=timeLabel(shown)
  if(now.textContent!==text)now.textContent=text
}
// Jumps the replay to seconds since GO. Going back runs the race again from the start: the same
// config on the same ruleset always runs the same way, and a whole race takes a few dozen ms.
function seek(seconds:number){
  if(!active || !replaying || !line || race.done)return
  seconds=Math.max(-(broadcast?.lead??3),Math.min((line.ticks-1)/hz,seconds))
  const target=Math.max(0,Math.floor(seconds*hz))
  if(target<race.tick){
    race=freshRace()
    detector.attach(race,hz,current!)
  }
  // What was skipped over is not told; what happens from the new time on is.
  fastForward(target)
  feed.reset(seconds)
  main.querySelector('#hints')?.replaceChildren()
  last=(pausedAt??performance.now())-seconds*1000
  snap=true
  seekSound(Math.min(4,Math.max(0,Math.ceil(-seconds))))
  broadcast?.seek(seconds)
  if(seconds<.65 && !main.querySelector('#countdown'))main.querySelector('footer')!.insertAdjacentHTML('afterend','<div id="countdown"></div>')
  standings()
  updateScrub(seconds)
}
// A car's skill: its name, what it is doing and how full it is (no ratio when there is nothing to fill).
type SkillInfo={name:string,state:string,ratio?:number}
function skillInfo(c:Race['cars'][number]):SkillInfo|undefined{
  const finished=isFinite(c.time)
  if(!c.warp && !c.dash)return undefined
  const name=c.dash?'暴走衝鋒':'亞空間跳躍'
  const meter=(state:string,ratio?:number):SkillInfo=>({name,state,ratio})
  if(!finished && !c.dashLeft && !c.charge && rules.skillLocked(c,race))return meter('嚴重漏氣 · 技能停用')
  const seconds=(s:number)=>(Math.ceil(s*10)/10).toFixed(1)+' 秒'
  if(c.dash){
    if(finished)return meter(`發動 ${c.dashCount} 次`)
    if(c.dashLeft)return meter('衝刺 '+seconds(c.dashLeft/hz),c.dashLeft/race.dashDuration)
    const remaining=rules.dashRules.cap-c.energy
    if(remaining<1e-8)return meter('就緒 · 等直線',1)
    const fraction=c.energy/rules.dashRules.cap
    return meter(`${Math.floor(fraction*100)}% · 約 ${seconds(remaining/c.dashRegen)}`,fraction)
  }
  // Portals charge by distance, in laps of the forest oval. Older rulesets only ran there.
  const total=(race.trackLength??rules.length)*race.laps,ready=(c.nextWarpLap-1)*rules.length
  if(total<=rules.length)return meter('賽程太短不觸發')
  if(race.cars.length===1)return meter('單車不觸發')
  if(finished)return meter(`已用 ${c.warpUses}/${rules.warpLimit(total/rules.length)+(c.pits??0)} · 成功 ${c.jumpCount} 次`)
  if(c.charge)return meter(`蓄力 ${seconds(c.charge/hz)} · 撞 ${c.warpHits}/${rules.warpHitLimit}`,1-c.charge/rules.chargeTicks)
  if(c.jumpCount && race.tick-c.jumpTick<2*hz)return meter(`跳躍 ${c.jumpSeconds} 秒 · ${Math.round(c.exitD-c.entryD)} m`)
  const interrupted=c.warpHits>=rules.warpHitLimit?'打斷 · ':''
  if(c.warpBonus && !c.pit)return meter('維修站補充 · 等落後',1)
  if(ready>=total)return meter(interrupted+'本場已用完')
  const distance=ready-c.d
  if(distance<=0)return meter('就緒 · 等落後',1)
  const interval=(c.nextWarpLap===2?1:rules.warpInterval)*rules.length
  return meter(`${interrupted}充能 · 還有 ${Math.ceil(distance)} m`,1-distance/interval)
}
function skillStatus(c:Race['cars'][number]){
  const skill=skillInfo(c)
  if(!skill)return isFinite(c.time)?'':'<small class="skill empty">無技能</small>'
  const {name,state,ratio}=skill
  const bar=ratio===undefined?'':`<progress aria-label="${name}進度" max="1" value="${ratio}"></progress>`
  return `<small class="skill${c.dash?' dash':''}"><span>${name}</span><span>${state}</span>${bar}</small>`
}
// Parts drawn in the pits. Older rulesets have none.
function pitParts(c:Race['cars'][number]){
  if(!c.pitParts?.length)return ''
  const effects=c.pitParts.map(p=>p.name+' '+p.effect).join('\n')
  return `<small title="${effects}">加裝 ${c.pitParts.map(p=>p.name).join('、')}</small>`
}
// The next pit stop costs no waiting.
const freePass=(c:Race['cars'][number])=>c.freeStop && !isFinite(c.time)?'<span class="pass" title="下一次進站不用停車">免等</span>':''
// What a car is up to, for the standings.
function status(c:Race['cars'][number]){
  if(c.retired)return '未完賽'
  if(isFinite(c.time))return c.time.toFixed(3)+' s'
  if(c.air)return c.hitBy<0?'噴飛':`被${teamOf(c.hitBy)===teamOf(c.id)?'豬隊友':''}${names[c.hitBy]}撞飛`
  if(c.rocket && c.lunge)return c.prey<0?'衝鋒':`衝鋒追 ${names[c.prey]}`
  if(c.rocket)return c.drifting?'暴衝甩尾':'暴衝'
  if(c.knock)return {'':'彈飛',wall:'撞牆亂彈',mate:'被隊友推開'}[c.flat]
  if(c.held)return '我抗議！'
  if(c.pit==='stop')return (c.model==='duck'?'補胎補氣 ':'補胎 ')+(c.pitLeft/hz).toFixed(1)+' 秒'
  if(c.pit==='out' && c.pitParts?.length)return '抽到 '+c.pitParts.at(-1)!.name
  if(c.pit)return '進站中'
  if(c.pitting)return '準備進站'
  if(c.spin)return '打轉'
  if(race.tick-c.wallTick<42)return '撞牆'
  if(c.skidding)return '打滑'
  if(c.leaking)return '輪胎漏氣'
  if(c.earlyBrake)return '提前煞車'
  if(c.drifting)return '甩尾'
  return c.curve?'抓地過彎':c.spec.equipment.name
}
// Until the first car is home the score is what the current places would give.
function teamLine(){
  const {window,points}=race.tuning,home=finishers(race.cars,window)
  const score=teamScore(home.length?home:race.order.map(c=>c.id),points),labels=teamLabels(lineup)
  // The own team comes first.
  const first=lineup.me<0?0:teamOf(lineup.me),second=1-first
  return `<div class="teamScore"><small>${home.length?'得分':'預估'}</small><span style="--team:${teamColors[first]}">${labels[first]} ${score[first]}</span>:<span style="--team:${teamColors[second]}">${score[second]} ${labels[second]}</span></div>`
}
// Eight rows have to fit, so chaos races leave out tires and show the dash as a thin line.
function chaosBoard(results:boolean){
  const {window,points}=race.tuning,home=finishers(race.cars,window)
  return race.order.map((c,i)=>{
    const place=home.indexOf(c.id),charge=Math.floor(c.energy/2)*2
    const bar=results||isFinite(c.time)||!race.tuning.charge?'':`<i class="charge${charge>=100?' full':''}" role="img" aria-label="衝鋒充能 ${charge}%" style="--charge:${charge}%"></i>`
    return `<div class="${rowClass(c.id)}" style="--team:${teamColors[teamOf(c.id)]}"><b>${i+1}</b><em style="background:${colors[c.id]}"></em>${who(c.id)}${results?'':freePass(c)}<small>${status(c)}${results?` · ${place<0?0:points[place]} 分`:''}</small>${bar}</div>`
  }).join('')
}
function finishCount(){
  const banner=main.querySelector<HTMLElement>('#finishCount')
  if(!banner)return
  const left=race.finishLeft
  banner.hidden=left===undefined
  if(left===undefined)return
  const html=`<small>剩餘衝線時間</small>${Math.ceil(left)}`
  if(banner.innerHTML!==html)banner.innerHTML=html
  banner.classList.toggle('last',left<=5)
}
// The die, and what it brought and what comes of it on a thin ticker above it. The words are
// rebuilt only when they change, so the ticker is not restarted every frame.
function showFate(){
  const box=main.querySelector<HTMLElement>('#fate')
  if(!box)return
  const banner=fateBanner(race,names)
  box.hidden=!banner
  if(!banner)return
  const {face,rolling,title,note}=banner,text=`${title}|${note}`
  box.classList.toggle('rolling',rolling)
  if(box.dataset.text!==text){
    box.dataset.text=text
    if(!box.firstElementChild)box.innerHTML='<div class="ticker"><div class="line"></div></div><b class="die" aria-hidden="true"></b>'
    box.querySelector('.ticker')!.classList.remove('scroll')
    box.querySelector('.line')!.innerHTML=`<span><strong>${html(title)}</strong>　${html(note)}</span>`
    fitTicker()
  }
  const die=box.querySelector('.die')!
  if(die.textContent!==String(face))die.textContent=String(face)
}
// Words wider than the ticker scroll, at a steady pace; words that fit stand still in the middle.
function fitTicker(){
  const ticker=main.querySelector<HTMLElement>('#fate .ticker'),words=ticker?.querySelector('span')
  if(!ticker || !words)return
  const scrolling=ticker.classList.contains('scroll')
  const width=words.scrollWidth-(scrolling?parseFloat(getComputedStyle(words).paddingRight):0)
  const room=ticker.clientWidth-parseFloat(getComputedStyle(ticker).paddingLeft)*2
  const scroll=width>room
  if(scroll===scrolling)return
  ticker.classList.toggle('scroll',scroll)
  // While scrolling a second copy follows the first, so the words come round without a gap; readers skip it.
  if(scroll){
    ticker.style.setProperty('--pass',`${Math.max(4,width/60).toFixed(1)}s`)
    const copy=words.cloneNode(true) as HTMLElement
    copy.setAttribute('aria-hidden','true')
    words.after(copy)
  }else words.nextElementSibling?.remove()
}
// What comes and goes at the top keeps clear of the panels and of each other: the ticker and the die
// between the top-left panel and the top-right buttons (below the panel on a phone), then a room's call, then
// the hints, then the word for a paused replay. Where each ends is kept in CSS variables on the root, as the call sits outside main.
let topSizes:ResizeObserver|undefined
function trackTop(){
  topSizes?.disconnect()
  const aside=main.querySelector('aside'),fate=main.querySelector('#fate')
  if(!aside)return
  const tools=[...main.querySelectorAll<HTMLElement>('.raceTools>button')],root=document.documentElement.style
  const place=()=>{
    const room=main.getBoundingClientRect(),panel=aside.getBoundingClientRect()
    // Only the buttons along the top: on a phone the pause button sits at the bottom.
    const shown=tools.map(b=>b.getBoundingClientRect()).filter(r=>r.width && r.top<room.height/2)
    root.setProperty('--asideRight',`${panel.right-room.left}px`)
    root.setProperty('--asideBottom',`${panel.bottom-room.top}px`)
    root.setProperty('--toolsLeft',shown.length?`${Math.min(...shown.map(r=>r.left))-room.left}px`:'100%')
    root.setProperty('--toolsBottom',shown.length?`${Math.max(...shown.map(r=>r.bottom))-room.top}px`:'0px')
    // Read after the lines above, which move the die.
    const die=fate?.getBoundingClientRect()
    root.setProperty('--fateBottom',die?.height?`${die.bottom-room.top}px`:'0px')
    root.setProperty('--fateHeight',die?.height?`${die.height+8}px`:'0px')
    const hints=main.querySelector('#hints')?.getBoundingClientRect()
    if(hints)root.setProperty('--hintsBottom',`${hints.bottom-room.top}px`)
    // The ticker may now be wider or narrower than its words.
    fitTicker()
  }
  topSizes=new ResizeObserver(place)
  for(const box of [aside,main,...tools,...main.querySelectorAll('#fate,#hints')])topSizes.observe(box)
}
// The camera turns to a car being sent back and returns afterwards. Choosing a view yourself ends that for this event.
let watching:{index:number,mode:number,id:number}|undefined,unwatched=-1
function watchFate(){
  const {fate}=race
  if(watching && watching.index!==fate?.index){
    ;({mode,id}=watching)
    watching=undefined
    snap=true
    hud()
  }
  if(!fate || fate.carId<0 || watching || unwatched===fate.index)return
  watching={index:fate.index,mode,id}
  mode=1
  id=fate.carId
  snap=true
  hud()
}
type Car=Race['cars'][number]
const raceRow=(c:Car,place:number,more='')=>`<div class="${rowClass(c.id)}"><b>${place}</b><em style="background:${colors[c.id]}"></em>${who(c.id)}${c.draft>.01?'<span class="accelerate" title="尾流加速">»</span>':''}<small>${status(c)}${more}</small></div>`
const tireLine=(c:Car)=>`<div class="tire" style="--rubber:var(${c.tire>=80?'--good':c.tire>=50?'--warn':'--bad'})">
      胎量 ${Math.round(c.tire)}%${c.temperature===undefined?'':' · '+temperatureState(c.temperature)+' '+Math.round(c.temperature)+'°C'}${c.model==='growth'?' · 成長 '+Math.round(c.growth*100)+'%':''}${c.pits?' · 進站 '+c.pits+' 次':''}<span><span style="width:${c.tire}%"></span></span>
    </div>`
function board(){
  if(race.chaos)return chaosBoard(false)
  return race.order.map((c,i)=>`${raceRow(c,i+1)}
    ${tireLine(c)}${pitParts(c)}${skillStatus(c)}`).join('')
}
// The results screen: place, colour, name and time only. Chaos rows keep their points.
function finalBoard(){
  if(race.chaos)return chaosBoard(true)
  return race.order.map((c,i)=>`<div class="${rowClass(c.id)}"><b>${i+1}</b><em style="background:${colors[c.id]}"></em>${who(c.id)}<small>${status(c)}</small></div>`).join('')
}
// A chaos car's dash charge in whole percent, in steps of 2, as the panels and the dashboard show it.
const chargeOf=(c:Car)=>Math.min(100,Math.floor(c.energy/rules.dashRules.cap*50)*2)
// Chaos cars carry no racing skill: their skill bar is the dash charge.
function skillBar(c:Car){
  if(!race.chaos)return skillStatus(c)
  if(isFinite(c.time) || !race.tuning.charge)return ''
  const charge=chargeOf(c)
  return `<small class="skill dash${charge>=100?' full':''}"><span>衝鋒充能</span><span>${charge>=100?'就緒':charge+'%'}</span><progress aria-label="衝鋒充能進度" max="100" value="${charge}"></progress></small>`
}
// One car as the panels show it: place, name and what it is up to, then its tires and its skill.
function carBlock(c:Car,place:number){
  if(!race.chaos)return `${raceRow(c,place)}${tireLine(c)}${pitParts(c)}${skillStatus(c)}`
  return `<div class="${rowClass(c.id)}" style="--team:${teamColors[teamOf(c.id)]}"><b>${place}</b><em style="background:${colors[c.id]}"></em>${who(c.id)}${freePass(c)}<small>${status(c)}</small></div>${tireLine(c)}${skillBar(c)}`
}
function telemetry(){
  const debug=main.querySelector('details')
  if(!debug?.open)return
  const order=race.order
  debug.querySelector('tbody')!.innerHTML=race.cars.map(c=>{
    const a=c.acceleration
    const part=c.spec.equipment
    const usage=c.capacity>0 && !isFinite(c.time)?c.demand/c.capacity:null
    const tags=liveStatus(c,race).map(t=>`<span class="${t.tone}">${t.text}</span>`).join('')
    return `<tr><th style="color:${colors[c.id]}">P${order.indexOf(c)+1} ${names[c.id]} · ${models[c.model].name}<small data-grade="${part.grade}"><b>${part.quality}</b> ${part.name}<br>${part.effect}</small></th>
      <td>${(c.v*3.6).toFixed(1)}</td><td>${(c.target*3.6).toFixed(1)}</td>
      <td class="${a<0?'brake':a>0?'accelerate':''}">${a>0?'+':''}${a.toFixed(1)}</td>
      <td>${c.d.toFixed(1)}</td><td>${c.x.toFixed(1)}</td><td>${rules.mass(c,race).toFixed(2)}</td><td>${c.box.width.toFixed(2)} × ${c.box.length.toFixed(2)}</td><td>${c.hits}</td>
      <td>${c.tire.toFixed(1)}%</td><td>${(100*rules.tireFactors(c.tire,c.temperature).grip).toFixed(1)}%</td>
      <td class="${usage!==null && usage>1?'brake':''}">${usage===null?'—':(usage*100).toFixed(1)+'%'}</td></tr>
      <tr class="statuses"><td colspan="12"><div class="tags">${tags}</div></td></tr>`
  }).join('')
}
// What holds the full status panel open: the Tab key and the footer button, each on its own.
const held=new Set<'key'|'touch'>()
function hold(by:'key'|'touch',on:boolean){
  if(held.has(by)===on)return
  if(on)held.add(by)
  else held.delete(by)
  if(active)standings()
}
// On a phone a tap opens every car in one line each, over the buttons, and another closes it.
function toggleCars(){
  const open=main.querySelector('#carStates')
  main.querySelector('#statusHold')?.setAttribute('aria-pressed',String(!open))
  if(open)return open.remove()
  main.insertAdjacentHTML('beforeend',`<section id="carStates" class="phoneOnly" aria-label="所有車的狀態"><div class="list"></div>
    <div class="hintPick" role="group" aria-label="事件提示"><small>事件提示</small><button data-hints="own">${lineup.me<0?'跟拍的車':'只有我'}</button><button data-hints="all">所有車</button></div></section>`)
  main.querySelectorAll<HTMLButtonElement>('#carStates [data-hints]').forEach(b=>b.onclick=()=>setHints(b.dataset.hints==='all'))
  setHints(allHints)
  standings()
}
function carStates(){
  const list=main.querySelector('#carStates .list')
  if(list)list.innerHTML=race.chaos?chaosBoard(false):race.order.map((c,i)=>raceRow(c,i+1,`・胎 ${Math.round(c.tire)}%`)).join('')
}
// The top-left panel: only the own car, or every car while the status panel is held.
function standings(){
  const {laps}=race
  const lap=Math.min(laps,1+Math.floor(race.cars[own()].d/(race.trackLength??rules.length)))
  const full=held.size>0,mine=race.cars[own()],place=race.order.indexOf(mine)+1
  const html=full
    ?`<div class="lapLine"><strong>狀態面板</strong><small>第 ${lap} / ${laps} 圈</small></div>${race.chaos?teamLine():''}${race.chaos?race.order.map((c,i)=>carBlock(c,i+1)).join(''):board()}`
    :`<div class="lapLine chip"><strong>LAP ${lap}/${laps}</strong><strong class="place">P${place}/${race.cars.length}</strong></div>${race.chaos?teamLine():''}`
  const panel=main.querySelector('aside')!
  panel.classList.toggle('pack',!!race.chaos)
  panel.classList.toggle('full',full)
  panel.classList.toggle('mini',!full)
  // The full panel scrolls rather than reach the buttons below it, or a replay's seek bar above them.
  const footer=(main.querySelector('#scrub')??main.querySelector('footer'))?.getBoundingClientRect()
  if(footer?.height)panel.style.setProperty('--room',`${Math.max(120,footer.top-panel.getBoundingClientRect().top-10)}px`)
  finishCount()
  panel.innerHTML=html
  carStates()
  telemetry()
  placeDash()
}
// The dashboard sits just above the camera buttons, or the seek bar of a replay. What comes and goes
// near the bottom (captions, the first race's hint, the die on a phone) is placed from its top.
function placeDash(){
  const dash=main.querySelector<HTMLElement>('#dash')
  if(!dash)return
  const low=main.querySelector('#scrub')??main.querySelector('footer')
  const top=low?.getBoundingClientRect().top
  if(!top)return
  const bottom=Math.round(main.getBoundingClientRect().bottom-top+8)
  const values={'--dashBottom':bottom+'px','--dashTop':bottom+dash.offsetHeight+'px'}
  for(const [name,value] of Object.entries(values))if(main.style.getPropertyValue(name)!==value)main.style.setProperty(name,value)
}
window.addEventListener('resize',()=>{
  if(active)placeDash()
})
// The car the camera follows on the dashboard, every frame.
function dashboard(){
  const box=main.querySelector<HTMLElement>('#dash')
  if(!box)return
  const c=race.cars[id],finished=isFinite(c.time)
  const top=c.spec.top*3.6,kmh=Math.round(c.v*3.6),wall=race.tick-c.wallTick<42
  const hurt=!finished && !c.retired && (c.air || c.knock || c.spin || wall || c.skidding || c.leaking)
  const tireTone=c.tire>=80?'good':c.tire>=50?'warn':'bad'
  let skillRatio=0,skillTone='muted',skillValue='—',skillText
  if(race.chaos){
    skillText='無衝鋒'
    if(race.tuning.charge){
      const charge=chargeOf(c)
      skillRatio=charge/100
      skillTone=charge>=100?'gold':'warn'
      skillValue=charge>=100?'就緒':charge+'%'
      skillText='衝鋒充能'
    }
  }else{
    const skill=skillInfo(c)
    skillText='無技能'
    if(skill){
      const dashing=!!c.dashLeft,ready=!dashing && skill.ratio===1
      skillRatio=skill.ratio??0
      skillTone=ready?'gold':c.dash?'warn':'info'
      skillValue=dashing?(c.dashLeft/hz).toFixed(1)+'s':ready?'就緒':skill.ratio===undefined?'—':Math.floor(skill.ratio*100)+'%'
      // Without a bar to fill the words say why.
      skillText=skill.ratio===undefined?skill.state.replace(/ · .*/,''):skill.name
    }
  }
  const lights=finished?[]:Object.entries({
    draft:c.draft>.01,drift:c.drifting,skid:c.skidding,leak:c.leaking,wall,pit:!!c.pit || !!c.pitting,free:!!c.freeStop,
    rocket:race.chaos && !!c.rocket,air:race.chaos && !!c.air,
  }).filter(([,on])=>on).map(([key])=>key)
  updateDashboard(box,{
    speed:kmh,speedRatio:kmh/speedScale(top),speedTone:speedTone(kmh,top),
    status:status(c),statusTone:hurt?'bad':c.rocket?'warn':'info',
    tire:c.tire,tireTone,tireText:c.temperature===undefined?'胎量':temperatureState(c.temperature)+' '+Math.round(c.temperature)+'°C',
    skillRatio,skillTone,skillValue,skillText,lights,
    team:race.chaos?teamColors[teamOf(c.id)]:undefined,
  })
}
const canvas=document.querySelector('canvas')!
const orbit={yaw:0,pitch:0}
function resetOrbit(){
  orbit.yaw=orbit.pitch=0
}
// The footer is built once per screen and then only updated, so a held button is never swapped out under the finger.
function hud(){
  canvas.classList.toggle('orbit',mode===1)
  if(active)standings()
  const footer=main.querySelector<HTMLElement>('footer')!,shape=active?'race':'preview'
  if(footer.dataset.shape!==shape){
    footer.dataset.shape=shape
    footer.innerHTML=views.map((v,i)=>`<button data-view="${i+1}"><span class="wideOnly">${i+1}　${v.slice(0,2)}</span>${v.slice(2)}</button>`).join('')
      +'<span class="follow"><button data-step="-1" title="上一台車　Q" aria-label="上一台車">◀</button><span class="name" aria-live="polite"></span><button data-step="1" title="下一台車　E" aria-label="下一台車">▶</button></span>'
      +(active?'<button id="statusHold" title="按住顯示所有車的狀態　Tab"><span class="wideOnly">狀態面板</span><span class="phoneOnly">車況</span></button>':'')+'<small></small>'
    const button=footer.querySelector<HTMLButtonElement>('#statusHold')
    if(button)wireHold(button)
  }
  footer.querySelectorAll<HTMLButtonElement>('[data-view]').forEach(b=>b.classList.toggle('selected',Number(b.dataset.view)===mode))
  const name=footer.querySelector('.follow .name')!
  if(name.innerHTML!==names[id])name.innerHTML=names[id]
  footer.querySelector('small')!.textContent=mode===2?'按 1 返回跟拍':'右鍵拖曳旋轉 · 滾輪縮放'
  footer.append(soundButton)
}
// Held with a finger or the mouse: shown while pressed, gone when let go or the press is lost.
function wireHold(button:HTMLButtonElement){
  button.addEventListener('click',()=>{if(onPhone())toggleCars()})
  button.addEventListener('pointerdown',e=>{
    if(onPhone() || (e.pointerType==='mouse' && e.button!==0))return
    e.preventDefault()
    try{button.setPointerCapture(e.pointerId)}catch{ /* The pointer is already gone. */ }
    hold('touch',true)
  })
  for(const type of ['pointerup','pointercancel','pointerleave','lostpointercapture'])button.addEventListener(type,()=>hold('touch',false))
  button.addEventListener('contextmenu',e=>e.preventDefault())
}
function closePreview(){
  resetOrbit()
  canvas.classList.remove('orbit')
  main.querySelector('.preview')?.remove()
  main.querySelector('#soundRow')?.append(soundButton)
  mode=id=0
  zoom=1
  snap=true
}
// A view chosen by key or button: 1 chase, 2 overhead. step instead moves the camera to the previous (-1) or next (1) car.
function change(key:number,step=0){
  if(watching){
    unwatched=watching.index
    watching=undefined
  }
  if(!active && !mode){
    if(!stage.keys)return
    main.insertAdjacentHTML('beforeend','<div class="preview"><button id="back">‹ 返回選件　Esc</button><footer></footer></div>')
    main.querySelector<HTMLButtonElement>('#back')!.onclick=closePreview
  }
  if(step){
    const count=race.cars.length
    id=(id+step+count)%count
  }else mode=key
  snap=true
  hud()
}
const follow=(step:number)=>change(mode,step)
main.addEventListener('click',e=>{
  const button=e.target instanceof Element?e.target.closest<HTMLButtonElement>('footer button'):null
  if(!button || button===soundButton)return
  if(button.dataset.view)change(Number(button.dataset.view))
  else if(button.dataset.step)follow(Number(button.dataset.step))
})
window.addEventListener('keydown',e=>{
  if(main.querySelector('dialog[open]') || main.querySelector('.casterWait') || e.target instanceof HTMLSelectElement)return
  if(e.key==='Escape' && closeMenu())return
  if(race.done || (!active && !stage.keys) || e.ctrlKey || e.metaKey || e.altKey)return
  if(!active && !mode && (e.key==='ArrowUp'||e.key==='ArrowDown')){
    e.preventDefault()
    if(!e.repeat)switchModel(e.key==='ArrowUp'?-1:1)
    return
  }
  if(active && replaying && e.code==='Space'){
    e.preventDefault()
    if(!e.repeat)togglePause()
    return
  }
  // Also when the seek bar has focus, so its own tiny steps never run.
  if(active && replaying && (e.key==='ArrowLeft' || e.key==='ArrowRight')){
    e.preventDefault()
    seek(raceSeconds()+(e.key==='ArrowLeft'?-5:5))
    return
  }
  if(active && e.code==='KeyD' && !e.repeat){
    const debug=main.querySelector('details')
    if(debug)debug.open=!debug.open
    return
  }
  // Held, not pressed: the status panel shows until Tab is let go.
  if(active && e.key==='Tab'){
    e.preventDefault()
    hold('key',true)
    return
  }
  if(mode && (e.code==='KeyQ' || e.code==='KeyE')){
    e.preventDefault()
    if(!e.repeat)follow(e.code==='KeyQ'?-1:1)
    return
  }
  if(!active && e.key==='Escape')return closePreview()
  if(!['1','2','4'].includes(e.key))return
  e.preventDefault()
  if(!e.repeat)change(e.key==='4'?2:Number(e.key))
})
window.addEventListener('keyup',e=>{
  if(e.key==='Tab')hold('key',false)
})
window.addEventListener('blur',()=>{
  held.clear()
  if(active)standings()
})
let drag:{id:number,x:number,y:number}|undefined
const setZoom=(to:number)=>{zoom=Math.min(4,Math.max(.7,to))}
// Fingers on the scene: one turns the camera, two bring it closer or further away.
const fingers=new Map<number,{x:number,y:number}>()
let pinch:{gap:number,zoom:number}|undefined
function fingerGap(){
  const [a,b]=[...fingers.values()]
  return Math.max(20,Math.hypot(a.x-b.x,a.y-b.y))
}
canvas.addEventListener('contextmenu',e=>{
  if(canvas.classList.contains('orbit'))e.preventDefault()
})
canvas.addEventListener('pointerdown',e=>{
  if(e.pointerType==='touch' && canvas.classList.contains('orbit') && fingers.size<2){
    fingers.set(e.pointerId,{x:e.clientX,y:e.clientY})
    if(fingers.size===2){
      canvas.setPointerCapture(e.pointerId)
      drag=undefined
      pinch={gap:fingerGap(),zoom}
      return
    }
  }
  if(!e.isPrimary || (e.pointerType==='mouse'?e.button!==2:e.button!==0) || !canvas.classList.contains('orbit'))return
  canvas.classList.add("dragging")
  canvas.setPointerCapture(e.pointerId)
  drag={id:e.pointerId,x:e.clientX,y:e.clientY}
})
canvas.addEventListener('lostpointercapture',e=>{
  fingers.delete(e.pointerId)
  pinch=undefined
  // The finger that stays goes on turning the camera from where it is.
  const [rest]=fingers
  drag=rest && {id:rest[0],...rest[1]}
  canvas.classList.toggle('dragging',!!drag)
})
canvas.addEventListener('pointermove',e=>{
  if(fingers.has(e.pointerId))fingers.set(e.pointerId,{x:e.clientX,y:e.clientY})
  if(pinch){
    if(canvas.classList.contains('orbit'))setZoom(pinch.zoom*pinch.gap/fingerGap())
    return
  }
  if(drag?.id!==e.pointerId || !canvas.classList.contains('orbit'))return
  orbit.yaw-=(e.clientX-drag.x)*.008
  orbit.pitch=Math.max(-.65,Math.min(1.1,orbit.pitch+(e.clientY-drag.y)*.006))
  drag.x=e.clientX
  drag.y=e.clientY
})
canvas.addEventListener('wheel',e=>{
  if(!mode || race.done)return
  e.preventDefault()
  if(mode===1)setZoom(zoom+Math.sign(e.deltaY)*.09)
},{passive:false})
let previous=0
function frame(now:number){
  if(renderEditor() || renderAd(now)){
    previous=now
    requestAnimationFrame(frame)
    return
  }
  let count=0
  if(!active && !race.done)stage.step?.((now-previous)/1000)
  // A paused replay keeps drawing, so the camera still moves, but its clock stands still.
  const clock=pausedAt??now
  if(active){
    const tick=Math.floor((clock-last)*hz/1000)
    const old=race.tick
    while(!race.done && race.tick<tick)step()
    // 4 is the wait before the countdown (the opening): red lights, no number, no beep.
    count=Math.min(4,Math.max(0,Math.ceil((last-clock)/1000)))
    const banner=main.querySelector('#countdown')
    if(banner){
      if(clock>last+650)banner.remove()
      else banner.textContent=count>3?'':count?String(count):'GO!'
    }
    if(!race.done){
      watchFate()
      showFate()
    }
    raceSound(race,id,mode===2,count,own())
    if(race.done){
      canvas.classList.remove('orbit')
      active=false
      held.clear()
      const record=createRecord(current!,race,undefined,lineup.looks[lineup.me]?.paint,lineup)
      showResults(record,saving,finalBoard(),start,()=>home.open(),broadcast,home.room)
    }else if(Math.floor(old/6)!==Math.floor(tick/6)){
      standings()
    }
  }
  // Commentary runs on seconds since GO: silent through the countdown, and it keeps going on the
  // results screen so the closing line is heard.
  if(active){
    updateScrub((clock-last)/1000)
    dashboard()
  }
  if(broadcast && (active || race.done)){
    const caption=main.querySelector<HTMLElement>('#caption'),said=broadcast.update((clock-last)/1000)
    if(caption && caption.textContent!==(said?(said.name??'')+said.text:'')){
      const name=document.createElement('b')
      name.textContent=said?.name??''
      caption.replaceChildren(...said?.name?[name]:[],said?.text??'')
      caption.classList.toggle('side',!!said?.side)
      caption.hidden=!said
    }
  }
  const idle=!active && !race.done,grid=idle && stage.grid
  render(race,grid?1:mode,id,zoom,pausedAt===undefined?(now-previous)/1000:0,snap,orbit,grid?4:count,active && !!main.querySelector('#hitboxes:checked'),idle?stage.track?.():undefined)
  snap=false
  previous=now
  requestAnimationFrame(frame)
}
export function runGame(first=garage){
  first()
  requestAnimationFrame(frame)
}
