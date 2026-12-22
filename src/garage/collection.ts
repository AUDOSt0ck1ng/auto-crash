import {exportCar} from './share'
import {downloadSkin,installed,installSkin,skinRef,type SkinRef} from './skinCard'
import {parsePaint} from './paint'
import {parseCarCard,type CarCard} from './carCard'
import {models} from '../game/vehicles'

type Entry={id:string,card:CarCard}
const api='/api/car-cards'
const key='auto-crash.carCards'
async function request(path:string,method:string,card?:CarCard){
  const res=await fetch(api+path,{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(card)})
  if(!res.ok)throw Error('車輛卡操作失敗，請重新開啟格納庫')
  return res.json()
}

export function collection(panel:HTMLElement,picker:HTMLSelectElement,current:()=>Pick<CarCard,'paint'|'special'|'specialOriginal'|'applied'>,preview:(card?:CarCard)=>void){
  panel.innerHTML=`
    <div class="cardTools">
      <strong>我的收藏</strong><button id="newCar">＋ 新增</button>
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
    <div class="carShelf"></div>
    <div class="cardInfo" hidden><p></p></div>
    <input type="file" accept=".json,application/json" hidden>
    <div class="missingLook" hidden>
      <p></p><a target="_blank" rel="noopener noreferrer">查看原文</a>
      <button type="button" id="getLook">下載造型</button>
      <button type="button" id="baseOnly">使用原車塗裝</button>
      <button type="button" id="cancelLook">取消</button>
    </div>
    <form hidden>
      <strong></strong>
      <label>車名<input name="name" required maxlength="40" placeholder="替這台車取名"></label>
      <label>作者<input name="author" maxlength="40" placeholder="選填"></label>
      <label>簡介<textarea name="description" maxlength="200" placeholder="設計靈感或車輛故事"></textarea></label>
      <div class="paintRow"><button type="button" id="cancelCar">取消</button><button class="go" id="storeCar">儲存新卡</button></div>
    </form>
    <small role="status"></small>`
  const el=(selector:string)=>panel.querySelector<HTMLElement>(selector)!
  const form=panel.querySelector('form')!,file=panel.querySelector<HTMLInputElement>('[type=file]')!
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
  let pending:{raw:CarCard,ref:SkinRef}|undefined
  function clearMissing(){
    pending=undefined
    el('.missingLook').hidden=true
  }
  function edit(active:boolean){
    clearMissing()
    menu.open=false
    form.hidden=!active
    picker.disabled=active||!entries.length
    el('.cardTools').hidden=el('.carShelf').hidden=active
    el('#editCar').hidden=!selected
    el('.cardInfo').hidden=active||!selected
    el('form strong').textContent=selected?'編輯卡片':'新增車輛卡'
  }
  picker.onchange=()=>{
    const entry=entries.find(item=>item.id===picker.value)
    if(entry&&!busy&&form.hidden)open(entry.card,entry.id)
    else picker.value=selected
  }
  function draw(){
    const hint=entries.length?'請選擇車輛卡':ready?'尚無收藏，請先新增車輛卡':'載入收藏中…'
    const placeholder=new Option(hint,'')
    placeholder.disabled=true
    const counts=new Map<string,number>()
    const labels=new Map<string,string>()
    for(const {id,card} of [...entries].sort((a,b)=>a.id.localeCompare(b.id))){
      const label=card.name+' · '+models[card.paint.model].name
      const count=(counts.get(label)??0)+1
      counts.set(label,count)
      labels.set(id,label+(count>1?' ('+count+')':''))
    }
    picker.replaceChildren(placeholder,...entries.map(({id})=>new Option(labels.get(id),id)))
    picker.value=selected
    picker.disabled=!entries.length||!form.hidden
    const shelf=el('.carShelf')
    shelf.replaceChildren()
    if(!entries.length)shelf.textContent='還沒有收藏。將展示中的車輛存成第一張卡吧！'
    for(const {id,card} of entries){
      const button=document.createElement('button')
      button.setAttribute('aria-pressed',String(selected===id))
      button.style.setProperty('--body',card.paint.colors.body)
      button.style.setProperty('--rim',card.paint.colors.rim)
      const info=document.createElement('small')
      info.textContent=[models[card.paint.model].name,card.author].filter(Boolean).join(' · ')
      button.append(card.name,info)
      button.onclick=()=>{if(!busy)open(card,id)}
      shelf.append(button)
    }
  }
  function open(card?:CarCard,id=''){
    selected=id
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
    draw()
  }
  async function run(action:()=>Promise<void>){
    if(busy)return
    busy=true
    picker.inert=panel.inert=true
    try{await action()}
    catch(e){status.textContent=e instanceof Error?e.message:'無法讀寫車輛卡'}
    finally{busy=false;picker.inert=panel.inert=false
      if(!ready)picker.replaceChildren(new Option('載入失敗，請重新開啟格納庫',''))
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
        if(card.definition)installSkin(card.definition,false)
        entries.push({id:item.id,card})
      }catch{skipped++}
    }
    if(skipped)status.textContent=skipped+' 張卡片無法讀取，請檢查造型 ID 或版本'
    ready=true
    draw()
  }
  function draft(){
    return parseCarCard({...Object.fromEntries(new FormData(form)),version:1,...current()})
  }
  async function save(id:string,card=draft()){
    const next:Entry=local?{id:id||crypto.randomUUID(),card}:await request(id?'/'+id:'',id?'PUT':'POST',card)
    const list=[next,...entries.filter(item=>item.id!==id)]
    if(local)localStorage.setItem(key,JSON.stringify(list))
    entries=list
    open(next.card,next.id)
    status.textContent='車輛卡已儲存'
  }
  form.onsubmit=e=>{e.preventDefault();void run(()=>save(selected))}
  function begin(card:CarCard){
    previous=entries.find(item=>item.id===selected)
    open(card)
  }
  el('#editCar').onclick=()=>{
    previous=entries.find(item=>item.id===selected)
    edit(true)
    status.textContent=''
    el('[name=name]').focus()
  }
  el('#cancelCar').onclick=()=>open(previous?.card,previous?.id)
  el('#copyCar').onclick=()=>{
    begin(draft())
    panel.querySelector<HTMLInputElement>('[name=name]')!.select()
  }
  el('#newCar').onclick=()=>{
    begin({version:1,name:'',author:'',description:'',...current()})
    el('[name=name]').focus()
  }
  el('#removeCar').onclick=()=>run(async()=>{
    if(!selected||!confirm('確定刪除這張車輛卡？'))return
    const list=entries.filter(item=>item.id!==selected)
    if(local)localStorage.setItem(key,JSON.stringify(list))
    else await request('/'+selected,'DELETE')
    entries=list
    open()
  })
  el('#exportCar').onclick=()=>run(async()=>{
    const card=draft()
    if(!card.applied){
      delete card.special
      delete card.specialOriginal
      delete card.applied
    }
    const ref=card.applied&&card.definition?skinRef(card.definition):undefined
    delete card.definition
    exportCar({...card,skinRef:ref})
  })
  function imported(raw:unknown){
    begin(parseCarCard(raw))
    status.textContent='已載入預覽，按「儲存新卡」加入收藏。'
  }
  el('#cancelLook').onclick=()=>{clearMissing();status.textContent=''}
  el('#baseOnly').onclick=()=>run(async()=>{
    if(!pending)return
    const {version,name,author,description,paint}=pending.raw
    imported({version,name,author,description,paint})
  })
  el('#getLook').onclick=()=>run(async()=>{
    if(!pending)return
    const {raw,ref}=pending
    if(!ref.downloadUrl)return
    status.textContent='正在下載造型…'
    const definition=await downloadSkin(ref.downloadUrl,ref.model)
    if(pending?.raw!==raw)return
    if(definition.id!==ref.id||definition.revision!==ref.revision)throw Error('造型 ID 或版本與車輛卡不符')
    const card=parseCarCard({...raw,definition})
    installSkin(definition)
    imported(card)
  })
  el('#importCar').onclick=()=>file.click()
  file.onchange=()=>run(async()=>{
    const input=file.files?.[0]
    file.value=''
    if(!input)return
    if(input.size>16384)throw Error('車輛卡上限為 16 KB')
    clearMissing()
    const raw=JSON.parse(await input.text())
    if(raw?.definition!==undefined)throw Error('請使用匯出的車輛卡')
    if(raw?.skinRef!==undefined){
      const ref=skinRef(raw.skinRef)
      const base=parsePaint(raw.paint)
      if(base.skin||ref.model!==base.model||raw.special?.skin!==ref.id||raw.applied!==true)
        throw Error('造型與車輛卡不符')
      const localSkin=installed(ref.id)
      if(localSkin?.revision!==ref.revision||localSkin.model!==ref.model){
        pending={raw,ref}
        el('.missingLook').hidden=false
        el('.missingLook p').textContent='缺少相符造型「'+ref.name+'」 · '+models[ref.model].name+(ref.author?' · '+ref.author:'')
        const source=panel.querySelector<HTMLAnchorElement>('.missingLook a')!
        source.hidden=!ref.sourceUrl
        source.href=ref.sourceUrl??''
        el('#getLook').hidden=!ref.downloadUrl||!!localSkin
        status.textContent=localSkin?'本機已有不同版本，將保留既有收藏。':ref.downloadUrl?'可從 GitHub 下載這個造型。':'請先匯入造型卡，或使用原車塗裝。'
        return
      }
    }
    imported(raw)
  })
  return {
    editing:()=>!form.hidden,
    canApply:()=>!!selected&&form.hidden,
    apply:async(card:CarCard)=>{
      if(!selected||!form.hidden||busy)return
      busy=true
      try{await save(selected,parseCarCard(card))}
      finally{busy=false}
    },
    load:()=>{if(!ready)void run(load)},
    editPaint:()=>{
      if(form.hidden)el('#editCar').click()
      el('#storeCar').focus()
    },
    reset:()=>{selected='';edit(false);status.textContent='';draw()
      for(const button of panel.querySelectorAll<HTMLButtonElement>('.cardActions button:not(#importCar)'))button.hidden=true
    }
  }
}
