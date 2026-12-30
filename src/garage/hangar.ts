import {reviewSkin} from './reviewSkin'
import {ridersOf,withDriver} from './riders'
import {hasRider,riderName} from './animalCard'
import {skinWall} from './skinWall'
import {crewEditor} from './crewEditor'
import {helpHint} from '../ui/helpHint'
import {confirmRemoval} from './confirmRemoval'
import {openCommunity} from './community'
import {importCard} from './importCard'
import type {Outcome} from './cardPane'
import {onKept} from './keepCard'
import {discussions} from './share'
import {uninstallSkin,installed} from './skinCard'
import {collection} from './collection'
import {carPaint,type CarCard} from './carCard'
import {hangarMusic,turntableSound} from '../audio/sound'
import {modelIds as ids} from '../game/modelIds'
import {applyPaint,previewPaint} from '../rendering/scene'
import {main,closeMenu} from '../ui/chrome'
import {playTour,seen} from '../ui/tour'
import {hangarTour} from './tours'
import {formatLoss,modelCatalog,starterId,findSkin} from './looks'
import {defaultPaint,type Paint,type Model} from './paint'
import {editPaint,playerLook,playerSkin,setPlayerSkin} from './paintEditor'
import {rememberStory} from './carStory'

let preview:(()=>void)|undefined
let showTour:(()=>void)|undefined
// Whether the hangar is open and took care of it.
export function replayHangarTour(){
  showTour?.()
  return !!showTour
}
export function renderEditor(){
  if(!preview)return false
  preview()
  return true
}

