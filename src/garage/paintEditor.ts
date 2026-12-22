import {defaultPaint,labels,parsePaint,zones,type Model,type Paint} from './paint'
import {applyPaint,previewPaint} from '../rendering/scene'
import {models} from '../game/vehicles'
import {template,fits,findSkin} from './looks'

const presets=[
  ['草莓牛奶','#ff83aa','#fff5e6'],
  ['黑金暴徒','#20212c','#ffc64a'],
  ['豆腐外送','#fff9e6','#202733'],
  ['薄荷巧克力','#66e6be','#572f25'],
  ['賽博龐克','#8738e0','#2cffff'],
  ['違規停車','#ffce17','#1d2330']
]
// The model's own paint and each skin's colours are kept apart, so neither overwrites the other.
const key=(model:Model,skin?:string)=>'auto-crash.paint.'+model+(skin===undefined?'':'.'+skin)
const saved=new Map<string,Paint>()
export function playerPaint(model:Model,skin?:string){
  const id=key(model,skin)
  if(!saved.has(id)){
    let paint=defaultPaint(model,skin)
    try{
      const raw=localStorage.getItem(id)
      if(raw)paint=parsePaint(JSON.parse(raw),model,skin)
    }catch{ /* A damaged or unavailable store does not block the game. */ }
    saved.set(id,paint)
  }
  return saved.get(id)!
}

// The skin the player wears on each model; none means the model's own paint.
const skinKey=(model:Model)=>'auto-crash.skin.'+model
export function playerSkin(model:Model){
  try{
    const skin=localStorage.getItem(skinKey(model))
    // A skin that was removed or belongs to another model falls back to the model's paint.
    return skin!==null && fits(skin,model)?skin:undefined
  }catch{return undefined}
}
export function setPlayerSkin(model:Model,skin?:string){
  if(skin!==undefined && !fits(skin,model))throw new RangeError('造型不屬於這個車款')
  try{
    if(skin===undefined)localStorage.removeItem(skinKey(model))
    else localStorage.setItem(skinKey(model),skin)
    return true
  }catch{return false}
}
// What the player's car looks like on this model: the chosen skin's colours, else the paint.
export const playerLook=(model:Model)=>playerPaint(model,playerSkin(model))

let preview:(()=>void)|undefined
export function renderEditor(){
  if(!preview)return false
  preview()
  return true
}

