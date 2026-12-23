import {readSeat} from './riders.ts'
import type {Paint} from './paint.ts'
import {starterId,modelLooks,skins,findSkin,problems,type Skin,type ShellPart} from './looks.ts'

export type SkinCard=Skin & {version:1,revision:number,downloadUrl?:string,sourceUrl?:string}
export type SkinRef=Pick<SkinCard,'id'|'model'|'name'|'author'|'revision'|'downloadUrl'|'sourceUrl'>
const storage='auto-crash.skinCards'
const library:SkinCard[]=[]
const pigeonZones=['body','head','neck','feathers','stripe','tail','blush','beak','rim'] as const

function parseShell(raw:unknown,zones:readonly string[],body:Skin['body']):ShellPart[]{
  const bounded=(v:unknown)=>typeof v==='number'&&Number.isFinite(v)&&Math.abs(v)<=4
  const vector=(v:unknown)=>Array.isArray(v)&&v.length===3&&v.every(bounded)
  if(!Array.isArray(raw)||!raw.length||raw.length>32)throw Error('模型部件數量無效')
  let links=0
  return raw.map(part=>{
    if(!part||!vector(part.at)||!vector(part.rotate)||typeof part.mirror!=='boolean'||
      !Array.isArray(part.rings)||part.rings.length<3||part.rings.length>48)throw Error('模型部件格式錯誤')
    const {at,rotate,mirror,rings,sides}=part
    if(sides!==undefined && (!Number.isInteger(sides)||sides<3||sides>16))throw Error('模型截面邊數無效')
    for(const ring of rings){
      if(!Array.isArray(ring)||ring.length!==5||!ring.slice(0,4).every(bounded)||
        ring[2]<0||ring[3]<0||![...zones,'black','white'].includes(ring[4]))throw Error('模型截面格式錯誤')
    }
    let motion:ShellPart['motion']
    if(part.motion!==undefined){
      const {kind,radius,halfLength,count}=part.motion??{}
      if(body==='duck'||!bounded(radius)||radius<.05)throw Error('模型轉動半徑或車身無效')
      if(kind==='wheel')motion={kind,radius}
      else if(kind==='track'&&bounded(halfLength)&&halfLength>0&&Number.isInteger(count)&&count>=4){
        links+=count
        if(links>64||rings.length>16)throw Error('履帶模型過於複雜')
        motion={kind,radius,halfLength,count}
      }else throw Error('模型動作無效')
    }
    return {at,rotate,mirror,rings,...(motion?{motion}:{}),...(sides===undefined?{}:{sides})}
  })
}

function link(value:unknown,host:string){
  if(value===undefined||value==='')return undefined
  if(typeof value!=='string'||value.length>512)throw Error('網址格式錯誤')
  const url=new URL(value)
  if(url.origin!=='https://'+host||url.username||url.password||url.search||url.hash||
    (host==='raw.githubusercontent.com'&&!/^\/[^/]+\/[^/]+\/[^/]+\/.+\.json$/i.test(url.pathname)))
    throw Error('請提供 https://'+host+' 的公開網址')
  return url.href
}
export function skinRef(raw:unknown):SkinRef{
  if(!raw||typeof raw!=='object')throw Error('缺少造型資訊')
  const {id,model,name,author='',revision,downloadUrl,sourceUrl}=raw as SkinRef
  if(typeof id!=='string'||!/^[a-z0-9-]{1,64}$/.test(id)||typeof model!=='string'||!Object.hasOwn(modelLooks,model)||
    typeof name!=='string'||!name.trim()||name.length>40||typeof author!=='string'||author.length>40||
    !Number.isSafeInteger(revision)||revision<1)throw Error('造型卡資料或版本無效')
  return {id,model,name:name.trim(),author:author.trim(),revision,
    downloadUrl:link(downloadUrl,'raw.githubusercontent.com'),sourceUrl:link(sourceUrl,'github.com')}
}
export function parseSkinCard(raw:unknown):SkinCard{
  const ref=skinRef(raw)
  const {version,description='',body,paintable,defaults}=raw as SkinCard
  if(version!==1||typeof description!=='string'||description.length>200||
    typeof body!=='string'||!Object.hasOwn(modelLooks,body)||!Array.isArray(paintable)||
    !defaults||typeof defaults!=='object'||Array.isArray(defaults))throw Error('造型卡格式錯誤')
  const {shell}=raw as SkinCard
  if(shell!==undefined&&body!==ref.model)throw Error('自訂模型的車身須與車款一致')
  const zones:Skin['paintable']=shell!==undefined?paintable:body==='duck'&&paintable.includes('beak')?pigeonZones:modelLooks[body].paintable
  if(paintable.length!==zones.length||!zones.every(z=>paintable.includes(z)&&typeof defaults[z]==='string'))
    throw Error('可塗裝區域須符合車身')
  if(paintable.some(z=>typeof z!=='string'))throw Error('模型色區格式錯誤')
  const card:SkinCard={...ref,version,...readSeat((raw as SkinCard).rider),description:description.trim(),body,paintable:[...zones],defaults:{...defaults},
    ...(shell===undefined?{}:{shell:parseShell(shell,zones,body)})}
  const issue=problems([card])[0]
  if(issue)throw Error(issue)
  return card
}
export function saveVariant(paint:Paint,name:string,id='local-'+crypto.randomUUID(),seat?:Skin['rider']|null){
  const base=findSkin(paint.skin??starterId(paint.model))
  const look=base??modelLooks[paint.model]
  const card=parseSkinCard({id,name,version:1,revision:1,model:paint.model,body:look.body,
    paintable:look.paintable,defaults:paint.colors,shell:base?.shell,rider:seat===undefined?base?.rider:seat??undefined})
  installSkin(card)
  return card
}

