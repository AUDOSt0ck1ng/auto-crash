import {cityIds,cityTracks,type TrackId} from '../game/cityTracks'
import {currentTrack} from '../game/track'
import {Race,draw,solo,equipmentSeed,hz,straight,laps as defaultLaps,maxLaps,maxCars} from '../game/race'
import {duckDashRegen} from '../game/race'
import type {CarConfig} from '../game/vehicles'
import {changedTuning,chaosCars,chaosConfig,chaosTracks,rollCount} from '../game/chaos'
import {loadTuning,settingsPanel} from './chaosSettings.ts'
import {colors,applyPaint,loadTrack} from '../rendering/scene'
import {playerLook,playerSkin,setPlayerSkin} from './paintEditor'
import {modelIds} from '../game/modelIds'
import {formatLoss,modelCatalog,skinsFor} from './looks'
import {rollPart,growthRules} from '../game/vehicles'
import {soundButton} from '../audio/sound'
import {themes,theme,setTheme,type Theme} from '../ui/theme'
import {speedBlurRow,wireSpeedBlur} from '../ui/speedBlur'
import {debugRow,wireDebug} from '../ui/debugSetting'
import {impactFx,setImpactFx} from '../ui/impactSetting'
import {main,ui,closeMenu,toggleMenu} from '../ui/chrome'
import {names} from '../game/lineup'
import type {StartRace} from '../game/raceController'
import {casterMenu,casterDialog} from '../commentary/casterDialog'
import {historyDialog} from '../history/historyDialog'

