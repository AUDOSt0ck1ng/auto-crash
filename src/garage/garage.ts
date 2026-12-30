import {cityIds,cityTracks,type TrackId} from '../game/cityTracks'
import {currentTrack} from '../game/track'
import {Race,draw,solo,equipmentSeed,hz,straight,laps as defaultLaps,maxLaps,maxCars} from '../game/race'
import type {CarConfig} from '../game/vehicles'
import {changedTuning,chaosCars,chaosConfig,chaosTracks,rollCount} from '../game/chaos'
import {dealDriving} from '../game/driving'
import {loadTuning,settingsPanel} from './chaosSettings.ts'
import {colors,applyPaint,loadTrack} from '../rendering/scene'
import {playerLook} from './paintEditor'
import {modelIds} from '../game/modelIds'
import {modelCatalog} from './looks'
import {rollPart} from '../game/vehicles'
import {main,ui,closeMenu,onPhone,teamColors} from '../ui/chrome'
import {openDialog} from '../ui/dialog'
import {moveSeat,names,soloLineup,teamNames} from '../game/lineup'
import {rememberedStory} from './carStory'
import type {StartRace} from '../game/raceController'
import {openCommunity} from './community'
import {casterMenu,casterDialog} from '../commentary/casterDialog'
import {historyDialog} from '../history/historyDialog'

import {openHangar,replayHangarTour} from './hangar'
import {garageTour,phoneGarageTour} from './tours'
import {playTour,seen} from '../ui/tour'
import {partCards,partText} from './partCards'
import {noSkillBonus} from './partCompare'
import {carNumbers,drivingName,drivingOptions,modelNameHtml,readDriving,raceInfoHtml,readyPage,rideMoreHtml,rosterHead,seatGroup,seatHtml,showPicks,skillOptions} from './readyScreen'
import {showFit} from './fitPanel'
import {showDraw} from './drawDialog'
import {playWithFriends} from '../room/session'
import type {RoomCar,Settings} from '../room/protocol'

