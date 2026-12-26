import {length,type Race} from '../game/race'
import {fateAge,fateRules,spikesUp} from '../game/chaos'
import menuUrl from '../../assets/audio/music/menu.ogg?url'

const clips=import.meta.glob<string>('../../assets/audio/sfx/*.wav',
  {query:'?url',import:'default',eager:true})
const buffers=new Map<string,AudioBuffer>()
let ctx:AudioContext, master:GainNode
let muted=false
// Loop the decoded samples directly. HTMLAudioElement can insert silence while seeking to zero.
const hangarUrl=Object.values(import.meta.glob<string>('../../assets/audio/music/hangar.{ogg,mp3,wav}',
  {query:'?url',import:'default',eager:true}))[0]
type Music={url:string,buffer?:AudioBuffer,loading:boolean,offset:number}
const menu:Music={url:menuUrl,loading:false,offset:0}
const hangar:Music={url:hangarUrl,loading:false,offset:0}
let active=menu,insideHangar=false,failed=false
let menuNode:AudioBufferSourceNode|undefined,menuStarted=0
export function hangarMusic(open:boolean){
  insideHangar=open
  syncMusic()
}
let inGarage=false
let playing=false
// Changed in place, never rebuilt: this runs on pointerdown, and replacing the element under the
// pointer would lose the click (the button would not toggle and the menu would close).
function updateButton(){
  const waiting=inGarage && !muted && !playing
  soundButton.querySelector('.muted')!.setAttribute('display',muted?'inline':'none')
  soundButton.querySelector('.loud')!.setAttribute('display',muted?'none':'inline')
  soundButton.querySelector('.label')!.textContent=muted?'聲音 關':waiting?'點擊開啟聲音':'聲音 開'
  // The short form a switch row in the menu shows.
  soundButton.querySelector('.state')!.textContent=muted?'關':waiting?'點擊開啟':'開'
  soundButton.setAttribute('aria-pressed',String(!muted && !waiting))
}
function syncMusic(){
  const track=insideHangar && hangarUrl && !failed?hangar:menu
  const paused=!inGarage || muted || document.hidden
  if(paused || active!==track){
    if(menuNode){
      active.offset=(ctx.currentTime-menuStarted)%menuNode.buffer!.duration
      menuNode.stop()
      menuNode.disconnect()
      menuNode=undefined
    }
    active=track
  }
  if(!paused && !menuNode && window.AudioContext){
    initAudio()
    if(track.buffer && ctx.state==='running'){
      const gain=ctx.createGain()
      gain.gain.value=.3
      menuNode=ctx.createBufferSource()
      menuNode.buffer=track.buffer
      menuNode.loop=true
      menuNode.connect(gain).connect(ctx.destination)
      menuStarted=ctx.currentTime-track.offset
      menuNode.start(0,track.offset)
    }else if(!track.buffer && !track.loading){
      track.loading=true
      fetch(track.url).then(r=>r.arrayBuffer()).then(data=>ctx.decodeAudioData(data))
        .then(buffer=>{
          track.buffer=buffer
          track.loading=false
          syncMusic()
        }).catch(error=>{
          track.loading=false
          console.warn('Music',track.url,error)
          if(track===hangar){
            failed=true
            syncMusic()
          }
        })
    }
  }
  playing=!!menuNode && ctx.state==='running'
  updateButton()
}
export function enterGarage(){
  inGarage=true
  syncMusic()
}
export const soundButton=document.createElement('button')
soundButton.id='sound'
soundButton.title='音樂與音效開關 (M)'
soundButton.innerHTML=`<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9z"/>
  <g class="muted"><path d="M16 9.5l5 5M21 9.5l-5 5"/></g>
  <g class="loud"><path d="M16.5 8.5a5 5 0 0 1 0 7"/><path d="M19 6a8.5 8.5 0 0 1 0 12"/></g></svg><span class="label"></span><span class="state"></span>`
function volume(){
  syncMusic()
  if(ctx)master.gain.setTargetAtTime(muted||document.hidden?0:.62,ctx.currentTime,.015)
}
volume()
document.addEventListener('visibilitychange',volume)
function initAudio(){
  if(!ctx){
    ctx=new AudioContext()
    ctx.onstatechange=syncMusic
    master=ctx.createGain()
    master.connect(ctx.destination)
    master.gain.value=muted||document.hidden?0:.62
    for(const [file,url] of Object.entries(clips)){
      const name=file.split('/').pop()!.slice(0,-4)
      fetch(url).then(r=>r.arrayBuffer()).then(data=>ctx.decodeAudioData(data))
        .then(buffer=>{
          buffers.set(name,buffer)
          if(name==='turntable' && spinning)turntableSound(true)
        }).catch(err=>console.warn(file,err))
    }
  }
}
function unlock(){
  if(!window.AudioContext)return
  initAudio()
  if(ctx.state==='suspended' && !held)void ctx.resume()
}
// A paused replay freezes every race sound mid-way, commentary included; a click on the page must
// not wake it up.
let held=false
export function holdSound(on:boolean){
  held=on
  if(ctx)void (on?ctx.suspend():ctx.resume())
}
soundButton.onclick=()=>{
  unlock()
  muted=!muted && (!inGarage || playing)
  volume()
  play('ui_click',.25)
}
window.addEventListener('pointerdown',e=>{
  unlock()
  if(!soundButton.contains(e.target as Node))syncMusic()
},true)
window.addEventListener('keydown',e=>{
  unlock()
  if(e.code==='KeyM'&&!(e.target instanceof HTMLInputElement||e.target instanceof HTMLTextAreaElement)){
    if(!e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey)soundButton.click()
  }else if(!soundButton.contains(e.target as Node))syncMusic()
},true)
window.addEventListener('click',e=>{
  if(!soundButton.contains(e.target as Node))syncMusic()
  if(e.target instanceof Element && e.target.closest('button') && !soundButton.contains(e.target))play('ui_click',.2)
},true)

