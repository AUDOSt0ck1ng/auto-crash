import {applyPaint} from '../rendering/scene'
import {hasRider,riderName} from './animalCard'
import {readDriver,ridersOf,withDriver,type CustomRider,type Driver} from './riders'
import {crewEditor} from './crewEditor'
import {helpHint} from '../ui/helpHint'
import {confirmRemoval} from './confirmRemoval'
import {exportCar} from './share'
import {stageSkin,clearPreview,savePreview} from './skinCard'
import type {Paint} from './paint'
import {carSkin,hasCarSkin,missingAnimals,nameAnimals,parseCarCard,unpackCar,maxCarBytes,type CarCard} from './carCard'
import {starterId,findSkin} from './looks'
import {models} from '../game/vehicles'
import {carGallery} from './carGallery'
import type {CarEntry} from './carFilter'
import {toggleFavorite} from './favoriteCars'
import {refreshStory} from './carStory'

type Entry=CarEntry
const api='/api/car-cards'
const key='auto-crash.carCards.v2'
async function request(path:string,method:string,card?:CarCard){
  const res=await fetch(api+path,{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(card)})
  if(!res.ok)throw Error('車輛卡操作失敗，請重新開啟格納庫')
  return res.json()
}

export function collection(panel:HTMLElement,current:()=>Paint,preview:(card?:CarCard)=>void){
  panel.innerHTML=`
    <div class="cardTools">
      <strong>我的收藏</strong>
      <button id="editCar" hidden>編輯</button>
      <details><summary aria-label="更多車輛卡操作"><svg width="18" height="4" viewBox="0 0 18 4" fill="currentColor" aria-hidden="true"><circle cx="3" cy="2" r="1.7"/><circle cx="9" cy="2" r="1.7"/><circle cx="15" cy="2" r="1.7"/></svg></summary>
        <div class="cardActions">
          <button id="importCar">匯入車輛卡</button>
          <button id="copyCar" hidden>另存新卡</button>
          <button id="exportCar" hidden>匯出／分享車輛卡</button>
          <button id="removeCar" hidden>刪除卡片</button>
        </div>
      </details>
    </div>
    <div class="carNow"></div>
    <div class="carBrowse"><button type="button" id="openCars" hidden>開啟圖鑑<b></b></button></div>
    <div class="cardInfo" hidden><p></p></div>
    <input type="file" accept=".json,application/json" hidden>
    <div class="missingLook" hidden>
      <p></p>
      <button type="button" id="baseOnly">使用起始造型</button>
      <button type="button" id="cancelLook">取消</button>
    </div>
    <form hidden>
      <strong></strong>
      <label>車名<input name="name" required maxlength="40" placeholder="替這台車取名"></label>
      <div class="cardRider">動物駕駛<div class="cardCrew"></div></div>
      <label>作者<input name="author" maxlength="40" placeholder="選填"></label>
      <label>簡介<textarea name="description" maxlength="200" placeholder="設計靈感或車輛故事"></textarea></label>
      <div class="paintRow"><button type="button" id="cancelCar">取消</button><button class="go" id="storeCar">儲存新卡</button></div>
    </form>
    <small role="status"></small>`
  const el=(selector:string)=>panel.querySelector<HTMLElement>(selector)!
  el('.cardTools strong').append(helpHint('可從「⋯」匯入車輛卡，或到「外觀造型」選好造型後，按「存成車輛卡」。'))
  const form=panel.querySelector('form')!,file=panel.querySelector<HTMLInputElement>('[type=file]')!
  let crew:Driver={},animalNames:CarCard['animalNames']
  function showCrew(){
    if(form.hidden)return
    crewEditor(el('.cardCrew'),crew,findSkin(current().skin!)?.rider,next=>{
      crew=next
      applyPaint(0,withDriver(current(),crew))
    },{uses:animalUses,names:animalNames})
  }
  const status=el('[role=status]')
  let entries:Entry[]=[],selected='',local=false,ready=false,busy=false
  const menu=panel.querySelector('details')!
  menu.onclick=e=>{if((e.target as Element).closest('button'))menu.open=false}
  menu.onkeydown=e=>{
    if(e.key==='Escape'&&menu.open){
      e.preventDefault()
      menu.open=false
      el('summary').focus()
    }
  }
  menu.addEventListener('focusout',e=>{
    if(!menu.contains(e.relatedTarget as Node|null))menu.open=false
  })
  let previous:Entry|undefined
  let pending:{card:CarCard,id?:string}|undefined
  function clearMissing(){
    pending=undefined
    el('.missingLook').hidden=true
  }
  function edit(active:boolean){
    clearMissing()
    menu.open=false
    form.hidden=!active
    el('.cardTools').hidden=el('.carNow').hidden=el('.carBrowse').hidden=active
    el('#editCar').hidden=!selected
    el('.cardInfo').hidden=active||!selected
    el('form strong').textContent=selected?'編輯卡片':'新增車輛卡'
  }
  function draw(){
    const now=el('.carNow'),entry=entries.find(({id})=>id===selected)
    el('#openCars').hidden=!entries.length
    el('#openCars b').textContent=String(entries.length)
    now.classList.toggle('chosen',!!entry)
    if(!entry){
      now.textContent=entries.length?'按「開啟圖鑑」挑一張車輛卡。':'還沒有收藏。請到「外觀造型」選擇造型，再按「存成車輛卡」。'
      return
    }
    const {card}=entry,look=hasCarSkin(card)?findSkin(card.skin.id):undefined
    now.style.setProperty('--body',look?.defaults.body??'var(--muted)')
    now.style.setProperty('--rim',look?.defaults.rim??'var(--line)')
    const info=document.createElement('small')
    info.textContent=[models[card.model].name,look?.name??'缺少造型',ridersOf(card).filter(hasRider).map(id=>riderName(id)).join('、'),
      ...missingAnimals(card).map(name=>'缺少動物「'+name+'」'),card.author].filter(Boolean).join(' · ')
    now.replaceChildren(card.name,info)
  }
  function open(card?:CarCard,id=''){
    selected=id
    el('.cardRider').hidden=!card
    crew=readDriver(card??{})
    animalNames=card?.animalNames
    edit(!!card&&!id)
    el('.cardInfo p').textContent=card?.description??''
    for(const field of ['name','author','description'] as const){
      const input=form.elements.namedItem(field) as HTMLInputElement
      input.value=card?.[field]??''
    }
    el('#storeCar').textContent=id?'更新卡片':'儲存新卡'
    el('#exportCar').hidden=el('#copyCar').hidden=el('#removeCar').hidden=!id
    status.textContent=''
    preview(card)
    showCrew()
    draw()
  }
  async function run(action:()=>Promise<void>){
    if(busy)return
    busy=true
    panel.inert=true
    try{await action()}
    catch(e){status.textContent=e instanceof Error?e.message:'無法讀寫車輛卡'}
    finally{busy=false;panel.inert=false
    }
  }
  async function load(){
    const res=await fetch(api,{cache:'no-store'})
    local=res.status===404||(res.ok&&res.headers.get('content-type')?.includes('text/html')===true)
    if(!local&&!res.ok)throw Error('無法讀取車輛卡')
    const data:Entry[]=local?JSON.parse(localStorage.getItem(key)??'[]'):await res.json()
    entries=[]
    let skipped=0
    for(const item of data){
      try{
        const card=parseCarCard(item.card)
        entries.push({id:item.id,card})
      }catch{skipped++}
    }
    if(skipped)status.textContent=skipped+' 張卡片無法讀取，請檢查造型 ID 或版本'
    ready=true
    draw()
  }
  function draft(){
    const {model,skin}=current()
    return nameAnimals(parseCarCard({...Object.fromEntries(new FormData(form)),version:2,...crew,animalNames,model,skin:carSkin(model,skin!)}))
  }
  async function save(id:string,card=draft()){
    await savePreview()
    const next:Entry=local?{id:id||crypto.randomUUID(),card}:await request(id?'/'+id:'',id?'PUT':'POST',card)
    const list=[next,...entries.filter(item=>item.id!==id)]
    if(local)localStorage.setItem(key,JSON.stringify(list))
    entries=list
    refreshStory(next.id,next.card)
    open(next.card,next.id)
    status.textContent='車輛卡已儲存'
  }
  form.onsubmit=e=>{e.preventDefault();void run(()=>save(selected))}
  function begin(card:CarCard){
    previous=entries.find(item=>item.id===selected)
    open(card)
  }
  el('#openCars').onclick=async()=>{
    if(busy)return
    const entry=await carGallery(entries,selected)
    if(entry)await run(async()=>accept(entry.card,entry.id))
  }
  el('#editCar').onclick=()=>{
    previous=entries.find(item=>item.id===selected)
    edit(true)
    showCrew()
    status.textContent=''
    el('[name=name]').focus()
  }
  el('#cancelCar').onclick=()=>{clearPreview();open(previous?.card,previous?.id)}
  el('#copyCar').onclick=()=>{
    begin(draft())
    panel.querySelector<HTMLInputElement>('[name=name]')!.select()
  }
  el('#removeCar').onclick=()=>run(async()=>{
    const entry=entries.find(item=>item.id===selected)
    if(!entry||!await confirmRemoval('刪除車輛卡',entry.card.name,'刪除後無法復原。這張卡使用的造型會保留在收藏中。'))return
    const list=entries.filter(item=>item.id!==selected)
    if(local)localStorage.setItem(key,JSON.stringify(list))
    else await request('/'+selected,'DELETE')
    entries=list
    try{toggleFavorite(selected,false)}catch{/* A favourite without its card is never shown. */}
    open()
  })
  el('#exportCar').onclick=()=>run(async()=>exportCar(draft(),selected))
  function imported(card:CarCard,id?:string){
    if(id){open(card,id);return}
    begin(card)
    status.textContent='已載入預覽，按「儲存新卡」加入收藏。'
  }
  el('#cancelLook').onclick=()=>{clearMissing();status.textContent=''}
  el('#baseOnly').onclick=()=>run(async()=>{
    if(!pending)return
    const {card,id}=pending
    const fallback={...card,rider:undefined,seat:undefined,passengers:undefined,skin:{id:starterId(card.model)}}
    if(id)await save(id,fallback)
    else imported(fallback)
  })
  el('#importCar').onclick=()=>file.click()
  file.onchange=()=>run(async()=>{
    const input=file.files?.[0]
    file.value=''
    if(!input)return
    if(input.size>maxCarBytes)throw Error('車輛卡上限為 56 KiB')
    accept(JSON.parse(await input.text()))
  })
  function accept(raw:unknown,id?:string){
    clearMissing()
    if(!id){
      const {card,skin}=unpackCar(raw)
      if(skin)stageSkin(skin)
      imported(card)
      if(skin)status.textContent='儲存新卡時會一併收藏造型「'+skin.name+'」。'
      return
    }
    const card=parseCarCard(raw)
    if(hasCarSkin(card)){open(card,id);return}
    pending={card,id}
    el('.missingLook').hidden=false
    el('.missingLook p').textContent='缺少造型「'+card.skin.name+'」，請匯入完整車輛卡或本機造型檔。'
    el('#baseOnly').textContent='改用起始造型並儲存'
  }
  async function animalUses(id:CustomRider){
    if(!ready)await ensureLoaded()
    if(!ready)throw Error('無法讀取車輛卡')
    return entries.filter(({card})=>ridersOf(card).includes(id)).length
  }
  let loading:Promise<void>|undefined
  const ensureLoaded=()=>loading??=run(load).finally(()=>{loading=undefined})
  return {
    animalUses,
    clearPreview,
    receive:async(data:CarCard)=>{
      if(!ready)await ensureLoaded()
      if(ready)await run(async()=>accept(data))
    },
    detachSkin:async(skin:string)=>{
      if(!ready||busy||!form.hidden)throw Error('請先完成車輛卡操作')
      busy=true
      try{
        for(const entry of entries){
          if(entry.card.skin.id!==skin)continue
          const card=withDriver(entry.card,{})
          card.skin={id:starterId(card.model)}
          if(!local)await request('/'+entry.id,'PUT',card)
          entry.card=card
        }
        if(local)localStorage.setItem(key,JSON.stringify(entries))
        const active=entries.find(e=>e.id===selected)
        if(active)open(active.card,selected)
      }finally{busy=false}
    },
    editing:()=>!form.hidden,
    chosen:()=>selected,
    // names are those of the car card the look comes from.
    create:async(paint:Paint,names?:CarCard['animalNames'])=>{
      if(!ready)await ensureLoaded()
      if(!ready||busy||!form.hidden)throw Error('請先完成車輛卡操作')
      begin({version:2,...readDriver(paint),...(names&&{animalNames:names}),name:findSkin(paint.skin!)!.name,model:paint.model,skin:carSkin(paint.model,paint.skin!)})
      panel.querySelector<HTMLInputElement>('[name=name]')!.select()
    },
    // Animals and skins may have come or gone since the cards were drawn.
    load:()=>{
      if(ready)draw()
      else void ensureLoaded()
    },
    reset:()=>{selected='';edit(false);status.textContent='';draw()
      for(const button of panel.querySelectorAll<HTMLButtonElement>('.cardActions button:not(#importCar)'))button.hidden=true
    }
  }
}