// Edits the colours of whatever the car wears now: the chosen skin's template, else the paint.
export function editPaint(model:Model,onClose:()=>void){
  const skin=playerSkin(model)
  const dialog=document.createElement('dialog')
  dialog.id='paintEditor'
  dialog.setAttribute('aria-label','車輛塗裝')
  dialog.innerHTML=`
    <div class="turntable"><small>左右拖曳旋轉 · ← →</small></div>
    <div class="palette">
      <div class="paintRow"><strong>${models[model].name} · ${skin===undefined?'塗裝':findSkin(skin)!.name+' 配色'}</strong><button id="cancelPaint" aria-label="取消">✕</button></div>
      <div class="presets"></div>
      <div class="zones"></div>
      <div class="paintRow"><button id="shuffle">隨機配色</button><button id="resetPaint">恢復預設</button></div>
      <details><summary>JSON 匯入與匯出</summary>
        <textarea aria-label="塗裝 JSON" spellcheck="false"></textarea>
        <div class="paintRow"><button id="pastePaint">套用文字</button><button id="loadPaint">讀取檔案</button><button id="exportPaint">匯出檔案</button></div>
        <input type="file" accept=".json,application/json" hidden>
      </details>
      <small role="status"></small>
      <button id="savePaint" class="go">儲存塗裝</button>
    </div>`
  document.querySelector('main')!.append(dialog)
  const area=dialog.querySelector<HTMLElement>('.turntable')!
  const status=dialog.querySelector<HTMLElement>('[role=status]')!
  const json=dialog.querySelector('textarea')!
  const file=dialog.querySelector<HTMLInputElement>('input[type=file]')!
  const button=(id:string)=>dialog.querySelector<HTMLButtonElement>('#'+id)!
  let yaw=-.7
  area.onpointerdown=e=>area.setPointerCapture(e.pointerId)
  area.onpointermove=e=>{if(area.hasPointerCapture(e.pointerId))yaw+=e.movementX*.012}
  dialog.onkeydown=e=>{
    if(e.target instanceof HTMLInputElement||e.target===json)return
    if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
      e.preventDefault()
      yaw+=e.key==='ArrowLeft'?-.22:.22
    }
  }
  let draft=structuredClone(playerPaint(model,skin))
  const controls=zones(model,skin).map(zone=>{
    const label=document.createElement('label')
    label.innerHTML=`<input type="color"><span>${labels[zone]}<small></small></span>`
    dialog.querySelector('.zones')!.append(label)
    const input=label.querySelector('input')!
    input.oninput=()=>{draft.colors[zone]=input.value;update()}
    return {zone,input,text:label.querySelector('small')!}
  })
  function update(){
    applyPaint(0,draft)
    for(const {zone,input,text} of controls)text.textContent=input.value=draft.colors[zone]!
    json.value=JSON.stringify(draft,null,2)
    status.textContent=''
  }
  for(const [name,base,accent] of presets){
    const preset=document.createElement('button')
    preset.innerHTML=`<span style="background:linear-gradient(120deg,${base} 60%,${accent} 60%)"></span>${name}`
    preset.onclick=()=>{
      draft=defaultPaint(model,skin)
      for(const zone of zones(model,skin)){
        if(zone==='glass'||zone==='frame'||zone==='wingLight')continue
        draft.colors[zone]=zone==='body'||(zone==='roof'&&['standard','jeep'].includes(template(model,skin).body))?base:accent
      }
      update()
    }
    dialog.querySelector('.presets')!.append(preset)
  }
  button('shuffle').onclick=()=>{
    for(const zone of zones(model,skin))draft.colors[zone]='#'+Math.floor(Math.random()*0x1000000).toString(16).padStart(6,'0')
    update()
  }
  button('resetPaint').onclick=()=>{draft=defaultPaint(model,skin);update()}
  function load(raw:string){
    try{
      draft=parsePaint(JSON.parse(raw),model,skin)
      update()
      status.textContent='已套用預覽，儲存後生效'
    }catch(error){
      status.textContent=error instanceof SyntaxError?'JSON 格式錯誤':String(error)
    }
  }
  button('pastePaint').onclick=()=>load(json.value)
  button('loadPaint').onclick=()=>file.click()
  file.onchange=async()=>{
    const selected=file.files?.[0]
    if(!selected)return
    file.value=''
    if(selected.size>16384){status.textContent='請選擇小於 16 KB 的塗裝檔';return}
    try{
      const raw=await selected.text()
      if(dialog.open)load(raw)
    }catch{status.textContent='無法讀取檔案'}
  }
  button('exportPaint').onclick=()=>{
    const link=document.createElement('a')
    link.href='data:application/json;charset=utf-8,'+encodeURIComponent(JSON.stringify(draft,null,2))
    link.download='auto-crash-'+model+(skin===undefined?'':'-'+skin)+'.json'
    link.click()
  }
  button('savePaint').onclick=()=>{
    try{localStorage.setItem(key(model,skin),JSON.stringify(draft))}
    catch{status.textContent='瀏覽器無法儲存，請先匯出檔案';return}
    saved.set(key(model,skin),draft)
    dialog.close()
  }
  button('cancelPaint').onclick=()=>dialog.close()
  dialog.onclose=()=>{
    preview=undefined
    dialog.remove()
    applyPaint(0,playerLook(model))
    onClose()
  }
  update()
  dialog.showModal()
  preview=()=>previewPaint(draft,area,yaw)
}