// Preserve old car-specific colours as reusable skins. Stable IDs avoid duplicates on reload.
export function asLook(paint:Paint,name:string){
  const skin=paint.skin??starterId(paint.model)
  const look=findSkin(skin)!
  if(look.paintable.every(z=>look.defaults[z]===paint.colors[z]))return {...paint,skin}
  const values=look.paintable.map(z=>paint.colors[z]).join('')
  let hash=0
  for(const c of skin+values)hash=(Math.imul(hash,31)+c.charCodeAt(0))>>>0
  const id='legacy-'+paint.model+'-'+hash.toString(36)
  const existing=installed(id)
  if(existing&&(existing.model!==paint.model||existing.shell!==look.shell&&JSON.stringify(existing.shell)!==JSON.stringify(look.shell)||
    JSON.stringify(existing.rider)!==JSON.stringify(look.rider)||existing.body!==look.body||look.paintable.some(z=>existing.defaults[z]!==paint.colors[z]))){
    return {...paint,skin:saveVariant(paint,name.slice(0,40)).id}
  }
  if(!existing)saveVariant(paint,name.slice(0,40),id)
  return {...paint,skin:id}
}
// Preview an embedded skin without persisting it until the player saves the card.
let staged:SkinCard|undefined
export function installed(id:string){
  return staged?.id===id?staged:library.find(s=>s.id===id)
}
export function stageSkin(skin:SkinCard){
  const existing=findSkin(skin.id)
  if(existing){
    if(!sameSkin(existing,skin))throw Error('本機已有同 ID 的不同造型，未覆蓋原有收藏。')
    return
  }
  staged=skin
  skins.push(skin)
}
export function clearPreview(){
  if(!staged)return
  skins.splice(skins.indexOf(staged),1)
  staged=undefined
}
export function savePreview(){
  if(!staged)return
  localStorage.setItem(storage,JSON.stringify([...library,staged]))
  library.push(staged)
  staged=undefined
}
export function sameSkin(a:Skin,b:Skin){
  const content=(skin:Skin)=>JSON.stringify({...skin,sourceUrl:undefined,downloadUrl:undefined})
  return content(a)===content(b)
}
export function installSkin(card:SkinCard,persist=true){
  const existing=findSkin(card.id)
  if(existing){
    // A file and its Discussion can carry identical content with different links.
    if(sameSkin(existing,card)){
      if(persist&&card.sourceUrl&&!installed(card.id)?.sourceUrl){
        const updated={...existing,sourceUrl:card.sourceUrl}
        localStorage.setItem(storage,JSON.stringify(library.map(s=>s===existing?updated:s)))
        Object.assign(existing,updated)
      }
      return
    }
    throw Error('已有同 ID 的不同造型，請使用其他 ID')
  }
  if(persist)localStorage.setItem(storage,JSON.stringify([...library,card]))
  library.push(card)
  skins.push(card)
}
export function uninstallSkin(id:string){
  const card=installed(id)
  if(!card)return
  localStorage.setItem(storage,JSON.stringify(library.filter(s=>s!==card)))
  library.splice(library.indexOf(card),1)
  skins.splice(skins.indexOf(card),1)
}
export function restoreSkins(){
  try{
    const data=JSON.parse(localStorage.getItem(storage)??'[]')
    if(Array.isArray(data))for(const raw of data){
      try{installSkin(parseSkinCard(raw),false)}catch{ /* Skip invalid entries independently. */ }
    }
  }catch{ /* Built-in skins remain available. */ }
}