const seed=()=>crypto.getRandomValues(new Uint32Array(1))[0]
const carModels:CarConfig['model'][]=['standard','standard','duck','standard']
let carCount=maxCars,lapCount=defaultLaps
let track:TrackId|undefined
// Chaos mode keeps a lap count for each circuit.
let chaos=false
let raceLaps:number=defaultLaps
// The team we drive for in chaos mode: the blue one has the first four cars, the red one the rest.
let team:0|1=0
const mySeat=()=>chaos?team*chaosCars/2:0
const chaosLaps:Partial<Record<TrackId|'forest',number>>={}
const usualLaps=()=>chaosTracks[track??'forest'].laps
function setLaps(laps:number){
  lapCount=laps
  if(chaos)chaosLaps[track??'forest']=laps
  else raceLaps=laps
}
let tuning=loadTuning()
export let trackPreview:TrackId|undefined
const skills:CarConfig['skill'][]=['warp']
const choices=[undefined,'warp','dash'] as const
// Ours, and what the computer's cars were told. Those without an entry draw one per race.
let driving:CarConfig['driving']
const rivalDriving:(''|'aggressive'|'safe'|undefined)[]=[]
function configured(seed:number,part:number){
  if(chaos){
    const config=chaosConfig(seed,lapCount,{model:carModels[0],part}),changed=changedTuning(tuning)
    if(changed)config.chaos=changed
    if(track)config.track=track
    dealDriving(config,i=>i?undefined:driving??'')
    return config
  }
  const config=solo(seed,part,carCount,lapCount)
  if(track)config.track=track
  config.cars.forEach((car,i)=>{
    car.model=carModels[i]
    car.skill=skills[i]
  })
  dealDriving(config,i=>i?rivalDriving[i]:driving??'')
  return config
}
// What a room takes over when a game with friends starts from here, and the car it gives back.
export function chosen():{car:RoomCar,settings:Settings}{
  const [skill]=skills,changed=chaos?changedTuning(tuning):undefined
  return {car:{model:carModels[0],...skill?{skill}:{},...driving?{driving}:{}},
    settings:{mode:chaos?'chaos':'race',track:track??'forest',laps:lapCount,cars:carCount,...changed?{chaos:changed}:{}}}
}
export function keepCar({model,skill,driving:style}:RoomCar){
  carModels[0]=model
  driving=style
  skills[0]=skill
}
let race:Race
// The part offer on screen and the picked card.
let offer:{seed:number,offers:readonly number[],pick?:number}|undefined
let numbers:ReturnType<typeof carNumbers>|undefined
const skillNames={warp:'亞空間跳躍',dash:'暴走衝鋒'}
// A click on a computer's car sets what it drives.
function rivalDialog(i:number){
  const dialog=openDialog('person','電腦車手',`<strong>${names[i]}</strong>
    <label>車款<select class="model">${modelIds.map(key=>`<option value="${key}">${modelCatalog[key].spec.name}</option>`).join('')}</select></label>
    <label>奇蹟技能<select class="ability">${skillOptions}</select></label>
    <label>駕駛策略<select class="driving"><option value="random">隨機</option>${drivingOptions}</select></label>
    <button class="go">完成</button>`)
  const [model,skill,style]=dialog.querySelectorAll('select')
  model.value=carModels[i]
  skill.value=skills[i]??''
  style.value=rivalDriving[i]??'random'
  model.onchange=()=>{
    carModels[i]=modelIds[model.selectedIndex]
    updateGrid()
  }
  skill.onchange=()=>{
    skills[i]=choices[skill.selectedIndex]
    updateGrid()
  }
  style.onchange=()=>{
    rivalDriving[i]=style.value==='random'?undefined:readDriving(style.value)??''
    updateGrid()
  }
  dialog.querySelector('button')!.onclick=()=>dialog.close()
}
function showRoster(){
  const seat=(i:number)=>{
    const name=modelCatalog[carModels[i]].spec.name
    if(!i)return seatHtml({color:colors[0],name:names[mySeat()],note:[chaos?teamNames[team]:'',name,drivingName(driving)].filter(Boolean).join('・'),state:'',own:true})
    return seatHtml({color:colors[i],name:names[i],note:[name,skills[i]?skillNames[skills[i]]:'無技能',rivalDriving[i]===undefined?'隨機策略':drivingName(rivalDriving[i]||undefined)].filter(Boolean).join('・'),state:'<span class="state">電腦</span>',
      computer:true,click:'選車款、技能和策略',data:`data-rival="${i}"`})
  }
  // Chaos mode deals the teams and the other cars at the draw.
  const roster=main.querySelector('.roster')!
  roster.className='roster field'
  roster.innerHTML=rosterHead+seatGroup('上場',chaos?
    seat(0)+seatHtml({color:'var(--muted)',name:`其餘 ${chaosCars-1} 台`,note:'車款與策略開賽時抽籤決定',state:'<span class="state">電腦</span>',computer:true}):
    Array.from({length:carCount},(_,i)=>seat(i)).join(''))
}
function openGarageHangar(){
  openHangar(carModels[0],model=>{
    carModels[0]=model
    updateGrid()
    updateParts()
  },true)
}
function updateGrid(){
  applyPaint(0,playerLook(carModels[0]))
  race.cars.forEach(c=>{c.model=carModels[c.id]})
  main.querySelector('#modelName')!.innerHTML=modelNameHtml(carModels[0],colors[0])
  const more=main.querySelector<HTMLElement>('.rideMore')!
  if(more.dataset.chaos!==String(chaos)){
    more.dataset.chaos=String(chaos)
    more.innerHTML=rideMoreHtml(!chaos)
    more.querySelector<HTMLButtonElement>('#paint')!.onclick=openGarageHangar
  }
  const style=more.querySelector<HTMLSelectElement>('#driving')!
  style.onchange=()=>{
    driving=readDriving(style.value)
    updateGrid()
  }
  const skill=more.querySelector<HTMLSelectElement>('#skill')
  if(skill){
    skill.onchange=()=>{
      skills[0]=choices[skill.selectedIndex]
      updateGrid()
    }
  }
  showPicks({skill:skills[0],driving})
  main.querySelector('.raceInfo')!.innerHTML=raceInfoHtml({track:track?cityTracks[track].name:currentTrack.name,chaos,cars:carCount,laps:lapCount,
    custom:chaos && !!changedTuning(tuning),editable:true})
  main.querySelector<HTMLButtonElement>('#editRace')!.onclick=()=>main.querySelector<HTMLDialogElement>('dialog.soloSettings')!.showModal()
  showRoster()
  showChaos()
  main.querySelectorAll('#gridSize button').forEach((button,i)=>{
    button.setAttribute('aria-pressed',String(i+1===carCount))
  })
  numbers?.draw()
  drawFit()
}
function drawFit(){
  if(offer)showFit({place:{track:track??'forest',laps:lapCount},name:track?cityTracks[track].name:currentTrack.name,
    model:carModels[0],offers:offer.offers,pick:pickModel})
}
// Parts of the garage that differ between racing and chaos mode.
function showChaos(){
  for(const selector of ['#gridSize','.rivals'])main.querySelector<HTMLElement>(selector)!.hidden=chaos
  for(const selector of ['.teamPick','.chaosNote','.advanced'])main.querySelector<HTMLElement>(selector)!.hidden=!chaos
  const circuit=track??'forest',seconds=lapCount*chaosTracks[circuit].seconds,rolls=rollCount(lapCount,tuning.every,circuit)
  main.querySelector('.lapTime')!.textContent=chaos?`約 ${Math.floor(seconds/60)?Math.floor(seconds/60)+' 分 ':''}${seconds%60?seconds%60+' 秒':''}`.trim()+`・約擲 ${rolls} 次骰子`:''
  const hint=main.querySelector<HTMLElement>('.lapHint')!
  hint.hidden=!chaos||lapCount>=usualLaps()||rolls>=3
  hint.querySelector('span')!.textContent=`圈數多一點才好玩，建議 ${usualLaps()} 圈以上`
  hint.querySelector('button')!.textContent=`改成 ${usualLaps()} 圈`
  for(const button of main.querySelectorAll<HTMLButtonElement>('[data-team]'))
    button.setAttribute('aria-pressed',String(team===Number(button.dataset.team)))
  for(const button of main.querySelectorAll<HTMLButtonElement>('[data-mode]'))
    button.setAttribute('aria-pressed',String(chaos===(button.dataset.mode==='chaos')))
}
// Parts give each model its own numbers, so the offered cards follow the chosen car.
let updateParts=()=>{}
export const switchModel=(step:number)=>pickModel(modelIds[(modelIds.indexOf(carModels[0])+step+modelIds.length)%modelIds.length])
function pickModel(model:CarConfig['model']){
  carModels[0]=model
  updateGrid()
  updateParts()
}
// Keep the pack in view while each driver changes pace within its own lane.
let cruiseTime=0
const phases=Array.from({length:maxCars},()=>Math.random()*2*Math.PI)
export function cruise(dt:number,race:Race,preview?:TrackId){
  cruiseTime+=Math.min(dt,.1)
  race.tick=Math.floor(cruiseTime*hz)
  for(const c of race.cars){
    const rate=.65+.09*c.id
    const phase=cruiseTime*rate+phases[c.id]
    c.d=(preview?cityTracks[preview].cruise:straight)+18*cruiseTime+4*Math.sin(phase)
    c.v=18+4*rate*Math.cos(phase)
    c.vx=.24*Math.cos(phase*.8)
    c.x=c.aim+.3/rate*Math.sin(phase*.8)
  }
}
const tourGarage=()=>playTour('garage',onPhone()?phoneGarageTour:garageTour)
export function showGarage(preview:Race,start:StartRace,previewCamera:()=>void){
  race=preview
  cruise(0,race,trackPreview)
  numbers=offer=undefined
  readyPage({
    bar:`<button id="friends" aria-haspopup="dialog">${ui.friends}<span><span class="wideOnly">和朋友</span>一起玩</span></button>`,
    settings:`<div class="toggleRow broadcast"><small>實況轉播</small><button id="casterOpen" class="rowTool" aria-haspopup="dialog" aria-label="實況轉播設定" title="實況轉播設定">${ui.gear}</button><button id="casterToggle" aria-pressed="false" aria-label="實況轉播開關">關</button></div>`,
    tools:`<button id="community" aria-haspopup="dialog">${ui.friends}社群與匯入</button><button id="preview">${ui.camera}預覽鏡頭</button><button id="tour" aria-haspopup="dialog">${ui.eye}導覽</button>`,
    model:switchModel,records:()=>historyDialog(start),grid:()=>false
  })
  main.querySelector('.label strong')!.innerHTML='<span class="wideOnly">改你的車</span><span class="phoneOnly">零件三選一</span>'
  main.querySelector('#refresh')!.innerHTML=ui.refresh+'<span><span class="wideOnly">免費</span>刷新</span>'
  main.insertAdjacentHTML('beforeend',`<dialog class="soloSettings" aria-labelledby="teamTitle">
  <strong id="teamTitle">比賽設定</strong>
  <div class="trackChoices" role="group" aria-label="選擇模式">
    <span>${ui.go}模式</span>
    <button data-mode="race">競速</button>
    <button data-mode="chaos">惡搞<small>4v4 碰碰車</small></button>
  </div>
  <div class="trackChoices teamPick" role="group" aria-label="選擇隊伍" hidden>
    <span>${ui.friends}隊伍</span>
    ${teamNames.map((name,i)=>`<button data-team="${i}"><i style="background:${teamColors[i]}"></i>${name}</button>`).join('')}
  </div>
  <div class="trackChoices circuits" role="group" aria-label="選擇賽道">
    <span>${ui.pin}賽道</span>
    <button data-track="forest">${currentTrack.name}<small>${Math.round(currentTrack.length)} m</small></button>
    ${cityIds.map(id=>`<button data-track="${id}">${cityTracks[id].name}<small>${Math.round(cityTracks[id].course.length)} m</small></button>`).join('')}
  </div>
  <div id="gridSize" role="group" aria-label="參賽總車數（含玩家）">
    <small>參賽車數（含你）</small>
    ${Array.from({length:maxCars},(_,i)=>`<button>${i+1}</button>`).join('')}
  </div>
  <label class="lapSetting">比賽圈數
    <span><small class="lapTime"></small> <input id="lapCount" type="text" inputmode="numeric" maxlength="3" aria-label="比賽圈數"> 圈</span>
  </label>
  <p class="lapHint" role="status" hidden><span></span> <button></button></p>
  <p class="chaosNote" hidden>${chaosCars} 台 · 4v4，隊友與對手隨機</p>
  <details class="advanced" hidden></details>
  <div class="rivals"><p class="rivalNote">點名單上的電腦車，可以個別指定</p>
    <button id="shuffleCars" title="隨機分配每台車的車款與技能，電腦車的策略也改回隨機">${ui.refresh}隨機車款與技能</button>
  </div>
  <button id="done" class="go">完成</button></dialog>
  <dialog class="notice" aria-labelledby="noticeText"><strong id="noticeText"></strong>
  <button class="go">好啦</button></dialog>`)
  const go=main.querySelector<HTMLButtonElement>('.actions .go')!
  const dialog=main.querySelector<HTMLDialogElement>('dialog.soloSettings')!
  const noticeBox=main.querySelector<HTMLDialogElement>('dialog.notice')!
  noticeBox.querySelector('button')!.onclick=()=>noticeBox.close()
  const notice=(text:string)=>{
    noticeBox.querySelector('#noticeText')!.textContent=text
    noticeBox.showModal()
  }
  const picker=dialog.querySelector<HTMLInputElement>('#lapCount')!
  settingsPanel(dialog.querySelector('.advanced')!,tuning,next=>{
    tuning=next
    updateGrid()
  })
  const trackButtons=main.querySelectorAll<HTMLButtonElement>('[data-track]')
  const showLaps=()=>{picker.value=String(lapCount)}
  const selectTrack=()=>{
    lapCount=chaos?chaosLaps[track??'forest']??usualLaps():raceLaps
    for(const button of trackButtons){
      button.setAttribute('aria-pressed',String((track??'forest')===button.dataset.track))
    }
    showLaps()
    trackPreview=undefined
    const chosen=track
    if(chosen)void loadTrack(chosen).then(()=>{if(track===chosen)trackPreview=chosen}).catch(()=>{
      if(track!==chosen||!dialog.isConnected)return
      track=undefined
      selectTrack()
      notice(`${cityTracks[chosen].name}載入失敗，請重新選擇賽道`)
    })
    updateGrid()
  }
  for(const button of trackButtons)button.onclick=()=>{
    track=cityIds.find(id=>id===button.dataset.track)
    selectTrack()
  }
  selectTrack()
  picker.oninput=()=>{picker.value=picker.value.replace(/\D/g,'')}
  picker.onchange=()=>{
    const laps=Number(picker.value)
    if(laps>maxLaps)notice('跑到過勞?')
    else if(laps>=1)setLaps(laps)
    showLaps()
    updateGrid()
  }
  main.querySelector<HTMLButtonElement>('.lapHint button')!.onclick=()=>{
    setLaps(usualLaps())
    showLaps()
    updateGrid()
    picker.focus()
  }
  for(const button of main.querySelectorAll<HTMLButtonElement>('[data-mode]'))button.onclick=()=>{
    const next=button.dataset.mode==='chaos'
    if(next===chaos)return
    chaos=next
    selectTrack()
  }
  for(const button of main.querySelectorAll<HTMLButtonElement>('[data-team]'))button.onclick=()=>{
    team=button.dataset.team==='1'?1:0
    updateGrid()
  }
  main.querySelector<HTMLButtonElement>('#community')!.onclick=()=>{
    closeMenu()
    openCommunity()
  }
  main.querySelector<HTMLButtonElement>('#tour')!.onclick=()=>{
    closeMenu()
    // The hangar borrows this menu.
    if(!replayHangarTour())tourGarage()
  }
  casterMenu()
  main.querySelector<HTMLButtonElement>('#casterOpen')!.onclick=()=>{
    closeMenu()
    casterDialog()
  }
  main.querySelector<HTMLButtonElement>('#done')!.onclick=()=>dialog.close()
  main.querySelector<HTMLButtonElement>('#shuffleCars')!.onclick=()=>{
    const any=<T,>(list:readonly T[])=>list[Math.floor(Math.random()*list.length)]
    for(let i=0;i<carCount;i++){
      carModels[i]=any(modelIds)
      skills[i]=any(choices)
    }
    rivalDriving.length=0
    updateGrid()
  }
  main.querySelectorAll<HTMLButtonElement>('#gridSize button').forEach((button,i)=>{
    button.onclick=()=>{
      carCount=i+1
      updateGrid()
    }
  })
  main.querySelector<HTMLButtonElement>('#friends')!.onclick=()=>playWithFriends()
  main.querySelector<HTMLElement>('.roster')!.onclick=e=>{
    const seat=(e.target as Element).closest<HTMLElement>('[data-rival]')
    if(seat)rivalDialog(Number(seat.dataset.rival))
  }
  const cards=main.querySelector('.cards')!
  function refresh(){
    go.disabled=true
    go.innerHTML='<span>先選一個零件</span>'
    const raceSeed=seed()
    const offers=draw(seed()),roll=(index:number)=>rollPart(index,equipmentSeed(raceSeed,0),carModels[0])
    const now=offer={seed:raceSeed,offers,pick:undefined as number|undefined}
    numbers?.forget()
    updateParts=()=>offers.forEach((index,slot)=>{
      cards.children[slot].querySelector('.partText')!.firstElementChild!.outerHTML=partText(roll(index))
    })
    // Seed 19 includes a three-digit acceleration bonus and a two-digit cornering penalty.
    cards.replaceChildren(...partCards(offers,roll,i=>rollPart(i,19),(slot,button)=>{
      cards.querySelector('.selected')?.classList.remove('selected')
      button.classList.add('selected')
      now.pick=slot
      numbers?.draw()
      go.disabled=false
      go.innerHTML=`<span>開始比賽${ui.go}</span>`
      go.onclick=async()=>{
        const config=configured(raceSeed,offers[slot])
        // Development only: ?players fills the race with made-up people, to see it as a room would.
        const fake=import.meta.env.DEV?new URLSearchParams(location.search).get('players'):null
        if(import.meta.env.DEV && fake!==null){
          const {fakeRoom}=await import('../dev/fakeRoom')
          const room=fakeRoom(config,fake)
          return showDraw(room.config,start,room.lineup)
        }
        const seat=mySeat()
        if(!seat)return showDraw(config,start)
        const paint=playerLook(carModels[0])
        showDraw(moveSeat(config,seat),start,soloLineup(paint,rememberedStory(paint),seat))
      }
    },(via,slot)=>numbers?.preview(via,slot)))
    numbers?.draw()
    drawFit()
  }
  main.querySelector<HTMLButtonElement>('#refresh')!.onclick=refresh
  main.querySelector<HTMLButtonElement>('#preview')!.onclick=()=>{
    closeMenu()
    previewCamera()
  }
  refresh()
  numbers=carNumbers(slot=>{
    const config=configured(offer!.seed,offer!.offers[slot??0])
    return {car:config.cars[0],noSkill:noSkillBonus(config)}
  },()=>offer!.pick)
  updateGrid()
  if(!seen('garage'))tourGarage()
}
