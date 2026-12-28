import {modelLooks,zoneLabels,type Zone,type ShellPart} from './looks.ts'
import {maxSkinBytes,parseSkinCard} from './skinCard.ts'

const bytes=(s:string)=>new TextEncoder().encode(s).length
const limit=maxSkinBytes

// References save file bytes only. Never drop overlapping parts or change geometry.
function compactParts(parts:ShellPart[]){
  if(parts.some(p=>'partId' in p||'ref' in p))return parts
  const first=new Map<string,number>()
  return parts.map((part,i)=>{
    const {at,rotate,mirror,...shape}=part
    const key=JSON.stringify(shape)
    const index=first.get(key)
    if(index===undefined){
      first.set(key,i)
      return part
    }
    const base=parts[index]
    const ref='p'+index
    Object.assign(base,{partId:ref})
    return {ref,...(JSON.stringify(at)!==JSON.stringify(base.at)?{at}:{}),
      ...(JSON.stringify(rotate)!==JSON.stringify(base.rotate)?{rotate}:{}),
      ...(mirror!==base.mirror?{mirror}:{})}
  })
}

export function inspectSkin(text:string){
  const raw=JSON.parse(text.replace(/^\uFEFF/,''))
  if(!raw||typeof raw!=='object'||Array.isArray(raw)||!Object.hasOwn(modelLooks,raw.model))
    throw Error('請選擇含有效車款的造型 JSON。')
  if(raw.version===2&&raw.skin)throw Error('這是車輛卡，請在車輛卡頁匯入。')
  const changes:string[]=[]
  const fill=(field:string,value:unknown)=>{
    if(raw[field]===undefined){
      raw[field]=value
      changes.push('補上 '+field+'（'+String(value)+'）')
    }
  }
  fill('version',1)
  fill('revision',1)
  fill('body',raw.model)
  const template=modelLooks[raw.body as keyof typeof modelLooks]
  if(!template||!Object.hasOwn(modelLooks,raw.body))throw Error('無法辨識車身。')
  if(!raw.shell)fill('paintable',template.paintable)
  if(!Array.isArray(raw.paintable))throw Error('請提供可塗裝色區 paintable。')
  raw.defaults??={}
  if(typeof raw.defaults!=='object'||Array.isArray(raw.defaults))throw Error('預設色 defaults 格式錯誤。')
  const unique=[...new Set<Zone>(raw.paintable)]
  if(unique.length!==raw.paintable.length){
    raw.paintable=unique
    changes.push('合併重複的色區名稱')
  }
  for(const zone of unique){
    if(typeof zone!=='string'||!Object.hasOwn(zoneLabels,zone))throw Error('無法辨識色區。')
    const old=raw.defaults[zone]
    if(old===undefined&&template.defaults[zone]){
      raw.defaults[zone]=template.defaults[zone]
      changes.push('補上'+zoneLabels[zone]+'預設色 '+template.defaults[zone])
    }else if(typeof old==='string'&&/^#?([a-f\d]{3}|[a-f\d]{6})$/i.test(old.trim())){
      let hex=old.trim().replace(/^#/,'').toLowerCase()
      if(hex.length===3)hex=hex.split('').map(c=>c+c).join('')
      if(old!=='#'+hex){
        raw.defaults[zone]='#'+hex
        changes.push(zoneLabels[zone]+'色碼改為 #'+hex)
      }
    }
  }
  const card=parseSkinCard(raw)
  let json=JSON.stringify(raw)
  if(card.shell&&bytes(JSON.stringify(card))<=limit){
    const shell=compactParts(structuredClone(raw.shell))
    const candidate=JSON.stringify({...raw,shell})
    if(bytes(candidate)<bytes(json)&&JSON.stringify(parseSkinCard(JSON.parse(candidate)))===JSON.stringify(card)){
      changes.push('以引用精簡 '+shell.filter(p=>'ref' in p).length+' 個重複部件，保留全部實例')
      json=candidate
    }
  }
  if(bytes(json)>limit||bytes(JSON.stringify(card))>limit)throw Error('精簡後仍超過 48 KiB，請先減少造型細節。原檔未變更。')
  let triangles=0
  for(const part of card.shell??[]){
    const {rings,motion,mirror,sides}=part
    for(let i=1;i<rings.length;i++){
      const faces=Number(!!(rings[i-1][2]||rings[i-1][3]))+Number(!!(rings[i][2]||rings[i][3]))
      triangles+=faces*(sides??32)*(mirror?2:1)*(motion?.kind==='track'?motion.count:1)
    }
  }
  return {card,json,changes,before:bytes(text),after:bytes(json),triangles}
}
