import {discussions,exportLook} from './share'
import {downloadSkin,installed,installSkin,parseSkinCard,type SkinCard} from './skinCard'
import {collection} from './collection'
import type {CarCard} from './carCard'
import {hangarMusic} from '../audio/sound'
import {models} from '../game/vehicles'
import {applyPaint,previewPaint} from '../rendering/scene'
import {main,closeMenu} from '../ui/chrome'
import {skinsFor,findSkin} from './looks'
import {parsePaint,type Paint,type Model} from './paint'
import {editPaint,storePaint,playerPaint,playerSkin,setPlayerSkin} from './paintEditor'

const notes:Record<Model,string>={
  standard:'直線極速高，變道表現居中。適合當作比較其他車款的基準。',
  duck:'側擦不掉速，氣越飽動力越強。氣量低於 55% 時無法發動技能。',
  agile:'彎速最高，變道損失最小。直線極速較低，側擦也更吃虧。',
  jeep:'四輪驅動，不甩尾也不打滑。馬力和重量都居首位，橫向移動較慢。'
}
const ids=Object.keys(models) as Model[]
let preview:(()=>void)|undefined
export function renderEditor(){
  if(!preview)return false
  preview()
  return true
}

export function openHangar(current:Model,finish:(choice:Model)=>void){
  let model=current,choice=current
  let card:CarCard|undefined,draft:Paint|undefined,original:Paint|undefined
  const base=()=>card?.paint??playerPaint(model)
  const active=()=>card?(card.applied&&card.special)||card.paint:playerPaint(model,playerSkin(model))
  const paint=()=>tab===2?draft??base():active()
  let tab=0,editing=false,yaw=-.7,zoom=1
  const dialog=document.createElement('dialog')
  dialog.id='paintEditor'
  dialog.setAttribute('aria-label','格納庫')
  dialog.innerHTML=`
    <div class="turntable">
      <div class="bayLabel"><small></small><strong></strong></div>
      <div class="lens"><button aria-label="縮小">−</button><button aria-label="重設視角">100%</button><button aria-label="放大">＋</button></div>
      <small>左右拖曳或按 ← → 旋轉 · 滾輪縮放</small>
    </div>
    <div class="palette">
      <div class="catalog">
        <div class="hangarTitle"><strong>格納庫</strong><b>HANGAR</b></div>
        <div class="paintRow views"><button>車輛資訊</button><button>車輛卡</button><button>特殊外觀</button></div>
        <a class="community" href="${discussions}" target="_blank" rel="noopener noreferrer">瀏覽社群 ↗</a>
        <section class="collection" hidden></section>
        <section class="specs"></section>
        <section class="looks">
          <label for="lookCar">車輛卡</label>
          <select id="lookCar" disabled><option>載入收藏中…</option></select>
          <label for="lookChoice">造型</label>
          <span class="lookHelp" tabindex="0" aria-describedby="lookHint">?<span role="tooltip" id="lookHint">可選造型取決於目前車輛卡的車款。</span></span>
          <select id="lookChoice" aria-label="預覽造型"></select>
          <button id="importLook">匯入造型</button>
          <input id="lookFile" type="file" accept=".json,application/json" hidden>
          <button id="downloadLook">從 GitHub 下載</button>
          <p></p>
          <a id="lookSource" target="_blank" rel="noopener noreferrer">查看原文</a>
          <button id="exportLook">匯出／分享造型</button>
          <button id="copyLook">以目前配色另存新造型</button>
          <small></small>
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
  const select=dialog.querySelector<HTMLSelectElement>('#lookChoice')!
  const [minus,reset,plus]=dialog.querySelectorAll<HTMLButtonElement>('.lens button')
  function scale(delta:number){
    zoom=Math.min(1.6,Math.max(.65,zoom+delta))
    reset.textContent=Math.round(zoom*100)+'%'
  }
  minus.onclick=()=>scale(-.1)
  plus.onclick=()=>scale(.1)
  reset.onclick=()=>{yaw=-.7;zoom=1;scale(0)}
  area.onwheel=e=>{e.preventDefault();scale(-Math.sign(e.deltaY)*.05)}
  area.onpointerdown=e=>{
    if(!(e.target as Element).closest('button'))area.setPointerCapture(e.pointerId)
  }
  area.onpointermove=e=>{if(area.hasPointerCapture(e.pointerId))yaw+=e.movementX*.012}
  dialog.onkeydown=e=>{
    if((e.target as Element).matches('input,textarea,select'))return
    if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
      e.preventDefault()
      yaw+=e.key==='ArrowLeft'?-.22:.22
    }
  }
  const cards=collection(el('.collection'),dialog.querySelector<HTMLSelectElement>('#lookCar')!,()=>({paint:base(),special:card?.special,specialOriginal:card?.specialOriginal,applied:card?.applied}),next=>{
    card=next
    draft=card?.applied?card.special:undefined
    original=card?.specialOriginal
    if(next)model=next.paint.model
    if(dialog.open)show()
  })
  const fleet=ids.map(id=>{
    const button=document.createElement('button')
    button.textContent=models[id].name
    if(id===current)button.dataset.current='出賽'
    button.onclick=()=>{
      if(editing)return
      card=undefined
      cards.reset()
      model=id
      draft=undefined
      original=undefined
      show()
    }
    el('.fleet').append(button)
    return button
  })
  const views=dialog.querySelectorAll<HTMLButtonElement>('.views button')
  views.forEach((button,i)=>button.onclick=()=>{
    tab=i
    draft=card?.applied?card.special:undefined
    original=card?.specialOriginal
    show()
  })
  select.onchange=()=>{
    original=card?.special?.skin===select.value?card.specialOriginal:undefined
    draft=card?.special?.skin===select.value?card.special:playerPaint(model,select.value)
    show()
  }
  const lookFile=dialog.querySelector<HTMLInputElement>('#lookFile')!
  const message=el('.catalog > [role=status]')
  function useSkin(definition:SkinCard){
    installSkin(definition)
    if(!cards.canApply()||definition.model!==model){
      message.textContent='「'+definition.name+'」已加入本機收藏，可套用至「'+models[definition.model].name+'」車輛卡。'
      return
    }
    original=undefined
    draft=parsePaint({version:1,model,skin:definition.id,colors:definition.defaults})
    show()
    message.textContent='已加入本機收藏，按「套用」儲存到車輛卡。'
  }
  el('#exportLook').onclick=()=>{
    if(draft?.skin)exportLook(draft,installed(draft.skin))
  }
  el('#copyLook').onclick=()=>{if(draft)exportLook(draft)}
  el('#downloadLook').onclick=async()=>{
    const url=prompt('請貼上GitHub 造型檔的直接下載連結')
    if(!url)return
    const target=card
    message.textContent='正在下載造型…'
    try{
      const definition=await downloadSkin(url.trim())
      if(card===target&&tab===2&&dialog.open)useSkin(definition)
    }catch(error){message.textContent='無法下載造型，請確認網址或改用檔案匯入。'+String(error)}
  }
  el('#importLook').onclick=()=>lookFile.click()
  lookFile.onchange=async()=>{
    const file=lookFile.files?.[0],target=card
    lookFile.value=''
    if(!file)return
    try{
      if(file.size>16384)throw Error('造型檔上限為 16 KB')
      const raw=JSON.parse(await file.text())
      if(card!==target||tab!==2)return
      if(!raw?.id)throw Error('請選擇造型檔案')
      useSkin(parseSkinCard(raw))
    }catch(error){
      el('.catalog > [role=status]').textContent=error instanceof SyntaxError?'無法讀取造型檔':String(error)
    }
  }
  const equip=dialog.querySelector<HTMLButtonElement>('#equip')!
  function isApplied(){
    const saved=card?.special
    return !!(card?.applied&&saved&&draft&&saved.skin===draft.skin&&
      JSON.stringify(card.specialOriginal)===JSON.stringify(original)&&
      JSON.stringify(saved.colors)===JSON.stringify(draft.colors))
  }
  function show(){
    const skin=paint().skin
    const available=cards.canApply()
    const spec=models[model],list=available?skinsFor(model):[],look=skin?findSkin(skin):undefined
    applyPaint(0,paint())
    el('.bayLabel small').textContent='NO. '+String(ids.indexOf(model)+1).padStart(2,'0')+'  —  '+(look?.name??'原廠造型')
    el('.bayLabel strong').textContent=card?.name||spec.name
    fleet.forEach((b,i)=>b.setAttribute('aria-pressed',String(ids[i]===model)))
    views.forEach((b,i)=>b.setAttribute('aria-pressed',String(tab===i)))
    el('.specs').hidden=tab!==0
    el('.looks').hidden=tab!==2
    el('.collection').hidden=tab!==1
    el('#editPaint').hidden=tab===0||(tab===2&&(!available||!draft))
    el('#editPaint').textContent=tab===2?'編輯特殊外觀塗裝':'編輯原車塗裝'
    equip.textContent=tab===2?(isApplied()?'解除套用':'套用'):'設為出賽車輛'
    equip.disabled=tab===2&&(!available||!draft)
    if(tab===1||tab===2)cards.load()
    const stats=[
      ['極速',(spec.top*3.6).toFixed(1)+' km/h'],['彎速',(spec.turn*3.6).toFixed(1)+' km/h'],
      ['馬力',spec.power],['重量',spec.mass],['變道損失',spec.lanePenalty*100+'%'],['側擦損失',spec.sideLoss*100+'%']
    ]
    const ratios=[spec.top,spec.turn,spec.power,spec.mass,spec.lanePenalty,spec.sideLoss].map((v,i)=>
      v/Math.max(...Object.values(models).map(m=>[m.top,m.turn,m.power,m.mass,m.lanePenalty,m.sideLoss][i])))
    el('.specs').innerHTML=`<p>${notes[model]}</p><dl>${stats.map(([label,value],i)=>
      `<div><dt>${label}</dt><dd>${value}</dd><span style="--fill:${ratios[i]*100}%"></span></div>`).join('')}</dl>`
    const placeholder=new Option(!available?'請先選擇車輛卡':list.length?'請選擇特殊外觀':'目前沒有特殊外觀','')
    placeholder.disabled=true
    select.replaceChildren(placeholder,...list.map(s=>new Option(s.name,s.id)))
    select.value=skin??''
    select.disabled=!list.length
    el('#exportLook').hidden=!available||!draft
    const source=dialog.querySelector<HTMLAnchorElement>('#lookSource')!
    const custom=skin?installed(skin):undefined
    source.hidden=!custom?.sourceUrl
    source.href=custom?.sourceUrl??''
    el('#copyLook').hidden=!available||!draft||!custom
    el('.looks > small').textContent=!available?cards.editing()?'請先到「車輛卡」儲存或取消編輯。':'選擇車輛卡後，就能預覽適用的造型。':
      isApplied()?'已套用「'+look?.name+'」。解除後會恢復原車塗裝。':'按「套用」儲存到這張車輛卡，原車塗裝會保留。'
    el('.looks p').textContent=look?[look.author&&'作者｜'+look.author,look.description].filter(Boolean).join(' · '):''
    el('.catalog > [role=status]').textContent=''
  }
  function back(stored?:Paint,source?:Paint){
    el('#leaveHangar').hidden=false
    if(stored&&tab===2){draft=stored;original=source}
    else if(stored&&card){
      card={...card,paint:stored}
      tab=1
    }
    el('.fleet').inert=false
    editing=false
    workshop.hidden=true
    workshop.replaceChildren()
    catalog.hidden=false
    show()
    if(stored)el('.catalog > [role=status]').textContent=tab===2?'配色已預覽，按「套用」儲存':card?'配色已預覽，請儲存或更新卡片':'塗裝已儲存'
    if(tab===1&&card&&stored)cards.editPaint()
    else el('#editPaint').focus()
  }
  el('#editPaint').onclick=()=>{
    el('#leaveHangar').hidden=true
    el('.fleet').inert=true
    editing=true
    catalog.hidden=true
    workshop.hidden=false
    editPaint(workshop,model,tab===2?draft?.skin:undefined,back,tab===2?draft:card?.paint,tab===2?original:undefined)
    el('#cancelPaint').focus()
  }
  async function applyLook(applied:boolean){
    if(!card||!cards.canApply())return
    dialog.inert=true
    try{
      await cards.apply({...card,special:applied?draft:card.special,specialOriginal:original,applied})
      if(!applied){draft=undefined;show()}
      el('.catalog > [role=status]').textContent=applied?'已套用到車輛卡':'已解除套用，恢復原車塗裝'
    }catch{el('.catalog > [role=status]').textContent='無法儲存特殊外觀，請重試'}
    finally{dialog.inert=false}
  }
  equip.onclick=()=>{
    if(tab===2)return applyLook(!isApplied())
    const skin=active().skin
    if(card){
      try{storePaint(card.paint);if(card.applied&&card.special)storePaint(card.special)}
      catch{el('.catalog > [role=status]').textContent='無法儲存配色';return}
    }
    if(skin!==playerSkin(model)&&!setPlayerSkin(model,skin)){
      el('.catalog > [role=status]').textContent='無法儲存造型，請檢查瀏覽器儲存設定'
      return
    }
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
    closeMenu()
    leave.remove()
    home.prepend(topbar)
    hangarMusic(false)
    preview=undefined
    dialog.remove()
    finish(choice)
  }
  show()
  dialog.showModal()
  hangarMusic(true)
  preview=()=>previewPaint(paint(),area,yaw,zoom)
}
