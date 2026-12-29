import {readSeat} from './riders.ts'
import type {Paint} from './paint.ts'
import {starterId,modelLooks,skins,findSkin,problems,type Skin,type SkinTexture,type ShellPart,type StockDuck} from './looks.ts'
import {parseShell} from './shellSchema.ts'

import {loadSkins,writeSkin} from './skinStorage.ts'

export const maxSkinBytes=48*1024

// Two 4-bit palette indices per byte, high nibble first. No network or image decoder.
function readTextures(raw:unknown):SkinTexture[]|undefined{
  if(raw===undefined)return
  if(!Array.isArray(raw)||!raw.length||raw.length>4)throw Error('貼圖數量無效')
  return raw.map(entry=>{
    const {width,height,palette,pixels}=entry??{}
    if(!Number.isInteger(width)||!Number.isInteger(height)||width<2||width>256||width%2||height<2||height>256||
      !Array.isArray(palette)||palette.length!==16||!palette.every(c=>typeof c==='string'&&/^#[a-f0-9]{6}$/.test(c))||
      typeof pixels!=='string'||pixels.length!==4*Math.ceil(width*height/6)||!/^[A-Za-z0-9+/]+={0,2}$/.test(pixels)||
      atob(pixels).length!==width*height/2)throw Error('貼圖尺寸、色盤或像素格式錯誤')
    return {width,height,palette:[...palette],pixels}
  })
}
export type SkinCard=Skin & {version:1,revision:number,downloadUrl?:string,sourceUrl?:string}
export type SkinRef=Pick<SkinCard,'id'|'model'|'name'|'author'|'revision'|'downloadUrl'|'sourceUrl'>
const library:SkinCard[]=[]
const pigeonZones=['body','head','neck','feathers','stripe','tail','blush','beak','rim'] as const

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
function readSmoke(value:unknown):Pick<Skin,'smoke'>{
  if(value===undefined)return {}
  const {position,mirror,scale}=(value??{}) as NonNullable<Skin['smoke']>
  if(!Array.isArray(position)||position.length!==3||!position.every(n=>Number.isFinite(n)&&Math.abs(n)<=4)||
    (mirror!==undefined&&typeof mirror!=='boolean')||
    (scale!==undefined&&!(Number.isFinite(scale)&&scale>=.2&&scale<=3)))throw Error('冒煙設定無效')
  return {smoke:{position:[...position],...(mirror&&{mirror}),...(scale!==undefined&&{scale})}}
}
function readFootprint(value:Skin['footprint'],shell:Skin['shell']):Pick<Skin,'footprint'>{
  if(value===undefined)return {}
  const {kind,scale,color,fade}=value??{}
  if((kind!=='bird'&&kind!=='rex')||!Number.isFinite(scale)||scale<.05||scale>2||typeof color!=='string'||!/^#[0-9a-f]{6}$/.test(color)||
    !Number.isFinite(fade)||fade<.1||fade>5||!shell?.some(p=>p.motion?.kind==='stride'))throw Error('足跡設定無效')
  return {footprint:{kind,scale,color,fade}}
}
const swayLimits={roll:.35,shift:.5,twist:.35,bob:.3}
function readSway(value:Skin['sway'],shell:Skin['shell']):Pick<Skin,'sway'>{
  if(value===undefined)return {}
  const {roll,shift,twist,bob}=value??{}
  const sway={roll,shift,twist,bob}
  if(!Object.entries(swayLimits).every(([key,max])=>{
    const n=sway[key as keyof typeof sway]
    return Number.isFinite(n)&&n>=0&&n<=max
  })||!shell?.some(p=>p.motion?.kind==='stride'))throw Error('身體搖擺設定無效')
  return {sway}
}
function readEffects({dashEffect,warpEffect,smoke}:Skin):Pick<Skin,'dashEffect'|'warpEffect'|'smoke'>{
  for(const effect of [dashEffect,warpEffect])if(effect!==undefined&&effect!=='charge')throw Error('技能特效無效')
  return {...(dashEffect&&{dashEffect}),...(warpEffect&&{warpEffect}),...readSmoke(smoke)}
}
function readStockDuck({stockDuck,body,shell,paintable}:Skin):Pick<Skin,'stockDuck'>{
  if(stockDuck===undefined)return {}
  if(body!=='duck'||!shell||!paintable.includes('bill')||paintable.includes('beak'))
    throw Error('原版鴨需要橡皮鴨外殼與鴨嘴色區')
  function vector(value:unknown,min=-4):ShellPart['at']{
    if(!Array.isArray(value)||value.length!==3||!value.every(n=>Number.isFinite(n)&&n>=min&&n<=4))
      throw Error('原版鴨姿勢無效')
    return [value[0],value[1],value[2]]
  }
  function pose(value:StockDuck['full']){
    return {at:vector(value?.at),rotate:vector(value?.rotate),scale:vector(value?.scale,.01)}
  }
  return {stockDuck:{full:pose(stockDuck?.full),empty:pose(stockDuck?.empty)}}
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
  const textures=readTextures((raw as SkinCard).textures)
  const parts=shell===undefined?undefined:parseShell(shell,zones,body,textures?.length)
  if(textures?.some((_,i)=>!parts?.some(p=>p.texture===i)))throw Error('貼圖缺少對應部件')
  const card:SkinCard={...ref,version,...readStockDuck(raw as SkinCard),...readSeat((raw as SkinCard).rider),...readEffects(raw as SkinCard),description:description.trim(),body,paintable:[...zones],defaults:{...defaults},
    ...(textures&&{textures}),...(parts&&{shell:parts}),...readFootprint((raw as SkinCard).footprint,parts),...readSway((raw as SkinCard).sway,parts)}
  const issue=problems([card])[0]
  if(issue)throw Error(issue)
  if(parts){
    const bytes=(value:unknown)=>new TextEncoder().encode(JSON.stringify(value)).length
    if(bytes({...card,textures:undefined})>16384)throw Error('展開後造型資料上限為 16 KB（貼圖另計）')
    if(textures&&bytes(card)>maxSkinBytes)throw Error('含貼圖造型卡上限為 48 KiB')
  }
  return card
}
export async function saveVariant(paint:Paint,name:string,id='local-'+crypto.randomUUID(),seat?:Skin['rider']|null){
  const base=findSkin(paint.skin??starterId(paint.model))
  const look=base??modelLooks[paint.model]
  const card=parseSkinCard({id,name,version:1,revision:1,model:paint.model,body:look.body,
    paintable:look.paintable,defaults:paint.colors,textures:base?.textures,shell:base?.shell,stockDuck:base?.stockDuck,dashEffect:base?.dashEffect,warpEffect:base?.warpEffect,footprint:base?.footprint,sway:base?.sway,smoke:base?.smoke,rider:seat===undefined?base?.rider:seat??undefined})
  await installSkin(card)
  return card
}

// Preserve old car-specific colours as reusable skins. Stable IDs avoid duplicates on reload.
export async function asLook(paint:Paint,name:string){
  const skin=paint.skin??starterId(paint.model)
  const look=findSkin(skin)!
  if(look.paintable.every(z=>look.defaults[z]===paint.colors[z]))return {...paint,skin}
  const values=look.paintable.map(z=>paint.colors[z]).join('')
  let hash=0
  for(const c of skin+values)hash=(Math.imul(hash,31)+c.charCodeAt(0))>>>0
  const id='legacy-'+paint.model+'-'+hash.toString(36)
  const existing=installed(id)
  if(existing&&(existing.model!==paint.model||existing.shell!==look.shell&&JSON.stringify(existing.shell)!==JSON.stringify(look.shell)||
    JSON.stringify(existing.stockDuck)!==JSON.stringify(look.stockDuck)||JSON.stringify(existing.textures)!==JSON.stringify(look.textures)||JSON.stringify(existing.rider)!==JSON.stringify(look.rider)||existing.dashEffect!==look.dashEffect||existing.warpEffect!==look.warpEffect||JSON.stringify(existing.footprint)!==JSON.stringify(look.footprint)||JSON.stringify(existing.sway)!==JSON.stringify(look.sway)||JSON.stringify(existing.smoke)!==JSON.stringify(look.smoke)||existing.body!==look.body||look.paintable.some(z=>existing.defaults[z]!==paint.colors[z]))){
    return {...paint,skin:(await saveVariant(paint,name.slice(0,40))).id}
  }
  if(!existing)await saveVariant(paint,name.slice(0,40),id)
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
export async function savePreview(){
  if(!staged)return
  const card=staged
  await writeSkin(store=>store.add(card))
  library.push(card)
  if(staged===card)staged=undefined
  else skins.push(card)
}
export function sameSkin(a:Skin,b:Skin){
  const content=(skin:Skin)=>JSON.stringify({...skin,sourceUrl:undefined,downloadUrl:undefined})
  return content(a)===content(b)
}
export async function installSkin(card:SkinCard,persist=true){
  const existing=findSkin(card.id)
  if(existing){
    // A file and its Discussion can carry identical content with different links.
    if(sameSkin(existing,card)){
      const cardForUpdate=library.find(s=>s===existing)
      if(persist&&card.sourceUrl&&cardForUpdate&&!cardForUpdate.sourceUrl){
        const updated={...existing,sourceUrl:card.sourceUrl}
        await writeSkin(store=>store.put(updated))
        Object.assign(existing,updated)
      }
      return
    }
    throw Error('已有同 ID 的不同造型，請使用其他 ID')
  }
  if(persist)await writeSkin(store=>store.add(card))
  library.push(card)
  skins.push(card)
}
export async function uninstallSkin(id:string){
  const card=library.find(s=>s.id===id)
  if(!card)return
  await writeSkin(store=>store.delete(id))
  if(!library.includes(card))return
  library.splice(library.indexOf(card),1)
  skins.splice(skins.indexOf(card),1)
}
export async function restoreSkins(){
  const cards=await loadSkins(raw=>{
    const card=parseSkinCard(raw)
    if(findSkin(card.id)&&!installed(card.id))throw Error('造型 ID 已被使用')
    return card
  })
  for(const card of cards)await installSkin(card,false)
}
