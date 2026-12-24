import {cityIds,cityTracks,type TrackId} from '../game/cityTracks'
import {currentTrack} from '../game/track'
import {Race,draw,solo,equipmentSeed,hz,straight,laps as defaultLaps,maxLaps,maxCars} from '../game/race'
import {duckDashRegen} from '../game/race'
import type {CarConfig} from '../game/vehicles'
import {changedTuning,chaosCars,chaosConfig,chaosLaps,chaosLapSeconds,rollCount} from '../game/chaos'
import {loadTuning,settingsPanel} from './chaosSettings.ts'
import {colors,stockColors,applyPaint,loadTrack} from '../rendering/scene'
import {playerLook,playerSkin,setPlayerSkin} from './paintEditor'
import {modelIds} from '../game/modelIds'
import {formatLoss,modelCatalog,skinsFor} from './looks'
import {parts,rollPart,growthRules} from '../game/vehicles'
import {soundButton} from '../audio/sound'
import {themes,theme,setTheme,type Theme} from '../ui/theme'
import {main,ui,closeMenu,toggleMenu} from '../ui/chrome'
import {html,names,soloLineup,type Lineup} from '../game/lineup'
import type {StartRace} from '../game/raceController'
import {casterMenu,casterDialog} from '../commentary/casterDialog'
import {historyDialog} from '../history/historyDialog'

import {openHangar} from './hangar'
import {drawGrid} from './gridDraw'
import './gridDraw.css'

