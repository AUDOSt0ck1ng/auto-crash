import {readDriver,type Driver,type Seat} from './riders'
import {seatEditor} from './seatEditor'
import {defaultPaint,labels,parsePaint,zones,type Model,type Paint} from './paint'
import {applyPaint} from '../rendering/scene'
import {models} from '../game/vehicles'
import {asLook,saveVariant} from './skinCard'
import {starterId,template,fits,findSkin} from './looks'

const presets=[
  ['草莓牛奶','#ff83aa','#fff5e6'],
  ['黑金暴徒','#20212c','#ffc64a'],
  ['豆腐外送','#fff9e6','#202733'],
  ['薄荷巧克力','#66e6be','#572f25'],
  ['賽博龐克','#8738e0','#2cffff'],
  ['違規停車','#ffce17','#1d2330']
]
const skinKey=(model:Model)=>'auto-crash.skin.'+model
export function playerSkin(model:Model){
  try{
    const id=localStorage.getItem(skinKey(model))
    if(id&&fits(id,model))return id
  }catch{ /* No saved preference. */ }
  return starterId(model)
}
export async function migratePaint(model:Model){
  try{
    const id=localStorage.getItem(skinKey(model))
    const skin=id&&fits(id,model)?id:undefined
    const legacy='auto-crash.paint.'+model+(skin?'.'+skin:'')
    const raw=localStorage.getItem(legacy)
    if(raw){
      const look=await asLook(parsePaint(JSON.parse(raw),model,skin),models[model].name+' · 舊配色')
      localStorage.setItem(skinKey(model),look.skin)
      localStorage.removeItem(legacy)
    }
  }catch{ /* Keep the legacy paint for a later retry. */ }
}
// Pass a driver to replace the stored one. Leave it out to keep it.
export function setPlayerSkin(model:Model,skin:string,driver?:Driver){
  if(!fits(skin,model))throw new RangeError('造型不屬於這個車款')
  try{
    if(driver){
      const {rider,...seats}=readDriver(driver),key='auto-crash.rider.'+skin,crewKey='auto-crash.crew.'+skin
      if(rider)localStorage.setItem(key,rider)
      else localStorage.removeItem(key)
      if(rider&&(seats.seat||seats.passengers))localStorage.setItem(crewKey,JSON.stringify(seats))
      else localStorage.removeItem(crewKey)
    }
    localStorage.setItem(skinKey(model),skin)
    return true
  }catch{return false}
}
export function playerLook(model:Model){
  const skin=playerSkin(model),paint=defaultPaint(model,skin)
  try{
    const id=localStorage.getItem('auto-crash.rider.'+skin)
    if(id){
      Object.assign(paint,readDriver({rider:id}))
      Object.assign(paint,readDriver({...JSON.parse(localStorage.getItem('auto-crash.crew.'+skin)??'{}'),rider:id}))
    }
  }catch{ /* A stale preference must not prevent equipping the skin. */ }
  return paint
}

export function editPaint(panel:HTMLElement,initial:Paint,back:(paint?:Paint)=>void){
  const {model,skin}=initial
  panel.innerHTML=`
      <div class="paintRow"><strong>${models[model].name} · 新增造型</strong><button id="cancelPaint">取消</button></div>
      <label class="variantName">造型名稱<input maxlength="40" required></label>
      <details class="seatDetails">
        <summary>駕駛座設定</summary>
        <small>以動物預覽位置。駕駛由車輛卡指定。</small>
        <div class="skinSeat"></div>
      </details>
      <div class="presets"></div>
      <div class="zones"></div>
      <div class="paintRow"><button id="shuffle">隨機配色</button><button id="resetPaint">恢復預設</button></div>
      <small role="status"></small>
      <button id="savePaint" class="go">另存新造型</button>
    `
  const status=panel.querySelector<HTMLElement>('[role=status]')!
  const button=(id:string)=>panel.querySelector<HTMLButtonElement>('#'+id)!
  const name=panel.querySelector<HTMLInputElement>('.variantName input')!
  name.value=(findSkin(skin!)!.name.slice(0,35)+' · 改色')
  const draft=structuredClone(initial)
  let seat:Seat|undefined=initial.seat??findSkin(skin!)?.rider
  const controls=zones(model,skin).map(zone=>{
    const label=document.createElement('label')
    label.innerHTML=`<input type="color"><span>${labels[zone]}<small></small></span>`
    panel.querySelector('.zones')!.append(label)
    const input=label.querySelector('input')!
    input.oninput=()=>{draft.colors[zone]=input.value;update()}
    return {zone,input,text:label.querySelector('small')!}
  })
  function update(){
    applyPaint(0,{...draft,rider:initial.rider??'fox'},seat??null)
    for(const {zone,input,text} of controls)text.textContent=input.value=draft.colors[zone]!
    status.textContent=''
  }
  for(const [name,base,accent] of presets){
    const preset=document.createElement('button')
    preset.innerHTML=`<span style="background:linear-gradient(120deg,${base} 60%,${accent} 60%)"></span>${name}`
    preset.onclick=()=>{
      draft.colors=defaultPaint(model,skin).colors
      for(const zone of zones(model,skin)){
        if(zone==='glass'||zone==='frame'||zone==='wingLight')continue
        draft.colors[zone]=zone==='body'||(zone==='roof'&&['standard','jeep'].includes(template(model,skin).body))?base:accent
      }
      update()
    }
    panel.querySelector('.presets')!.append(preset)
  }
  button('shuffle').onclick=()=>{
    for(const zone of zones(model,skin))draft.colors[zone]='#'+Math.floor(Math.random()*0x1000000).toString(16).padStart(6,'0')
    update()
  }
  if(skin)button('resetPaint').textContent='重置造型原色'
  button('resetPaint').onclick=()=>{
    draft.colors=defaultPaint(model,skin).colors
    update()
  }
  button('savePaint').onclick=async()=>{
    if(!name.value.trim()){status.textContent='請輸入造型名稱';name.focus();return}
    try{
      panel.inert=true
      const saved=await saveVariant(draft,name.value,undefined,seat??null)
      back({...defaultPaint(model,saved.id),
        ...readDriver(saved.rider?{rider:initial.rider,passengers:initial.passengers}:{})})
    }catch(error){status.textContent='無法儲存造型。'+String(error)}
    finally{panel.inert=false}
  }
  seatEditor(panel.querySelector<HTMLElement>('.skinSeat')!,seat,next=>{seat=next;update()},{optional:true})
  button('cancelPaint').onclick=()=>back()
  update()
}