function source(name:string,level:number,loop=false){
  const buffer=buffers.get(name)
  if(!buffer)return
  const node=ctx.createBufferSource(), gain=ctx.createGain()
  node.buffer=buffer
  node.loop=loop
  gain.gain.value=level
  node.connect(gain).connect(master)
  node.start()
  return {node,gain}
}
let spinning=false
let motor:ReturnType<typeof source>
export function turntableSound(on:boolean){
  spinning=on
  if(on && !motor){
    motor=source('turntable',0,true)
    motor?.gain.gain.setTargetAtTime(.22,ctx.currentTime,.08)
  }else if(!on && motor){
    motor.gain.gain.setTargetAtTime(0,ctx.currentTime,.035)
    motor.node.stop(ctx.currentTime+.2)
    motor=undefined
  }
}
function play(name:string,level:number){
  if(!muted && !document.hidden)source(name,level)
}
const loops=new Map<string,NonNullable<ReturnType<typeof source>>>()
function mix(name:string,level:number,rate=1){
  const track=loops.get(name)??source(name,0,true)
  if(!track)return
  loops.set(name,track)
  track.gain.gain.setTargetAtTime(level,ctx.currentTime,.06)
  track.node.playbackRate.setTargetAtTime(rate,ctx.currentTime,.09)
}