const seed=()=>crypto.getRandomValues(new Uint32Array(1))[0]
const icons=[
'M12 21Q18 5 35 5Q35 22 19 28ZM14 17L6 18 3 25 12 23M23 26L22 34 15 37 17 28M11 29L5 35M23 14a2 2 0 1 0 4 0a2 2 0 1 0-4 0',
'M10 5H30M10 35H30M13 6L27 11 13 16 27 21 13 26 27 31 14 35',
'M23 3L6 23H18L16 37 34 15H22Z',
'M30 4L33 8Q29 31 7 33L4 29Q22 26 27 9ZM27 9Q29 26 36 30Q25 33 23 22',
'M22 35A15 15 0 1 1 35 20V33H28V21A8 8 0 1 0 20 29ZM19 17a3 3 0 1 0 1 6a3 3 0 1 0-1-6']
const carModels:CarConfig['model'][]=['standard','standard','duck','standard']
let carCount=maxCars,lapCount=defaultLaps
let track:TrackId|undefined
// Chaos mode keeps its own lap count and only runs in the forest; racing gets its circuit back.
let chaos=false,raceTrack:TrackId|undefined
const lapsOf={race:defaultLaps,chaos:chaosLaps}
let tuning=loadTuning()
export let trackPreview:TrackId|undefined
const skills:CarConfig['skill'][]=['warp']
const choices=[undefined,'warp','dash'] as const
function configured(seed:number,part:number){
  if(chaos){
    const config=chaosConfig(seed,lapCount,{model:carModels[0],part}),changed=changedTuning(tuning)
    if(changed)config.chaos=changed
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
function die(face:number){
  const dots=[]
  if(face%2)dots.push([16,16])
  if(face>=2)dots.push([8,24],[24,8])
  if(face>=4)dots.push([8,8],[24,24])
  if(face===6)dots.push([8,16],[24,16])
  return `<svg role="img" aria-label="${face} 點" viewBox="0 0 32 32" width="30" height="30">
    <rect width="32" height="32" rx="6" fill="#fff"/>
    ${dots.map(([x,y])=>`<circle cx="${x}" cy="${y}" r="3" fill="#161925"/>`).join('')}</svg>`
}
// lineup is who takes part when several people do.
function showDraw(config:ReturnType<typeof configured>,start:StartRace,lineup?:Lineup){
  if(config.cars.length===1)return start(config,true,lineup)
  const {me,names,looks,humans}=lineup??soloLineup()
  const {grid,rolls}=drawGrid(config.seed,config.cars.length)
  config.grid=grid
  const dialog=document.createElement('dialog')
  dialog.id='gridDraw'
  dialog.classList.toggle('pack',config.mode==='chaos')
  dialog.setAttribute('aria-label','起跑抽籤')
  dialog.innerHTML=`<h2>起跑抽籤</h2><small>點數高的先出發 · 同點加骰 · ${config.mode==='chaos'?'前四位排前排':'由外往內排列'}</small>
    <ol>${grid.map((slot,id)=>`<li style="--car:${lineup?looks[id]?.paint.colors.body??stockColors[id]:colors[id]}">
      <strong class="who"><span>${html(names[id])}</span><span class="tag">${id===me?'（你）':humans?.[id]===false?'（電腦）':''}</span></strong>
      <span>${rolls[id].map(die).join('')}</span>
      <b>第 ${slot+1} ${config.mode==='chaos'?'位':'道'}</b></li>`).join('')}</ol>
    <button>跳過抽籤</button>`
  main.append(dialog)
  const rows=Array.from(dialog.querySelectorAll('li'))
  const button=dialog.querySelector('button')!
  const reveal=window.setTimeout(()=>{
    dialog.classList.add('revealed')
    rows.forEach((row,id)=>row.style.order=String(grid[id]))
    button.textContent='立即出發'
  },650)
  const finish=window.setTimeout(()=>dialog.close(),2600)
  button.onclick=()=>dialog.close()
  dialog.onclose=()=>{
    clearTimeout(reveal)
    clearTimeout(finish)
    dialog.remove()
    start(config,true,lineup)
  }
  dialog.showModal()
}
let race:Race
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
    select.onchange=()=>{skills[i]=choices[select.selectedIndex]}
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
  main.querySelector('#team')!.innerHTML=`<small>比賽設定</small>${chaos?chaosCars:carCount} 台 · ${lapCount} 圈${chaos && changedTuning(tuning)?' · 自訂':''}`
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
}
// Parts of the garage that differ between racing and chaos mode.
function showChaos(){
  for(const selector of ['#gridSize','#shuffleCars','.columns','#skills'])main.querySelector<HTMLElement>(selector)!.hidden=chaos
  for(const selector of ['.chaosNote','.advanced'])main.querySelector<HTMLElement>(selector)!.hidden=!chaos
  const seconds=lapCount*chaosLapSeconds,rolls=rollCount(lapCount,tuning.every)
  main.querySelector('.lapTime')!.textContent=chaos?`約 ${Math.floor(seconds/60)?Math.floor(seconds/60)+' 分 ':''}${seconds%60?seconds%60+' 秒':''}`.trim()+`・約擲 ${rolls} 次骰子`:''
  main.querySelector<HTMLElement>('.lapHint')!.hidden=!chaos||lapCount>=chaosLaps||rolls>=3
  for(const button of main.querySelectorAll<HTMLButtonElement>('[data-mode]'))
    button.setAttribute('aria-pressed',String(chaos===(button.dataset.mode==='chaos')))
  for(const id of cityIds){
    const button=main.querySelector<HTMLButtonElement>(`[data-track=${id}]`)!
    button.disabled=chaos
    button.querySelector('small')!.textContent=chaos?'之後開放':`${Math.round(cityTracks[id].course.length)} m`
  }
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
export function cruise(dt:number){
  cruiseTime+=Math.min(dt,.1)
  race.tick=Math.floor(cruiseTime*hz)
  for(const c of race.cars){
    const rate=.65+.09*c.id
    const phase=cruiseTime*rate+phases[c.id]
    c.d=(trackPreview?cityTracks[trackPreview].cruise:straight)+18*cruiseTime+4*Math.sin(phase)
    c.v=18+4*rate*Math.cos(phase)
    c.vx=.24*Math.cos(phase*.8)
    c.x=c.aim+.3/rate*Math.sin(phase*.8)
  }
}
export function showGarage(preview:Race,start:StartRace,previewCamera:()=>void){
  race=preview
  cruise(0)
  main.innerHTML=`<div class="garage">
  <div class="topbar">
    <header class="brand"><i aria-hidden="true"></i><span class="title">AUTO CRASH</span><small>全自動肇事</small></header>
    <div class="menu">
      <button id="menuButton" aria-label="選單" aria-expanded="false" aria-controls="menuList">${ui.menu}</button>
      <div id="menuList" hidden>
        <button id="preview">${ui.camera}預覽鏡頭</button>
        <button id="records" aria-haspopup="dialog">${ui.clock}比賽紀錄</button>
        <button id="casterOpen" aria-haspopup="dialog">${ui.mic}實況轉播設定</button>
        <div class="broadcast"><small>實況轉播</small><button id="casterToggle" aria-pressed="false" aria-label="實況轉播開關">關</button></div>
        <div class="themes" role="group" aria-label="介面風格"><small>介面風格</small>
          ${themes.map(t=>`<button data-pick="${t.id}" aria-pressed="${t.id===theme}">${t.name}</button>`).join('')}
        </div>
        <button id="about" aria-haspopup="dialog">${ui.info}關於遊戲</button>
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
    </div>
    <section class="tray"><div class="label"><strong>選擇一個零件</strong><button id="refresh">${ui.refresh}免費刷新</button></div>
    <div class="cards"></div>
    <div class="trackChoices" role="group" aria-label="選擇模式">
      <span>${ui.go}模式</span>
      <button data-mode="race">競速</button>
      <button data-mode="chaos">惡搞<small>4v4 碰碰車</small></button>
    </div>
    <div class="trackChoices circuits" role="group" aria-label="選擇賽道">
      <span>${ui.pin}賽道</span>
      <button data-track="forest">${currentTrack.name}<small>${Math.round(currentTrack.length)} m</small></button>
      ${cityIds.map(id=>`<button data-track="${id}">${cityTracks[id].name}<small></small></button>`).join('')}
    </div>
    <div class="actions"><button id="team" aria-haspopup="dialog"></button>
    <button class="go" disabled>開始比賽${ui.go}</button></div></section>
  </div></div>
  <dialog aria-labelledby="teamTitle">
  <strong id="teamTitle">比賽設定</strong>
  <div id="gridSize" role="group" aria-label="參賽總車數（含玩家）">
    <small>參賽車數（含你）</small>
    ${Array.from({length:maxCars},(_,i)=>`<button>${i+1}</button>`).join('')}
  </div>
  <label class="lapSetting">比賽圈數
    <span><small class="lapTime"></small> <input id="lapCount" type="text" inputmode="numeric" maxlength="3" aria-label="比賽圈數"> 圈</span>
  </label>
  <p class="lapHint" role="status" hidden>圈數多一點才好玩，建議 ${chaosLaps} 圈以上 <button>改成 ${chaosLaps} 圈</button></p>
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
  })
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
    else if(laps>=1)lapCount=lapsOf[chaos?'chaos':'race']=laps
    showLaps()
    updateGrid()
  }
  main.querySelector<HTMLButtonElement>('.lapHint button')!.onclick=()=>{
    lapCount=lapsOf.chaos=chaosLaps
    showLaps()
    updateGrid()
    picker.focus()
  }
  for(const button of main.querySelectorAll<HTMLButtonElement>('[data-mode]'))button.onclick=()=>{
    const next=button.dataset.mode==='chaos'
    if(next===chaos)return
    chaos=next
    if(chaos)raceTrack=track
    track=chaos?undefined:raceTrack
    lapCount=lapsOf[chaos?'chaos':'race']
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
  main.querySelector<HTMLButtonElement>('#menuButton')!.onclick=()=>toggleMenu()
  casterMenu()
  main.querySelector<HTMLButtonElement>('#casterOpen')!.onclick=()=>{
    closeMenu()
    casterDialog()
  }
  main.querySelectorAll<HTMLButtonElement>('.themes button').forEach(button=>{
    button.onclick=()=>{
      setTheme(button.dataset.pick as Theme)
      main.querySelectorAll('.themes button').forEach(b=>b.setAttribute('aria-pressed',String(b===button)))
    }
  })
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
  switchModel(0)
  const cards=main.querySelector('.cards')!
  function partText(p:ReturnType<typeof rollPart>){
    return '<span><b>'+p.quality+'</b> '+p.name+'<small>'+p.effect+'</small></span>'
  }
  // Overlap samples in one grid cell so the tallest description sets the row height.
  const samples=document.createElement('span')
  samples.className='partSamples'
  samples.setAttribute('aria-hidden','true')
  // Seed 19 includes a three-digit acceleration bonus and a two-digit cornering penalty.
  samples.innerHTML=parts.map((_,i)=>partText(rollPart(i,19))).join('')
  function refresh(){
    go.disabled=true
    const raceSeed=seed()
    const offers=draw(seed()),roll=(index:number)=>rollPart(index,equipmentSeed(raceSeed,0),carModels[0])
    updateParts=()=>offers.forEach((index,slot)=>{
      cards.children[slot].querySelector('.partText')!.firstElementChild!.outerHTML=partText(roll(index))
    })
    cards.replaceChildren(...offers.map((index,slot)=>{
      const p=roll(index),button=document.createElement('button')
      button.dataset.grade=String(p.grade)
      button.innerHTML=`<svg viewBox="0 0 40 40"><path d="${icons[index]}"/></svg><span class="partText">${partText(p)}</span>`
      if(slot===0)button.lastElementChild!.append(samples)
      button.onclick=()=>{
        cards.querySelector('.selected')?.classList.remove('selected')
        button.classList.add('selected')
        go.disabled=false
        go.onclick=async()=>{
          const config=configured(raceSeed,index)
          // Development only: ?players fills the race with made-up people, to see it as a room would.
          const seat=import.meta.env.DEV?new URLSearchParams(location.search).get('players'):null
          if(import.meta.env.DEV && seat!==null){
            const {fakeRoom}=await import('../dev/fakeRoom')
            const room=fakeRoom(config,seat)
            return showDraw(room.config,start,room.lineup)
          }
          showDraw(config,start)
        }
      }
      return button
    }))
  }
  main.querySelector<HTMLButtonElement>('#refresh')!.onclick=refresh
  main.querySelector('#records')!.after(soundButton)
  main.querySelector<HTMLButtonElement>('#preview')!.onclick=()=>{
    closeMenu()
    previewCamera()
  }
  refresh()
}