// tour shows newcomers around. In a room others may be waiting, so there it stays off.
export function openHangar(current:Model,finish:(choice:Model)=>void,tour=false){
  let model=current,fleetModel=current,choice=current
  let card:CarCard|undefined,draft:Paint|undefined
  const active=()=>card?carPaint(card):playerLook(model)
  const baseLook=(id:Model)=>defaultPaint(id,starterId(id))
  let base=baseLook(current)
  let previewCard:CarCard|undefined
  const paint=()=>tab===2?draft??base:active()
  let tab=0,editing=false,yaw=-.7,zoom=1
  const dialog=document.createElement('dialog')
  dialog.id='paintEditor'
  dialog.setAttribute('aria-label','格納庫')
  dialog.innerHTML=`
    <div class="turntable">
      <div class="bayLabel"><small></small><strong></strong></div>
      <div class="stageControls">
        <div class="lens"><button aria-label="縮小">−</button><button aria-label="重設視角">100%</button><button aria-label="放大">＋</button></div>
        <button id="spin" aria-pressed="false">↻ 自動旋轉</button>
        <button id="drive" aria-pressed="false">▶ 行駛展示</button>
        <button id="compareScale" aria-pressed="false">⇆ 參照比例</button>
      </div>
      <small>左右拖曳或按 ← → 旋轉 · 滾輪縮放</small>
    </div>
    <div class="palette">
      <div class="catalog">
        <div class="hangarTitle"><strong>格納庫</strong><b>HANGAR</b></div>
        <div class="communityBar">
          <button id="browseWorks">瀏覽社群</button>
          <a class="community" href="${discussions}" target="_blank" rel="noopener noreferrer">GitHub ↗</a>
        </div>
        <div class="paintRow views"><button>車輛資訊</button><button>車輛卡</button><button>外觀造型</button></div>
        <section class="collection" hidden></section>
        <section class="specs"></section>
        <section class="looks">
          <div class="lookHeading">
            <strong>造型</strong>
            <button id="inspectLook">檢查與優化</button>
            <button id="importLook">匯入檔案</button>
          </div>
          <div id="skinWall"></div>
          <details id="crewFold"><summary></summary><div id="crew"></div></details>
          <p></p>
          <a id="lookSource" target="_blank" rel="noopener noreferrer">查看原文 ↗</a>
          <input id="inspectFile" type="file" accept=".json,application/json" hidden>
          <div class="lookMeta">
            <small></small>
            <button id="removeLook">移除造型</button>
          </div>
        </section>
        <button id="editPaint">編輯塗裝</button>
        <small role="status"></small>
        <button class="go" id="equip">設為出賽車輛</button>
      </div>
      <div class="workshop" hidden></div>
    </div>
    <div class="fleet" role="group" aria-label="瀏覽車款"></div>`
  main.append(dialog)
  const el=(selector:string)=>dialog.querySelector<HTMLElement>(selector)!
  // Keep the live controls inside the modal so sound and theme stay in sync.
  const topbar=main.querySelector<HTMLElement>('.garage .topbar')!
  const home=topbar.parentElement!
  const leave=document.createElement('button')
  leave.id='leaveHangar'
  leave.textContent='← 返回大廳'
  closeMenu()
  topbar.querySelector('.menu')!.before(leave)
  dialog.prepend(topbar)
  const area=el('.turntable'),catalog=el('.catalog'),workshop=el('.workshop')
  el('.lookHeading strong').after(helpHint('點縮圖就會換上。換車款會回到起始造型。選好後可存成車輛卡。'))
  const wall=skinWall(el('#skinWall'),skin=>{
    if(skin.model!==fleetModel){
      previewCard=undefined
      fleetModel=skin.model
      base=baseLook(fleetModel)
    }
    draft=defaultPaint(skin.model,skin.id)
    show()
  })
  const [minus,reset,plus]=dialog.querySelectorAll<HTMLButtonElement>('.lens button')
  const spin=el('#spin')
  let spinning=false,lastFrame=0
  function setSpin(on:boolean){
    spinning=on
    lastFrame=performance.now()
    spin.setAttribute('aria-pressed',String(on))
    spin.textContent=on?'Ⅱ 停止旋轉':'↻ 自動旋轉'
    turntableSound(on)
  }
  spin.onclick=()=>setSpin(!spinning)
  const drive=el('#drive')
  let driving=false,elapsed=0
  drive.onclick=()=>{
    driving=!driving
    elapsed=0
    lastFrame=performance.now()
    drive.setAttribute('aria-pressed',String(driving))
    drive.textContent=driving?'Ⅱ 停止行駛':'▶ 行駛展示'
  }
  const compare=el('#compareScale'),hint=el('.turntable > small')
  const originalHint=hint.textContent
  let comparing=false,referenceYaw=yaw,dragReference=false
  compare.onclick=()=>{
    comparing=!comparing
    area.classList.toggle('comparing',comparing)
    if(comparing)referenceYaw=yaw
    compare.setAttribute('aria-pressed',String(comparing))
    hint.textContent=comparing?'左側為標準型 · 分別拖曳旋轉 · 滾輪同步縮放':originalHint
  }
  function scale(delta:number){
    zoom=Math.min(1.6,Math.max(.65,zoom+delta))
    reset.textContent=Math.round(zoom*100)+'%'
  }
  minus.onclick=()=>scale(-.1)
  plus.onclick=()=>scale(.1)
  reset.onclick=()=>{setSpin(false);referenceYaw=yaw=-.7;zoom=1;scale(0)}
  area.onwheel=e=>{e.preventDefault();scale(-Math.sign(e.deltaY)*.05)}
  area.onpointerdown=e=>{
    if((e.target as Element).closest('button'))return
    const rect=area.getBoundingClientRect()
    dragReference=comparing&&e.clientX<rect.left+rect.width/2
    area.setPointerCapture(e.pointerId)
  }
  // The right button turns the car too, so keep the browser menu away, even if the drag ends over a panel.
  let turning=false
  dialog.addEventListener('pointerdown',e=>{turning=area.contains(e.target as Element)},true)
  dialog.oncontextmenu=e=>{if(turning)e.preventDefault()}
  area.onpointermove=e=>{
    if(!area.hasPointerCapture(e.pointerId))return
    if(dragReference)referenceYaw+=e.movementX*.012
    else yaw+=e.movementX*.012
  }
  dialog.onkeydown=e=>{
    if((e.target as Element).matches('input,textarea,select'))return
    if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
      e.preventDefault()
      const delta=e.key==='ArrowLeft'?-.22:.22
      if(comparing&&e.shiftKey)referenceYaw+=delta
      else yaw+=delta
    }
  }
  const cards=collection(el('.collection'),active,next=>{
    card=next
    if(dialog.open)show()
  },took)
  function selectModel(id:Model){
    if(editing||cards.editing())return
    if(tab!==2){
      card=undefined
      cards.reset()
    }
    previewCard=undefined
    fleetModel=id
    base=baseLook(id)
    draft=undefined
    show()
  }
  const fleet=ids.map(id=>{
    const button=document.createElement('button')
    button.textContent=modelCatalog[id].spec.name
    if(id===current)button.dataset.current='出賽'
    button.onclick=()=>selectModel(id)
    el('.fleet').append(button)
    return button
  })
  const views=dialog.querySelectorAll<HTMLButtonElement>('.views button')
  views.forEach((button,i)=>button.onclick=()=>{
    if(cards.editing()&&i!==1){message.textContent='請先儲存或取消編輯。';return}
    if(tab===2&&i!==2&&previewCard){
      previewCard=undefined
      fleetModel=current
      base=baseLook(current)
      draft=undefined
    }
    tab=i
    show()
  })
  const fold=dialog.querySelector<HTMLDetailsElement>('#crewFold')!
  let folded=false
  // From the first click on, the player decides whether it is open.
  fold.querySelector('summary')!.onclick=()=>{folded=true}
  function nameCrew(){
    const riders=ridersOf(paint()),names=previewCard?.animalNames
    fold.querySelector('summary')!.textContent='動物駕駛 · '+(riders.map(id=>riderName(id,names)).join('、')||'沒有')
    if(!folded)fold.open=!riders.every(hasRider)
  }
  // Who rides along belongs to this car. The skin keeps its own seat.
  function showCrew(){
    const look=paint()
    crewEditor(el('#crew'),look,findSkin(look.skin!)?.rider,driver=>{
      draft=withDriver(paint(),driver)
      applyPaint(0,draft)
      nameCrew()
    },{uses:cards.animalUses,names:previewCard?.animalNames})
    nameCrew()
  }
  const message=el('.catalog > [role=status]')
  // A card being edited must not be replaced by one that comes in.
  const lockImports=()=>{for(const id of ['#browseWorks','#importLook'])(el(id) as HTMLButtonElement).disabled=cards.editing()}
  el('.collection').addEventListener('cardediting',lockImports)
  // The lists follow whatever is stored, wherever that was asked for.
  const deaf=onKept(kept=>{
    if(kept.type==='car')void cards.add(kept.entry)
    listLooks()
  })
  dialog.addEventListener('close',deaf)
  // Something came in, from a file or from the community. Cars and skins go straight on the turntable.
  function took({kept}:Outcome){
    if(!dialog.open)return
    if(kept.type==='car'){
      views[1].click()
      void cards.show(kept.entry)
      return
    }
    if(kept.type==='skin'){
      views[2].click()
      previewCard=undefined
      fleetModel=kept.card.model
      base=baseLook(fleetModel)
      draft=defaultPaint(fleetModel,kept.card.id)
      show()
      message.textContent='已加入本機收藏，可存成車輛卡。'
      return
    }
    show()
    message.textContent=kept.type==='animal'?'已收進動物圖鑑。':'「'+kept.card.name+'」已加入主播名單。'
  }
  el('#removeLook').onclick=async()=>{
    const skin=paint().skin!,look=installed(skin)
    if(!look||!await confirmRemoval('移除造型',look.name,'將從本機收藏移除造型及配色。使用它的車輛卡會改用起始造型。'))return
    dialog.inert=true
    try{
      await cards.detachSkin(skin)
      if(playerSkin(look.model)===skin&&!setPlayerSkin(look.model,starterId(look.model),{}))throw Error('無法更新造型')
      await uninstallSkin(skin)
      draft=undefined
      show()
      message.textContent='已從本機移除「'+look.name+'」'
    }catch(error){message.textContent='移除失敗，請重試。'+String(error)}
    finally{dialog.inert=false}
  }
  el('#browseWorks').onclick=()=>openCommunity({type:'car',done(outcome){
    took(outcome)
    return outcome.kept.type==='car'
  }})
  const inspectFile=dialog.querySelector<HTMLInputElement>('#inspectFile')!
  el('#inspectLook').onclick=()=>inspectFile.click()
  inspectFile.onchange=async()=>{
    const file=inspectFile.files?.[0]
    inspectFile.value=''
    if(!file)return
    message.textContent=''
    try{
      await reviewSkin(file,paint,()=>dialog.open&&tab===2)
    }catch(error){
      message.textContent=error instanceof SyntaxError?'JSON 語法錯誤，請檢查引號、括號或逗號。':String(error)
    }
  }
  el('#importLook').onclick=async()=>{
    const outcome=await importCard()
    if(outcome)took(outcome)
  }
  const equip=dialog.querySelector<HTMLButtonElement>('#equip')!
  const listLooks=()=>wall.show({model:fleetModel,skin:draft?.skin??starterId(fleetModel),disabled:cards.editing()})
  function show(){
    model=tab===2?fleetModel:card?.model??fleetModel
    const skin=paint().skin!
    const {spec,ratios,note}=modelCatalog[model],look=findSkin(skin)!
    applyPaint(0,paint())
    el('.bayLabel small').textContent='NO. '+String(ids.indexOf(model)+1).padStart(2,'0')+'  —  '+look.name
    el('.bayLabel strong').textContent=tab===2?spec.name:card?.name||spec.name
    fleet.forEach((b,i)=>b.setAttribute('aria-pressed',String(ids[i]===model)))
    views.forEach((b,i)=>b.setAttribute('aria-pressed',String(tab===i)))
    el('.specs').hidden=tab!==0
    el('.looks').hidden=tab!==2
    el('.collection').hidden=tab!==1
    el('#editPaint').hidden=tab===0||cards.editing()
    el('#editPaint').textContent=tab===1?'瀏覽造型':'改色並另存新造型'
    equip.hidden=tab===1&&!card
    equip.textContent=tab===2?'存成車輛卡':'設為出賽車輛'
    equip.disabled=tab===2&&cards.editing()
    fleet.forEach(button=>button.disabled=cards.editing())
    lockImports()
    if(tab===1||tab===2)cards.load()
    const stats=[
      ['極速',(spec.top*3.6).toFixed(1)+' km/h',ratios.top],['彎速',(spec.turn*3.6).toFixed(1)+' km/h',ratios.turn],
      ['馬力',spec.power,ratios.power],['重量',spec.mass,ratios.mass],['變道損失',formatLoss(spec.lanePenalty),ratios.lanePenalty],['側擦損失',formatLoss(spec.sideLoss),ratios.sideLoss]
    ]
    el('.specs').innerHTML=`<p>${note}</p><dl>${stats.map(([label,value,ratio])=>
      `<div><dt>${label}</dt><dd>${value}</dd><span style="--fill:${Number(ratio)*100}%"></span></div>`).join('')}</dl>`
    listLooks()
    showCrew()
    const source=dialog.querySelector<HTMLAnchorElement>('#lookSource')!
    const custom=skin?installed(skin):undefined
    source.hidden=!custom?.sourceUrl
    source.href=custom?.sourceUrl??''
    el('#removeLook').hidden=!custom||cards.editing()
    el('.lookMeta small').textContent=cards.editing()?'請先儲存或取消編輯。':
      previewCard&&draft?.skin===previewCard.skin.id?`正在預覽「${previewCard.name}」的造型`:
      draft?'適用車款 · '+spec.name:'目前預覽基礎版'
    el('.looks p').textContent=look?[look.author&&'作者｜'+look.author,look.description].filter(Boolean).join(' · '):''
    el('.catalog > [role=status]').textContent=''
  }
  function back(stored?:Paint){
    el('#leaveHangar').hidden=false
    if(stored)draft=stored
    el('.fleet').inert=false
    editing=false
    workshop.hidden=true
    workshop.replaceChildren()
    catalog.hidden=false
    show()
    if(stored)message.textContent='造型已加入收藏，可存成車輛卡。'
    el('#editPaint').focus()
  }
  el('#editPaint').onclick=()=>{
    if(tab===1){
      if(card){
        previewCard=card
        fleetModel=card.model
        base=baseLook(fleetModel)
        draft=carPaint(card)
      }
      tab=2
      show()
      wall.focus()
      return
    }
    el('#leaveHangar').hidden=true
    el('.fleet').inert=true
    editing=true
    catalog.hidden=true
    workshop.hidden=false
    editPaint(workshop,paint(),back)
    el('#cancelPaint').focus()
  }
  equip.onclick=async()=>{
    if(tab===2){
      const selected=paint(),names=previewCard?.animalNames
      previewCard=undefined
      tab=1
      show()
      try{await cards.create(selected,names)}
      catch(error){message.textContent=String(error)}
      return
    }
    const skin=active().skin!
    if(!setPlayerSkin(model,skin,active())){
      el('.catalog > [role=status]').textContent='無法儲存造型，請檢查瀏覽器儲存設定'
      return
    }
    if(card)rememberStory(cards.chosen(),card)
    choice=model
    dialog.close()
  }
  el('#leaveHangar').onclick=()=>dialog.close()
  dialog.oncancel=e=>{
    if(closeMenu()){
      e.preventDefault()
      el('#menuButton').focus()
    }else if(editing){
      e.preventDefault()
      back()
    }
  }
  dialog.onclose=()=>{
    wall.close()
    closeMenu()
    leave.remove()
    home.prepend(topbar)
    setSpin(false)
    hangarMusic(false)
    preview=showTour=undefined
    dialog.remove()
    finish(choice)
  }
  show()
  dialog.showModal()
  hangarMusic(true)
  showTour=()=>{
    if(editing||cards.editing()){
      message.textContent='請先儲存或取消編輯。'
      return
    }
    const before=tab
    const open=(next:number)=>{if(tab!==next)views[next].click()}
    playTour('hangar',hangarTour(open),()=>{if(dialog.open)open(before)})
  }
  if(tour && !seen('hangar'))showTour()
  preview=()=>{
    const now=performance.now()
    const dt=Math.min(now-lastFrame,100)/1000
    lastFrame=now
    if(spinning)yaw+=dt*Math.PI/12
    if(driving)elapsed+=dt
    previewPaint(paint(),area,yaw,zoom,elapsed,driving?dt:0,comparing?referenceYaw:undefined)
  }
}