import {openHangar,replayHangarTour} from './hangar'
import {garageTour} from './tours'
import {playTour,seen} from '../ui/tour'
import {partCards,partText} from './partCards'
import {compareCar,comparisonHtml,noSkillBonus} from './partCompare'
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
function configured(seed:number,part:number){
  if(chaos){
    const config=chaosConfig(seed,lapCount,{model:carModels[0],part}),changed=changedTuning(tuning)
    if(changed)config.chaos=changed
    if(track)config.track=track
    return config
  }
  const config=solo(seed,part,carCount,lapCount)
  if(track)config.track=track
  config.cars.forEach((car,i)=>{
    car.model=carModels[i]
    car.skill=skills[i]
  })
  return config
}
// What a room takes over when a game with friends starts from here, and the car it gives back.
export function chosen():{car:RoomCar,settings:Settings}{
  const [skill]=skills,changed=chaos?changedTuning(tuning):undefined
  return {car:{model:carModels[0],...skill?{skill}:{}},
    settings:{mode:chaos?'chaos':'race',track:track??'forest',laps:lapCount,cars:carCount,...changed?{chaos:changed}:{}}}
}
export function keepCar({model,skill}:RoomCar){
  carModels[0]=model
  skills[0]=skill
}
let race:Race
// The part offer on screen, and which card the comparison follows: hover, then focus, then the pick.
let offer:{seed:number,offers:readonly number[]}|undefined
const shown:{hover?:number,focus?:number,pick?:number}={}
function showCompare(){
  const box=main.querySelector<HTMLElement>('#partCompare')
  if(!box)return
  const slot=shown.hover??shown.focus??shown.pick
  const config=offer && slot!==undefined?configured(offer.seed,offer.offers[slot]):undefined
  box.hidden=!config
  box.innerHTML=config?comparisonHtml(compareCar(config.cars[0]),noSkillBonus(config)):''
}
function carPickers(){
  const picker=main.querySelector('#skills')!
  picker.replaceChildren(...names.slice(0,carCount).map((name,i)=>{
    const label=document.createElement('div')
    label.innerHTML=`<span><em style="background:${colors[i]}"></em>${name}${i?'':' (你)'}</span>
      <select class="model" aria-label="${name}的車款">
        ${modelIds.map(key=>`<option value="${key}">${modelCatalog[key].spec.name}</option>`).join('')}
      </select>
      <select class="ability" aria-label="${name}的技能">
        <option value="">無技能</option><option value="warp">亞空間跳躍</option><option value="dash">暴走衝鋒</option>
      </select>`
    const [model,select]=label.querySelectorAll('select')
    model.value=carModels[i]
    model.onchange=()=>{
      carModels[i]=modelIds[model.selectedIndex]
      updateGrid()
    }
    select.value=skills[i]??''
    select.onchange=()=>{
      skills[i]=choices[select.selectedIndex]
      showCompare()
    }
    return label
  }))
}
function updateGrid(){
  applyPaint(0,playerLook(carModels[0]))
  // Only skins of this model are offered; the picker hides while the model has none.
  const choices=skinsFor(carModels[0]),worn=playerSkin(carModels[0])
  const pick=main.querySelector<HTMLElement>('.skinPick')!,select=pick.querySelector('select')!
  pick.hidden=!choices.length
  select.replaceChildren(...choices.map(skin=>new Option(skin.name,skin.id)))
  select.value=worn
  const marker=main.querySelector<HTMLElement>('#skills em')
  if(marker)marker.style.background=colors[0]
  race.cars.forEach(c=>{c.model=carModels[c.id]})
  const place=track?cityTracks[track].name:currentTrack.name
  main.querySelector('#team')!.innerHTML=`<small>比賽設定</small><span>${chaos?'惡搞':'競速'} · ${place}<i class="sep"> · </i></span><span>${chaos?chaosCars:carCount} 台 · ${lapCount} 圈${chaos && changedTuning(tuning)?' · 自訂':''}</span>`
  showChaos()
  const {spec,ratios}=modelCatalog[carModels[0]]
  main.querySelector('#modelName')!.innerHTML=`<em style="background:${colors[0]}"></em><strong>${names[0]}</strong><small>${spec.name}</small>`
  const stat=(label:string,value:number,ratio:number)=>`<div class="stat"><small>${label}</small><span class="bar"><span style="width:${Math.round(ratio*100)}%"></span></span><span class="value">${value.toFixed(1)}</span></div>`
  main.querySelector('#modelStats')!.innerHTML=stat('極速',spec.top*3.6,ratios.top)+stat('彎速',spec.turn*3.6,ratios.turn)
  const num=(label:string,value:string)=>`<div><small>${label}</small><span class="value">${value}</span></div>`
  main.querySelector('#modelNums')!.innerHTML=num('極速',(spec.top*3.6).toFixed(1))+num('彎速',(spec.turn*3.6).toFixed(1))+
    num('變道損失',formatLoss(spec.lanePenalty))+num('側擦損失',formatLoss(spec.sideLoss))
  main.querySelector('#modelMore')!.innerHTML=`<small>速度單位 km/h</small>
    <small>變道損失 ${formatLoss(spec.lanePenalty)} · 側擦損失 ${formatLoss(spec.sideLoss)}</small>
    <small>馬力 ${spec.power} · 重量 ${spec.mass}${carModels[0]==='duck'?'（洩氣時降至 '+spec.mass*.7+'）· 氣飽飽：滿氣動力 +3%，85% 時 +2%，70% 時 +1%，55% 以下無加成且不能發動技能。暴走衝鋒每秒回充 '+duckDashRegen+' 點，衝刺不額外耗胎':''}${carModels[0]==='growth'?` · 長 ${growthRules.box.length} m、寬 ${growthRules.box.width} m · 依賽程進度提升極速、動力及抗撞能力`:''}${spec.awd?' · 四驅：不主動甩尾，較難打滑、恢復較快':''}</small>`
  main.querySelectorAll('#gridSize button').forEach((button,i)=>{
    button.setAttribute('aria-pressed',String(i+1===carCount))
  })
  showCompare()
}
// Parts of the garage that differ between racing and chaos mode.
function showChaos(){
  for(const selector of ['#gridSize','#shuffleCars','.columns','#skills'])main.querySelector<HTMLElement>(selector)!.hidden=chaos
  for(const selector of ['.chaosNote','.advanced'])main.querySelector<HTMLElement>(selector)!.hidden=!chaos
  const circuit=track??'forest',seconds=lapCount*chaosTracks[circuit].seconds,rolls=rollCount(lapCount,tuning.every,circuit)
  main.querySelector('.lapTime')!.textContent=chaos?`約 ${Math.floor(seconds/60)?Math.floor(seconds/60)+' 分 ':''}${seconds%60?seconds%60+' 秒':''}`.trim()+`・約擲 ${rolls} 次骰子`:''
  const hint=main.querySelector<HTMLElement>('.lapHint')!
  hint.hidden=!chaos||lapCount>=usualLaps()||rolls>=3
  hint.querySelector('span')!.textContent=`圈數多一點才好玩，建議 ${usualLaps()} 圈以上`
  hint.querySelector('button')!.textContent=`改成 ${usualLaps()} 圈`
  for(const button of main.querySelectorAll<HTMLButtonElement>('[data-mode]'))
    button.setAttribute('aria-pressed',String(chaos===(button.dataset.mode==='chaos')))
}
// Parts give each model its own numbers, so the offered cards follow the chosen car.
let updateParts=()=>{}
export function switchModel(step:number){
  carModels[0]=modelIds[(modelIds.indexOf(carModels[0])+step+modelIds.length)%modelIds.length]
  carPickers()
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
export function showGarage(preview:Race,start:StartRace,previewCamera:()=>void){
  race=preview
  cruise(0,race,trackPreview)
  main.innerHTML=`<div class="garage">
  <div class="topbar">
    <header class="brand"><i aria-hidden="true"></i><span class="title">AUTO CRASH</span><small>全自動肇事</small></header>
    <div class="menu">
      <button id="menuButton" aria-label="選單" aria-expanded="false" aria-controls="menuList">${ui.menu}</button>
      <div id="menuList" hidden>
        <section class="menuGroup" aria-labelledby="menuSettings"><small class="menuHead" id="menuSettings">設定</small>
          <div class="toggleRow" id="soundRow"><small>聲音</small></div>
          <div class="toggleRow impactToggle"><small>撞擊特效</small><button id="impactToggle" aria-pressed="${impactFx}" aria-label="撞擊特效開關">${impactFx?'開':'關'}</button></div>
          ${speedBlurRow()}
          <div class="toggleRow broadcast"><small>實況轉播</small><button id="casterOpen" class="rowTool" aria-haspopup="dialog" aria-label="實況轉播設定" title="實況轉播設定">${ui.gear}</button><button id="casterToggle" aria-pressed="false" aria-label="實況轉播開關">關</button></div>
          <div class="themes" role="group" aria-label="介面風格"><small>介面風格</small>
            <span class="segments">${themes.map(t=>`<button data-pick="${t.id}" aria-pressed="${t.id===theme}">${t.name}</button>`).join('')}</span>
          </div>
          ${debugRow()}
        </section>
        <section class="menuGroup" aria-labelledby="menuTools"><small class="menuHead" id="menuTools">功能</small>
          <button id="preview">${ui.camera}預覽鏡頭</button>
          <button id="records" aria-haspopup="dialog">${ui.clock}比賽紀錄</button>
          <button id="tour" aria-haspopup="dialog">${ui.eye}導覽</button>
          <button id="about" aria-haspopup="dialog">${ui.info}關於遊戲</button>
        </section>
      </div>
    </div>
  </div>
  <div class="dock">
    <div class="dockRow">
      <div id="carCard">
        <div class="carHead"><button aria-label="上一款車">${ui.prev}</button><div id="modelName" aria-live="polite"></div><button aria-label="下一款車">${ui.next}</button></div>
        <div id="modelStats"></div>
        <div id="modelNums"></div>
        <label class="skinPick" hidden>造型<select id="skin"></select></label>
        <details><summary>詳細數據</summary><div id="modelMore"></div></details>
        <button id="paint" aria-haspopup="dialog" title="格納庫">${ui.wrench}<span>格納庫</span></button>
      </div>
      <div id="partCompare" aria-live="polite" hidden></div>
    </div>
    <section class="tray"><div class="label"><strong>選擇一個零件</strong><button id="refresh">${ui.refresh}免費刷新</button></div>
    <div class="cards"></div>
    <div class="actions"><button id="team" aria-haspopup="dialog"></button>
    <button id="friends" aria-haspopup="dialog">${ui.friends}和朋友一起玩</button>
    <button class="go" disabled>開始比賽${ui.go}</button></div></section>
  </div></div>
  <dialog aria-labelledby="teamTitle">
  <strong id="teamTitle">比賽設定</strong>
  <div class="trackChoices" role="group" aria-label="選擇模式">
    <span>${ui.go}模式</span>
    <button data-mode="race">競速</button>
    <button data-mode="chaos">惡搞<small>4v4 碰碰車</small></button>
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
  <button id="shuffleCars" title="隨機分配每台車的車款與技能">${ui.refresh}隨機車款與技能</button>
  <div class="columns"><small>車輛</small><small>型號</small><small>奇蹟技能</small></div>
  <div id="skills" role="group" aria-label="各車款與技能"></div>
  <button id="done" class="go">完成</button></dialog>
  <dialog class="notice" aria-labelledby="noticeText"><strong id="noticeText"></strong>
  <button class="go">好啦</button></dialog>
  <dialog class="aboutGame" aria-labelledby="aboutTitle">
  <strong id="aboutTitle">AUTO CRASH 全自動肇事</strong>
  <p>選好車、裝上零件，接下來就交給 AI 自己開、自己撞，還有 AI 實況幫你轉播。</p>
  <p><a href="https://github.com/AUDOSt0ck1ng/auto-crash" target="_blank" rel="noopener noreferrer">https://github.com/AUDOSt0ck1ng/auto-crash</a></p>
  <p>喜歡的話幫忙點個 ⭐ Star！</p>
  <button class="go">關閉</button></dialog>`
  const go=main.querySelector<HTMLButtonElement>('.actions .go')!
  main.querySelector<HTMLButtonElement>('#paint')!.onclick=()=>openHangar(carModels[0],model=>{
    carModels[0]=model
    carPickers()
    updateGrid()
  },true)
  main.querySelector<HTMLSelectElement>('#skin')!.onchange=e=>{
    const value=(e.target as HTMLSelectElement).value
    setPlayerSkin(carModels[0],value)
    updateGrid()
  }
  const dialog=main.querySelector('dialog')!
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
  main.querySelector<HTMLButtonElement>('#records')!.onclick=()=>{
    closeMenu()
    historyDialog(start)
  }
  const aboutBox=main.querySelector<HTMLDialogElement>('dialog.aboutGame')!
  aboutBox.querySelector('button')!.onclick=()=>aboutBox.close()
  main.querySelector<HTMLButtonElement>('#about')!.onclick=()=>{
    closeMenu()
    aboutBox.showModal()
  }
  main.querySelector<HTMLButtonElement>('#tour')!.onclick=()=>{
    closeMenu()
    // The hangar borrows this menu.
    if(!replayHangarTour())playTour('garage',garageTour)
  }
  main.querySelector<HTMLButtonElement>('#menuButton')!.onclick=()=>toggleMenu()
  casterMenu()
  main.querySelector<HTMLButtonElement>('#casterOpen')!.onclick=()=>{
    closeMenu()
    casterDialog()
  }
  wireSpeedBlur(main)
  wireDebug(main)
  main.querySelectorAll<HTMLButtonElement>('.themes button').forEach(button=>{
    button.onclick=()=>{
      setTheme(button.dataset.pick as Theme)
      main.querySelectorAll('.themes button').forEach(b=>b.setAttribute('aria-pressed',String(b===button)))
    }
  })
  main.querySelector<HTMLButtonElement>('#impactToggle')!.onclick=e=>{
    const button=e.currentTarget as HTMLButtonElement
    setImpactFx(!impactFx)
    button.setAttribute('aria-pressed',String(impactFx))
    button.textContent=impactFx?'開':'關'
  }
  main.querySelector<HTMLButtonElement>('#team')!.onclick=()=>dialog.showModal()
  main.querySelector<HTMLButtonElement>('#done')!.onclick=()=>dialog.close()
  main.querySelector<HTMLButtonElement>('#shuffleCars')!.onclick=()=>{
    const any=<T,>(list:readonly T[])=>list[Math.floor(Math.random()*list.length)]
    for(let i=0;i<carCount;i++){
      carModels[i]=any(modelIds)
      skills[i]=any(choices)
    }
    carPickers()
    updateGrid()
  }
  main.querySelectorAll<HTMLButtonElement>('#gridSize button').forEach((button,i)=>{
    button.onclick=()=>{
      carCount=i+1
      carPickers()
      updateGrid()
    }
  })
  main.querySelectorAll<HTMLButtonElement>('.carHead button').forEach((button,i)=>{
    button.onclick=()=>switchModel(i?1:-1)
  })
  main.querySelector<HTMLButtonElement>('#friends')!.onclick=()=>playWithFriends()
  switchModel(0)
  const cards=main.querySelector('.cards')!
  function refresh(){
    go.disabled=true
    const raceSeed=seed()
    const offers=draw(seed()),roll=(index:number)=>rollPart(index,equipmentSeed(raceSeed,0),carModels[0])
    offer={seed:raceSeed,offers}
    delete shown.hover
    delete shown.focus
    delete shown.pick
    updateParts=()=>offers.forEach((index,slot)=>{
      cards.children[slot].querySelector('.partText')!.firstElementChild!.outerHTML=partText(roll(index))
    })
    // Seed 19 includes a three-digit acceleration bonus and a two-digit cornering penalty.
    cards.replaceChildren(...partCards(offers,roll,i=>rollPart(i,19),(slot,button)=>{
      cards.querySelector('.selected')?.classList.remove('selected')
      button.classList.add('selected')
      shown.pick=slot
      showCompare()
      go.disabled=false
      go.onclick=async()=>{
        const config=configured(raceSeed,offers[slot])
        // Development only: ?players fills the race with made-up people, to see it as a room would.
        const seat=import.meta.env.DEV?new URLSearchParams(location.search).get('players'):null
        if(import.meta.env.DEV && seat!==null){
          const {fakeRoom}=await import('../dev/fakeRoom')
          const room=fakeRoom(config,seat)
          return showDraw(room.config,start,room.lineup)
        }
        showDraw(config,start)
      }
    },(via,slot)=>{
      shown[via]=slot
      showCompare()
    }))
    showCompare()
  }
  main.querySelector<HTMLButtonElement>('#refresh')!.onclick=refresh
  main.querySelector('#soundRow')!.append(soundButton)
  main.querySelector<HTMLButtonElement>('#preview')!.onclick=()=>{
    closeMenu()
    previewCamera()
  }
  refresh()
  if(!seen('garage'))playTour('garage',garageTour)
}
