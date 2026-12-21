import {forest} from './track'
import {Race,draw,solo,equipmentSeed,hz,length,straight,laps as defaultLaps,maxLaps,maxCars,dashRules,controlFactor,nextLeak,warpHitLimit,warpLimit,warpInterval} from './race'
import {duckDashRegen,duckPowerPct,skillLocked,chargeTicks,type RaceConfig} from './race'
import {createRecord,loadHistory,parseRecord,pushRecord,recordFileName,saveHistory,type RaceRecord} from './history'
import type {CarConfig} from './vehicles'
import {render,colors,applyPaint} from './scene'
import {editPaint,playerPaint,renderEditor} from './paintEditor'
import {models,rollPart} from './vehicles'
import {tireFactors} from './tires'
import {beginSound,stopRaceSound,raceSound,soundButton,enterGarage} from './sound'
import './style.css'

const main=document.querySelector('main')!
const seed=()=>crypto.getRandomValues(new Uint32Array(1))[0]
const names=['赤焰','海浪','芒果','葡萄']
const views=['自由跟拍','全場俯瞰']
const icons=[
'M12 21Q18 5 35 5Q35 22 19 28ZM14 17L6 18 3 25 12 23M23 26L22 34 15 37 17 28M11 29L5 35M23 14a2 2 0 1 0 4 0a2 2 0 1 0-4 0',
'M10 5H30M10 35H30M13 6L27 11 13 16 27 21 13 26 27 31 14 35',
'M23 3L6 23H18L16 37 34 15H22Z',
'M30 4L33 8Q29 31 7 33L4 29Q22 26 27 9ZM27 9Q29 26 36 30Q25 33 23 22',
'M22 35A15 15 0 1 1 35 20V33H28V21A8 8 0 1 0 20 29ZM19 17a3 3 0 1 0 1 6a3 3 0 1 0-1-6']
let race=new Race(solo(0,0)), mode=0,id=0,zoom=1,snap=true,last=0,active=false
const modelIds=Object.keys(models) as (keyof typeof models)[]
const carModels:CarConfig['model'][]=['standard','standard','duck','standard']
let carCount=maxCars,lapCount=defaultLaps
const skills:CarConfig['skill'][]=['warp']
const choices=[undefined,'warp','dash'] as const
function configured(seed:number,part:number){
  const config=solo(seed,part,carCount,lapCount)
  config.cars.forEach((car,i)=>{
    car.model=carModels[i]
    car.skill=skills[i]
  })
  return config
}
// The config of the race on screen, kept untouched so the finish can be saved for replay.
let current:RaceConfig|undefined
function download(record:RaceRecord){
  const link=document.createElement('a')
  link.href='data:application/json;charset=utf-8,'+encodeURIComponent(JSON.stringify(record,null,2))
  link.download=recordFileName(record)
  link.click()
}
function summary(record:RaceRecord){
  const {config,results}=record
  const winner=results[0],place=results.findIndex(r=>r.id===0)+1
  return `${config.cars.length} 台 · ${config.laps} 圈 · 冠軍 ${names[winner.id]} ${winner.time.toFixed(3)} s${place?` · 你第 ${place} 名`:''}`
}
function when(savedAt:string){
  return new Date(savedAt).toLocaleString('zh-TW',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false})
}
function historyDialog(){
  const dialog=document.createElement('dialog')
  dialog.id='history'
  dialog.setAttribute('aria-labelledby','historyTitle')
  dialog.innerHTML=`<strong id="historyTitle">比賽紀錄 · 最近 10 場</strong>
    <ol></ol>
    <small class="status" role="status"></small>
    <div class="historyActions"><button id="loadRecord">讀取 JSON</button><button id="closeHistory" class="go">關閉</button></div>
    <input type="file" accept=".json,application/json" hidden>`
  const list=dialog.querySelector('ol')!,status=dialog.querySelector('.status')!
  const file=dialog.querySelector<HTMLInputElement>('input[type=file]')!
  const replay=(record:RaceRecord)=>{dialog.close();start(record.config)}
  const records=loadHistory()
  if(!records.length)list.innerHTML='<li class="empty">還沒有完成的比賽</li>'
  else list.replaceChildren(...records.map(record=>{
    const item=document.createElement('li')
    item.innerHTML=`<div><b>${when(record.savedAt)} · Seed ${record.config.seed}</b><small>${summary(record)}</small></div>
      <button>重播</button><button>匯出</button>`
    const [again,save]=item.querySelectorAll('button')
    again.onclick=()=>replay(record)
    save.onclick=()=>download(record)
    return item
  }))
  dialog.querySelector<HTMLButtonElement>('#loadRecord')!.onclick=()=>file.click()
  file.onchange=async()=>{
    const selected=file.files?.[0]
    file.value=''
    if(!selected)return
    try{replay(parseRecord(JSON.parse(await selected.text())))}
    catch(error){status.textContent=error instanceof SyntaxError?'JSON 格式錯誤':(error as Error).message}
  }
  dialog.querySelector<HTMLButtonElement>('#closeHistory')!.onclick=()=>dialog.close()
  dialog.onclose=()=>dialog.remove()
  main.append(dialog)
  dialog.showModal()
}
function carPickers(){
  const picker=main.querySelector('#skills')!
  picker.replaceChildren(...names.slice(0,carCount).map((name,i)=>{
    const label=document.createElement('div')
    label.innerHTML=`<span><em style="background:${colors[i]}"></em>${name}${i?'':' (你)'}</span>
      <select class="model" aria-label="${name}的車款">
        ${modelIds.map(key=>`<option value="${key}">${models[key].name}</option>`).join('')}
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
  applyPaint(0,playerPaint(carModels[0]))
  const marker=main.querySelector<HTMLElement>('#skills em')
  if(marker)marker.style.background=colors[0]
  race.cars.forEach(c=>{c.model=carModels[c.id]})
  main.querySelector('#team')!.textContent=`車隊設定 · ${carCount} 台 · ${lapCount} 圈`
  main.querySelector('#warpHint')!.textContent=carCount===1?'單車不觸發亞空間跳躍':lapCount===1?'單圈不觸發亞空間跳躍':
    `亞空間跳躍最多 ${warpLimit(lapCount)} 次，從第 2 圈起每 ${warpInterval} 圈充能一次`
  const spec=models[carModels[0]]
  main.querySelector('#modelInfo')!.innerHTML=`<strong>赤焰 · ${spec.name}</strong>
    <small>極速 ${(spec.top*3.6).toFixed(1)} · 彎速 ${(spec.turn*3.6).toFixed(1)} km/h</small>
    <small>變道損失 ${spec.lanePenalty*100}% · 側擦損失 ${spec.sideLoss*100}%</small>
    <small>馬力 ${spec.power} · 重量 ${spec.mass}${carModels[0]==='duck'?'（洩氣時降至 '+spec.mass*.7+'）· 氣飽飽：滿氣動力 +3%，85% 時 +2%，70% 時 +1%，55% 以下無加成且不能發動技能。暴走衝鋒每秒回充 '+duckDashRegen+' 點，衝刺不額外耗胎':''}${spec.awd?' · 四驅：不甩尾、不打滑':''}</small>`
  main.querySelectorAll('#gridSize button').forEach((button,i)=>{
    button.setAttribute('aria-pressed',String(i+1===carCount))
  })
}
function switchModel(step:number){
  carModels[0]=modelIds[(modelIds.indexOf(carModels[0])+step+modelIds.length)%modelIds.length]
  carPickers()
  updateGrid()
}
// Keep the pack in view while each driver changes pace within its own lane.
let cruiseTime=0
const phases=Array.from({length:maxCars},()=>Math.random()*2*Math.PI)
function cruise(dt:number){
  cruiseTime+=Math.min(dt,.1)
  race.tick=Math.floor(cruiseTime*hz)
  for(const c of race.cars){
    const rate=.65+.09*c.id
    const phase=cruiseTime*rate+phases[c.id]
    c.d=straight+18*cruiseTime+4*Math.sin(phase)
    c.v=18+4*rate*Math.cos(phase)
    c.vx=.24*Math.cos(phase*.8)
    c.x=c.aim+.3/rate*Math.sin(phase*.8)
  }
}
function garage(){
  enterGarage()
  race=new Race(solo(0,0))
  cruise(0)
  active=false
  mode=id=0
  zoom=1
  main.innerHTML=`<div class="garageInfo">
  <header><i></i> AUTO CRASH <small>全自動肇事 · 自走車</small></header>
  <div id="modelPicker"><div><button aria-label="上一款車">▲</button><button aria-label="下一款車">▼</button></div>
  <div id="modelInfo" aria-live="polite"></div></div>
  <div class="garageTrack"><button id="paint" aria-haspopup="dialog">車輛塗裝</button><button id="records" aria-haspopup="dialog">比賽紀錄</button><span>${forest.name} · ${Math.round(length)} m</span></div></div>
  <button id="preview">預覽鏡頭</button>
  <dialog aria-labelledby="teamTitle">
  <strong id="teamTitle">車隊設定</strong>
  <div id="gridSize" role="group" aria-label="參賽總車數（含玩家）">
    <small>參賽車數（含你）</small>
    ${Array.from({length:maxCars},(_,i)=>`<button>${i+1}</button>`).join('')}
  </div>
  <label class="lapSetting">比賽圈數
    <select id="lapCount">${Array.from({length:maxLaps},(_,i)=>`<option value="${i+1}">${i+1} 圈</option>`).join('')}</select>
  </label>
  <small id="warpHint"></small>
  <div class="columns"><small>車輛</small><small>型號</small><small>奇蹟技能</small></div>
  <div id="skills" role="group" aria-label="各車款與技能"></div>
  <button id="done" class="go">完成</button></dialog>
  <section><div class="label"><strong>選擇一個零件</strong><button id="refresh">⟳　免費刷新</button></div>
  <div class="cards"></div>
  <div class="actions"><button id="team" aria-haspopup="dialog"></button>
  <button class="go" disabled>開始比賽　❯❯</button></div></section>`
  const go=main.querySelector<HTMLButtonElement>('.actions .go')!
  main.querySelector<HTMLButtonElement>('#paint')!.onclick=()=>editPaint(carModels[0],updateGrid)
  const dialog=main.querySelector('dialog')!
  const picker=dialog.querySelector<HTMLSelectElement>('#lapCount')!
  picker.value=String(lapCount)
  picker.onchange=()=>{
    lapCount=Number(picker.value)
    updateGrid()
  }
  main.querySelector<HTMLButtonElement>('#records')!.onclick=historyDialog
  main.querySelector<HTMLButtonElement>('#team')!.onclick=()=>dialog.showModal()
  main.querySelector<HTMLButtonElement>('#done')!.onclick=()=>dialog.close()
  main.querySelectorAll<HTMLButtonElement>('#gridSize button').forEach((button,i)=>{
    button.onclick=()=>{
      carCount=i+1
      carPickers()
      updateGrid()
    }
  })
  main.querySelectorAll<HTMLButtonElement>('#modelPicker button').forEach((button,i)=>{
    button.onclick=()=>switchModel(i?1:-1)
  })
  switchModel(0)
  const cards=main.querySelector('.cards')!
  function refresh(){
    go.disabled=true
    const raceSeed=seed()
    cards.replaceChildren(...draw(seed()).map(index=>{
      const p=rollPart(index,equipmentSeed(raceSeed,0)),button=document.createElement('button')
      button.dataset.grade=String(p.grade)
      button.innerHTML=`<svg viewBox="0 0 40 40"><path d="${icons[index]}"/></svg><span><b>${p.quality}</b> ${p.name}<small>${p.effect}</small></span>`
      button.onclick=()=>{
        cards.querySelector('.selected')?.classList.remove('selected')
        button.classList.add('selected')
        go.disabled=false
        go.onclick=()=>start(configured(raceSeed,index))
      }
      return button
    }))
  }
  main.querySelector<HTMLButtonElement>('#refresh')!.onclick=refresh
  main.querySelector('.label')!.append(soundButton)
  main.querySelector<HTMLButtonElement>('#preview')!.onclick=()=>change(1)
  refresh()
}
function start(config:RaceConfig){
  closePreview()
  current=structuredClone(config)
  race=new Race(structuredClone(config))
  applyPaint(0,playerPaint(config.cars[0].model))
  active=snap=true
  mode=1
  last=performance.now()+3000
  beginSound()
  main.innerHTML=`<aside></aside><footer></footer><div id="countdown"></div>
    <div class="raceTools"><button id="abortRace">中斷比賽</button>
    <details id="debug"><summary>Debug　[D]</summary>
      <table><thead><tr><th>車輛 / 零件</th><th>速度<br>km/h</th><th>目標<br>km/h</th>
      <th>加速度<br>m/s²</th><th>累積<br>m</th><th>橫移 m<br>內− 外+</th><th>尾流<br>強度</th><th>碰撞</th><th>胎量</th><th>抓地力</th><th>狀態</th></tr></thead><tbody></tbody></table>
    </details></div>`
  main.querySelector<HTMLButtonElement>('#abortRace')!.onclick=()=>{
    stopRaceSound()
    closePreview()
    garage()
  }
  main.querySelector('details')!.ontoggle=telemetry
  hud()
}
function skillStatus(c:Race['cars'][number]){
  const finished=isFinite(c.time)
  if(!c.warp && !c.dash)return finished?'':'<small class="skill empty">無技能</small>'
  const name=c.dash?'暴走衝鋒':'亞空間跳躍'
  function meter(state:string,ratio?:number){
    const bar=ratio===undefined?'':`<progress aria-label="${name}進度" max="1" value="${ratio}"></progress>`
    return `<small class="skill${c.dash?' dash':''}"><span>${name}</span><span>${state}</span>${bar}</small>`
  }
  if(!finished && !c.dashLeft && !c.charge && skillLocked(c,race))return meter('嚴重漏氣 · 技能停用')
  const seconds=(s:number)=>(Math.ceil(s*10)/10).toFixed(1)+' 秒'
  if(c.dash){
    if(finished)return meter(`發動 ${c.dashCount} 次`)
    if(c.dashLeft)return meter('衝刺 '+seconds(c.dashLeft/hz),c.dashLeft/race.dashDuration)
    const remaining=dashRules.cap-c.energy
    if(remaining<1e-8)return meter('就緒 · 等直線',1)
    const fraction=c.energy/dashRules.cap
    return meter(`${Math.floor(fraction*100)}% · 約 ${seconds(remaining/c.dashRegen)}`,fraction)
  }
  if(race.laps===1)return meter('單圈不觸發')
  if(race.cars.length===1)return meter('單車不觸發')
  if(finished)return meter(`已用 ${c.warpUses}/${warpLimit(race.laps)} · 成功 ${c.jumpCount} 次`)
  if(c.charge)return meter(`蓄力 ${seconds(c.charge/hz)} · 撞 ${c.warpHits}/${warpHitLimit}`,1-c.charge/chargeTicks)
  if(c.jumpCount && race.tick-c.jumpTick<2*hz)return meter(`跳躍 ${c.jumpSeconds} 秒 · ${Math.round(c.exitD-c.entryD)} m`)
  const interrupted=c.warpHits>=warpHitLimit?'打斷 · ':''
  if(c.nextWarpLap>race.laps)return meter(interrupted+'本場已用完')
  const distance=(c.nextWarpLap-1)*length-c.d
  if(distance<=0)return meter('就緒 · 等落後',1)
  const interval=(c.nextWarpLap===2?1:warpInterval)*length
  return meter(`${interrupted}第 ${c.nextWarpLap} 圈 · ${Math.ceil(distance)} m`,1-distance/interval)
}
function board(results=false){
  return race.order.map((c,i)=>`<div class="row"><b>${i+1}</b><em style="background:${colors[c.id]}"></em>${names[c.id]}${c.id?'':' (你)'}${c.draft>.01?'<span class="accelerate" title="尾流加速">»</span>':''}<small>${isFinite(c.time)?c.time.toFixed(3)+' s':c.spin?'打轉':race.tick-c.wallTick<42?'撞牆':c.skidding?'打滑':c.earlyBrake?'提前煞車':c.drifting?'甩尾':c.curve?'抓地過彎':c.spec.equipment.name}</small></div>
    <div class="tire" style="--rubber:${c.tire>=80?'#85edbd':c.tire>=50?'#ffce69':'#ff8974'}">
      胎量 ${Math.round(c.tire)}%<span><span style="width:${c.tire}%"></span></span>
    </div>${results?`<small data-grade="${c.spec.equipment.grade}"><b>${c.spec.equipment.quality}</b> ${c.spec.equipment.name} · ${c.spec.equipment.effect}</small>`:''}${skillStatus(c)}`).join('')
}
function telemetry(){
  const debug=main.querySelector('details')
  if(!debug?.open)return
  const order=race.order
  debug.querySelector('tbody')!.innerHTML=race.cars.map(c=>{
    const limit=nextLeak(c.hits,race.cars.length)
    const leakHint=limit?' · 再撞 '+(limit-c.hits)+' 次漏風':c.size<1?' · 已達上限':''
    const a=c.acceleration
    const action=c.impact?'碰撞':Math.abs(c.vx)>.5?(c.vx<0?'往內':'往外'):c.curve?'彎道':'直線'
    const state=isFinite(c.time)?'完賽':action+(c.boost?' ⚡':'')
    return `<tr><th style="color:${colors[c.id]}">P${order.indexOf(c)+1} ${names[c.id]} · ${models[c.model].name}<small data-grade="${c.spec.equipment.grade}"><b>${c.spec.equipment.quality}</b> ${c.spec.equipment.name}<br>${c.spec.equipment.effect}</small>${c.model==='duck'?'<small>'+(duckPowerPct(c,race)?'氣飽飽 · 動力 +'+duckPowerPct(c,race)+'% · ':'')+'尺寸 '+Math.round(c.size*100)+'% · 閃避 '+Math.round((1-c.size)*100)+'% ('+c.misses+' 次)</small><small>漏風減速 '+Math.round((1-controlFactor(c.size,race.leakStep))*100)+'%'+leakHint+(c.gust?' · 氣流擾動 加速 −'+Math.round(c.gust*100)+'%':'')+'</small>':''}</th>
      <td>${(c.v*3.6).toFixed(1)}</td><td>${(c.target*3.6).toFixed(1)}</td>
      <td class="${a<0?'brake':a>0?'accelerate':''}">${a>0?'+':''}${a.toFixed(1)}</td>
      <td>${c.d.toFixed(1)}</td><td>${c.x.toFixed(1)}</td><td class="accelerate">${Math.round(c.draft*100)}%</td><td>${c.hits}</td>
      <td>${c.tire.toFixed(1)}%</td><td>${(100*tireFactors(c.tire).grip).toFixed(1)}%</td>
      <td class="${c.impact?'brake':''}">${state}</td></tr>`
  }).join('')
}
function standings(){
  const {laps}=race
  const lap=Math.min(laps,1+Math.floor(race.cars[0].d/length))
  const html=`<strong>第 ${lap} / ${laps} 圈</strong>${board()}`
  const panel=main.querySelector('aside')!
  panel.innerHTML=html
  telemetry()
}
const canvas=document.querySelector('canvas')!
const orbit={yaw:0,pitch:0}
function resetOrbit(){
  orbit.yaw=orbit.pitch=0
}
function hud(){
  canvas.classList.toggle('orbit',mode===1)
  if(active)standings()
  main.querySelector('footer')!.innerHTML=views.map((v,i)=>`<button class="${mode===i+1?'selected':''}">${i+1}　${v}</button>`).join('')+`<button>Tab　${names[id]}</button><small>${mode===2?'按 1 返回跟拍':'右鍵拖曳旋轉 · 滾輪縮放'}</small>`
  main.querySelector('footer')!.append(soundButton)
}
function closePreview(){
  resetOrbit()
  canvas.classList.remove('orbit')
  main.querySelector('.preview')?.remove()
  main.querySelector('.label')?.append(soundButton)
  mode=id=0
  zoom=1
  snap=true
}
function change(key:number){
  if(!active && !mode){
    main.insertAdjacentHTML('beforeend','<div class="preview"><button id="back">‹ 返回選件　Esc</button><footer></footer></div>')
    main.querySelector<HTMLButtonElement>('#back')!.onclick=closePreview
  }
  if(key===3) id=(id+1)%race.cars.length
  else mode=key
  snap=true
  hud()
}
main.addEventListener('click',e=>{
  if(e.target!==soundButton && e.target instanceof HTMLButtonElement && e.target.closest('footer'))change([...main.querySelectorAll('footer button')].indexOf(e.target)+1)
})
window.addEventListener('keydown',e=>{
  if(main.querySelector('dialog[open]') || e.target instanceof HTMLSelectElement)return
  if(race.done || e.ctrlKey || e.metaKey || e.altKey)return
  if(!active && !mode && (e.key==='ArrowUp'||e.key==='ArrowDown')){
    e.preventDefault()
    if(!e.repeat)switchModel(e.key==='ArrowUp'?-1:1)
    return
  }
  if(active && e.code==='KeyD' && !e.repeat){
    const debug=main.querySelector('details')!
    debug.open=!debug.open
    return
  }
  if(!active && e.key==='Escape')return closePreview()
  if(!['1','2','4','Tab'].includes(e.key) || (!mode && e.key==='Tab'))return
  e.preventDefault()
  if(!e.repeat)change(e.key==='Tab'?3:e.key==='4'?2:Number(e.key))
})
let drag:{id:number,x:number,y:number}|undefined
canvas.addEventListener('contextmenu',e=>{
  if(canvas.classList.contains('orbit'))e.preventDefault()
})
canvas.addEventListener('pointerdown',e=>{
  if(!e.isPrimary || (e.pointerType==='mouse'?e.button!==2:e.button!==0) || !canvas.classList.contains('orbit'))return
  canvas.classList.add("dragging")
  canvas.setPointerCapture(e.pointerId)
  drag={id:e.pointerId,x:e.clientX,y:e.clientY}
})
canvas.addEventListener('lostpointercapture',()=>{
  canvas.classList.remove('dragging')
  drag=undefined
})
canvas.addEventListener('pointermove',e=>{
  if(drag?.id!==e.pointerId || !canvas.classList.contains('orbit'))return
  orbit.yaw-=(e.clientX-drag.x)*.008
  orbit.pitch=Math.max(-.65,Math.min(1.1,orbit.pitch+(e.clientY-drag.y)*.006))
  drag.x=e.clientX
  drag.y=e.clientY
})
canvas.addEventListener('wheel',e=>{
  if(!mode || race.done)return
  e.preventDefault()
  if(mode===1)zoom=Math.min(4,Math.max(.7,zoom+Math.sign(e.deltaY)*.09))
},{passive:false})
let previous=0
function frame(now:number){
  if(renderEditor()){
    previous=now
    requestAnimationFrame(frame)
    return
  }
  let count=0
  if(!active && !race.done)cruise((now-previous)/1000)
  if(active){
    const tick=Math.floor((now-last)*hz/1000)
    const old=race.tick
    while(!race.done && race.tick<tick)race.step()
    count=Math.min(3,Math.max(0,Math.ceil((last-now)/1000)))
    const banner=main.querySelector('#countdown')
    if(banner){
      if(now>last+650)banner.remove()
      else banner.textContent=count?String(count):'GO!'
    }
    raceSound(race,id,mode===2,count)
    if(race.done){
      canvas.classList.remove('orbit')
      active=false
      const record=createRecord(current!,race)
      const saved=saveHistory(pushRecord(loadHistory(),record))
      main.innerHTML=`<section class="results"><strong>最終排名</strong>${board(true)}
        <small class="seed">Seed ${record.config.seed} · ${record.config.cars.length} 台 · ${record.config.laps} 圈${saved?' · 已存入比賽紀錄':' · 瀏覽器無法儲存，請匯出 JSON'}</small>
        <div class="resultActions"><button id="replay">重播此場</button><button id="exportRecord">匯出 JSON</button></div>
        <button class="go">重新開始</button></section>`
      main.querySelector<HTMLButtonElement>('#replay')!.onclick=()=>start(record.config)
      main.querySelector<HTMLButtonElement>('#exportRecord')!.onclick=()=>download(record)
      main.querySelector<HTMLButtonElement>('.results .go')!.onclick=garage
      main.querySelector('.results')!.append(soundButton)
    }else if(Math.floor(old/6)!==Math.floor(tick/6)){
      standings()
    }
  }
  render(race,mode,id,zoom,(now-previous)/1000,snap,orbit,count)
  snap=false
  previous=now
  requestAnimationFrame(frame)
}
garage()
requestAnimationFrame(frame)
