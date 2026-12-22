import {defaultPaint,labels,parsePaint,zones,type Model,type Paint} from './paint'
import {applyPaint} from '../rendering/scene'
import {models} from '../game/vehicles'
import {template,fits} from './looks'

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

export function storePaint(paint:Paint){
  const id=key(paint.model,paint.skin)
  localStorage.setItem(id,JSON.stringify(paint))
  saved.set(id,paint)
}
export function editPaint(panel:HTMLElement,model:Model,skin:string|undefined,back:(paint?:Paint,original?:Paint)=>void,initial?:Paint,original?:Paint){
  panel.innerHTML=`
      <div class="paintRow"><strong>${models[model].name} · 編輯塗裝</strong><button id="cancelPaint">取消</button></div>
      <div class="presets"></div>
      <div class="zones"></div>
      <div class="paintRow"><button id="shuffle">隨機配色</button><button id="resetPaint">恢復預設</button></div>
      <small role="status"></small>
      <button id="savePaint" class="go">儲存塗裝</button>
    `
  const status=panel.querySelector<HTMLElement>('[role=status]')!
  const button=(id:string)=>panel.querySelector<HTMLButtonElement>('#'+id)!
  let draft=structuredClone(initial??playerPaint(model,skin))
  const controls=zones(model,skin).map(zone=>{
    const label=document.createElement('label')
    label.innerHTML=`<input type="color"><span>${labels[zone]}<small></small></span>`
    panel.querySelector('.zones')!.append(label)
    const input=label.querySelector('input')!
    input.oninput=()=>{draft.colors[zone]=input.value;update()}
    return {zone,input,text:label.querySelector('small')!}
  })
  function update(){
    applyPaint(0,draft)
    for(const {zone,input,text} of controls)text.textContent=input.value=draft.colors[zone]!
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
    panel.querySelector('.presets')!.append(preset)
  }
  button('shuffle').onclick=()=>{
    for(const zone of zones(model,skin))draft.colors[zone]='#'+Math.floor(Math.random()*0x1000000).toString(16).padStart(6,'0')
    update()
  }
  if(skin)button('resetPaint').textContent='重置造型原色'
  button('resetPaint').onclick=()=>{
    draft=original?structuredClone(original):defaultPaint(model,skin)
    update()
  }
  if(initial)button('savePaint').textContent=skin?'帶回特殊外觀預覽':'帶回車輛卡預覽'
  button('savePaint').onclick=()=>{
    if(initial){back(draft,original);return}
    try{storePaint(draft)}
    catch{status.textContent='無法儲存，請檢查瀏覽器儲存設定';return}
    back(draft)
  }
  button('cancelPaint').onclick=()=>back()
  update()
}