let previous:Pick<Race['cars'][number],'d'|'size'|'hits'|'walls'|'boost'|'time'|'growth'|'rocket'>[]=[]
let lastPass=0
let count=4
// Whole seconds left to finish a chaos race. Undefined right after a jump in a replay.
let finishing:number|undefined=0
// Where the event of the die stood last frame. Undefined right after a jump in a replay.
let fateStage:string|undefined=''
// Two sour notes, three times: an angry driver on the horn.
function honk(level:number){
  if(muted || document.hidden || ctx?.state!=='running')return
  for(let n=0;n<3;n++)for(const pitch of [349,440]){
    const horn=ctx.createOscillator(),gain=ctx.createGain(),at=ctx.currentTime+n*.5
    horn.type='square'
    horn.frequency.value=pitch
    gain.gain.setValueAtTime(0,at)
    gain.gain.linearRampToValueAtTime(.05*level,at+.02)
    gain.gain.setValueAtTime(.05*level,at+.3)
    gain.gain.linearRampToValueAtTime(0,at+.35)
    horn.connect(gain).connect(master)
    horn.start(at)
    horn.stop(at+.36)
  }
}
function fateSound(race:Race){
  const {fate}=race,age=fateAge(race)
  const stage=!fate?'':age<fateRules.named-.5?`roll${Math.floor(age*6)}`:age<fateRules.named?'face':age<fateRules.acts?'named'
    :fate.verdict||(spikesUp(race)?'up':'act')
  if(stage===fateStage)return
  const before=fateStage
  fateStage=stage
  if(before===undefined || !fate)return
  if(stage.startsWith('roll'))play('ui_click',.35)
  else if(stage==='named')play('final_lap',.42)
  else if(stage==='act' && fate.id==='back')honk(1)
  else if(stage==='act' && fate.id==='swap')play('overtake_whoosh',.7)
  else if(stage==='denied')play('collision_heavy',.8)
  else if(stage==='upheld')play('lap_complete',.5)
  else if(stage==='up')play('collision_light',.6)
}
export function beginSound(){
  fateStage=''
  finishing=0
  inGarage=false
  syncMusic()
  menu.offset=0
  count=4
  lastPass=0
  previous=[]
}
// home is the car whose laps and finish are announced.
export function raceSound(race:Race,id:number,overview:boolean,remaining:number,home=0){
  if(remaining!==count){
    count=remaining
    play(count?'countdown':'race_start',.44)
  }
  const left=Math.ceil(race.finishLeft??0)
  if(finishing!==undefined && left!==finishing && left>0 && left<=5)play('countdown',.44)
  finishing=left
  fateSound(race)
  const car=race.cars[id]
  const speed=Math.min(1,car.v/50)
  const level=overview ? .42 : 1
  mix('engine_idle',count ? .3 : 0)
  mix('engine_running',count||isFinite(car.time)?0:level*(.15+.14*speed),.65+speed*1.1)
  mix('wind_speed',level*.26*speed**2)
  mix('slipstream',level*.24*car.draft)
  mix('tire_skid',car.skidding?level*.48:car.drifting?level*.32:car.curve && car.acceleration<-5?level*.19:0,.8+speed*.4)
  const old=previous[id]
  if(old){
    if(car.model==='growth' && old.growth<1 && car.growth===1 && !muted && !document.hidden && ctx?.state==='running'){
      const now=ctx.currentTime
      for(const pitch of [370,466,554]){
        const whistle=ctx.createOscillator(),volume=ctx.createGain()
        whistle.frequency.setValueAtTime(pitch*.91,now)
        whistle.frequency.linearRampToValueAtTime(pitch,now+.09)
        volume.gain.setValueAtTime(0,now)
        volume.gain.linearRampToValueAtTime(.06*level,now+.08)
        volume.gain.exponentialRampToValueAtTime(.001,now+.88)
        whistle.connect(volume).connect(master)
        whistle.start(now)
        whistle.stop(now+.9)
      }
    }
    if(car.walls>old.walls)play('collision_heavy',.65*level)
    if(car.hits>old.hits)play(car.rearImpact||race.chaos?'collision_heavy':'collision_light',(race.chaos?Math.min(.95,.4+.025*car.toss):.55)*level)
    if(car.rocket>old.rocket)play('turbo_boost',.7*level)
    if(car.boost&&!old.boost)play('turbo_boost',.42*level)
    const passed=race.cars.some(c=>c!==car && (old.d-previous[c.id].d)*(car.d-c.d)<0)
    if(passed && race.tick-lastPass>90){
      play('overtake_whoosh',.38*level)
      lastPass=race.tick
    }
    const lap=Math.floor(race.cars[home].d/(race.trackLength??length))
    if(isFinite(race.cars[home].time) && !isFinite(previous[home].time))play('finish',.48)
    else if(lap>Math.floor(previous[home].d/(race.trackLength??length)))
      play(lap===race.laps-1?'final_lap':'lap_complete',.48)
  }
  if(!muted && !document.hidden && race.cars.some((c,i)=>c.size<previous[i]?.size)){
    const hiss=source('wind_speed',.42)
    if(hiss){
      hiss.node.playbackRate.value=3
      hiss.gain.gain.exponentialRampToValueAtTime(.001,ctx.currentTime+.45)
      hiss.node.stop(ctx.currentTime+.46)
    }
  }
  previous=race.cars.map(({d,size,hits,walls,boost,time,growth,rocket})=>({d,size,hits,walls,boost,time,growth,rocket}))
  if(race.done)stopRaceSound()
}
// The replay jumped: forget the last frame so the jump itself is not heard as crashes and passes, and
// take the countdown where it now stands so it does not beep.
export function seekSound(remaining:number){
  finishing=undefined
  fateStage=undefined
  previous=[]
  count=remaining
  lastPass=-Infinity
}
export function stopRaceSound(){
  for(const {node,gain} of loops.values()){
    gain.gain.setTargetAtTime(0,ctx.currentTime,.025)
    node.stop(ctx.currentTime+.15)
  }
  loops.clear()
}

// Commentary voice: decoded on the race's AudioContext so it follows the sound switch.
export async function loadVoice(url:string){
  unlock()
  if(!ctx)return undefined
  const data=await (await fetch(url)).arrayBuffer()
  return ctx.decodeAudioData(data)
}
// Staff chatter: like a commentary line, but it can be stopped early (seconds), and says when it ends.
export function playClip(buffer:AudioBuffer,seconds=buffer.duration){
  let end=()=>{}
  const done=new Promise<void>(resolve=>end=resolve)
  if(!ctx){
    end()
    return {stop(){},done}
  }
  const node=ctx.createBufferSource(), gain=ctx.createGain()
  node.buffer=buffer
  gain.gain.value=1.3
  node.connect(gain).connect(master)
  node.onended=()=>end()
  node.start(0,0,Math.max(0,Math.min(seconds,buffer.duration)))
  return {stop(){try{node.stop()}catch{};end()},done}
}
// The mic cut off mid-word: a click and a short burst of static, made here rather than recorded.
export function playCut(){
  if(!ctx)return
  const length=Math.round(ctx.sampleRate*.12), buffer=ctx.createBuffer(1,length,ctx.sampleRate), data=buffer.getChannelData(0)
  for(let i=0;i<length;i++)data[i]=(i<ctx.sampleRate*.004?1:(Math.random()*2-1)*.35)*(1-i/length)
  const node=ctx.createBufferSource(), gain=ctx.createGain()
  node.buffer=buffer
  gain.gain.value=.5
  node.connect(gain).connect(master)
  node.start()
}
export function playVoice(buffer:AudioBuffer,offset=0){
  if(!ctx || offset>=buffer.duration)return ()=>{}
  const node=ctx.createBufferSource(), gain=ctx.createGain()
  node.buffer=buffer
  gain.gain.value=1.3
  node.connect(gain).connect(master)
  node.start(0,offset)
  return ()=>{try{node.stop()}catch{}}
}
