import {maxSeatScale,readRider,type Rider,type Seat} from './riders'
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
export function setPlayerSkin(model:Model,skin:string,rider?:Rider|null){
  if(!fits(skin,model))throw new RangeError('造型不屬於這個車款')
  try{
    const key='auto-crash.rider.'+skin
    if(rider)localStorage.setItem(key,rider)
    else if(rider===null)localStorage.removeItem(key)
    localStorage.setItem(skinKey(model),skin)
    return true
  }catch{return false}
}
export function playerLook(model:Model){
  const skin=playerSkin(model),paint=defaultPaint(model,skin)
  try{
    const id=localStorage.getItem('auto-crash.rider.'+skin)
    if(id&&findSkin(skin)?.rider)Object.assign(paint,readRider(id))
  }catch{ /* A stale preference must not prevent equipping the skin. */ }
  return paint
}

export function editPaint(panel:HTMLElement,initial:Paint,back:(paint?:Paint)=>void){
  const {model,skin}=initial
  panel.innerHTML=`
      <div class="paintRow"><strong>${models[model].name} · 新增造型</strong><button id="cancelPaint">取消</button></div>
      <label class="variantName">造型名稱<input maxlength="40" required></label>
      <details class="seatEditor">
        <summary>駕駛座設定</summary>
        <label>姿勢<select id="seatPose"><option value="">不設駕駛座</option><option value="seated">坐姿</option><option value="motorcycle">微前傾</option></select></label>
        <div class="seatFields"><label>朝向<select id="seatFacing"><option value="">朝前</option><option value="back">朝後</option></select></label><small>以動物預覽位置。駕駛由車輛卡指定。</small></div>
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
  let seat:Seat=structuredClone(findSkin(skin!)?.rider??{pose:'seated',scale:1,position:[0,1.5,0]})
  const pose=panel.querySelector<HTMLSelectElement>('#seatPose')!
  const fields=panel.querySelector<HTMLElement>('.seatFields')!
  pose.value=findSkin(skin!)?.rider?.pose??''
  pose.onchange=()=>{
    if(pose.value)seat={...seat,pose:pose.value as Seat['pose']}
    update()
  }
  const facing=panel.querySelector<HTMLSelectElement>('#seatFacing')!
  facing.value=seat.facing??''
  facing.onchange=()=>{
    seat={...seat,facing:facing.value?'back':undefined}
    update()
  }
  for(const [i,text] of ['左右','高度','前後','大小'].entries()){
    const label=document.createElement('label')
    const input=document.createElement('input'),value=document.createElement('output')
    input.type='range'
    input.min=i===3?'0.1':'-4'
    input.max=String(i===3?maxSeatScale:4)
    input.step='.001'
    value.value=input.value=String(i===3?seat.scale:seat.position[i])
    input.oninput=()=>{
      if(i===3)seat.scale=input.valueAsNumber
      else seat.position[i]=input.valueAsNumber
      value.value=input.value
      update()
    }
    label.append(text,input,value)
    fields.append(label)
  }
  const controls=zones(model,skin).map(zone=>{
    const label=document.createElement('label')
    label.innerHTML=`<input type="color"><span>${labels[zone]}<small></small></span>`
    panel.querySelector('.zones')!.append(label)
    const input=label.querySelector('input')!
    input.oninput=()=>{draft.colors[zone]=input.value;update()}
    return {zone,input,text:label.querySelector('small')!}
  })
  function update(){
    fields.hidden=!pose.value
    applyPaint(0,{...draft,rider:initial.rider??'fox'},pose.value?seat:null)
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
      const saved=await saveVariant(draft,name.value,undefined,pose.value?seat:null)
      back({...defaultPaint(model,saved.id),...readRider(saved.rider?initial.rider:undefined)})
    }catch(error){status.textContent='無法儲存造型。'+String(error)}
    finally{panel.inert=false}
  }
  button('cancelPaint').onclick=()=>back()
  update()
}
