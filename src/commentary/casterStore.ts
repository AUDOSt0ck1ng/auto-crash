// The caster cards on the dev server, and which of them is on duty.
export type Status={enabled:true,agents:{name:string,found:boolean}[],dubs:{name:string,provider:string,found:boolean,model?:{id:string,name:string}|null,voices?:{id:string,name:string,language?:string,gender?:string}[]}[],tts:boolean,configFile:string,prompt:boolean,promptFile:string,cards:Card[],castersDir:string}
// A caster card, kept by the dev server in data/casters/<id>/card.json: who the caster is, and how
// they work. A card says all it uses: there are no defaults behind it.
export type CardKit={agent:string,dub:string,voice:string|null,simplify:boolean}
export type CardProfile={framing?:{zoom:number,x:number,y:number},name:string,persona:string,gags:string[]}
// avatar: the picture's URL, or null without one.
export type Card={id:string,avatar:string|null}&CardProfile&CardKit
// The page keeps only whether commentary is on and which cards call the races: the caster, and the
// partner (賽評) beside them, null for a caster on their own.
export type Settings={on:boolean,caster:string|null,partner:string|null}
const settingsKey='auto-crash.commentary'

export function settings():Settings{
  try{
    const saved=JSON.parse(localStorage.getItem(settingsKey)??'{}')
    return {on:saved.on===true,caster:typeof saved.caster==='string'?saved.caster:null,
      partner:typeof saved.partner==='string'?saved.partner:null}
  }catch{return {on:false,caster:null,partner:null}}
}
export function saveSettings(value:Settings){
  try{localStorage.setItem(settingsKey,JSON.stringify(value))}catch{}
}
// Before cards, the page kept the agent and voice itself: they go onto the card once, then are dropped.
function oldKit():CardKit|null{
  try{
    const saved=JSON.parse(localStorage.getItem(settingsKey)??'{}')
    if(typeof saved.agent!=='string' && typeof saved.dub!=='string')return null
    return {agent:typeof saved.agent==='string'?saved.agent:'claude',dub:typeof saved.dub==='string'?saved.dub:'windows',
      voice:typeof saved.voice==='string'?saved.voice:null,simplify:saved.simplify===true}
  }catch{return null}
}
// Changes any of a card's fields; createCard makes a new one (the server names its folder).
export async function saveCard(id:string,fields:Partial<CardProfile&CardKit>):Promise<Card>{
  return cardRequest('/api/commentary/cards/'+id,'PUT',fields)
}
export async function createCard(fields:CardProfile&CardKit):Promise<Card>{
  return cardRequest('/api/commentary/cards','POST',fields)
}
// A picture becomes the card's avatar shrunk to 512 px at most on its long side, as WebP.
export async function uploadAvatar(id:string,picture:Blob):Promise<Card>{
  const bitmap=await createImageBitmap(picture)
  const scale=Math.min(1,512/Math.max(bitmap.width,bitmap.height))
  const canvas=document.createElement('canvas')
  canvas.width=Math.round(bitmap.width*scale)
  canvas.height=Math.round(bitmap.height*scale)
  canvas.getContext('2d')!.drawImage(bitmap,0,0,canvas.width,canvas.height)
  bitmap.close()
  const blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,'image/webp',.9))
  if(!blob)throw Error('這張圖讀不了')
  return cardRequest(`/api/commentary/cards/${id}/avatar`,'PUT',blob)
}
export const removeAvatar=(id:string)=>cardRequest(`/api/commentary/cards/${id}/avatar`,'DELETE')
export async function deleteCard(id:string){
  const res=await fetch('/api/commentary/cards/'+id,{method:'DELETE'})
  if(!res.ok)throw Error((await res.json().catch(()=>({}))).error??'刪不掉')
}
async function cardRequest(url:string,method:string,body?:object|Blob):Promise<Card>{
  const res=await fetch(url,body instanceof Blob?{method,headers:{'content-type':body.type},body}
    :{method,headers:{'content-type':'application/json'},body:body&&JSON.stringify(body)})
  const data=await res.json().catch(()=>({}))
  if(!res.ok)throw Error(data.error==='invalid'?'名字要 1 到 20 個字，人設最多 600 字，招牌梗最多 20 條、每條 120 字':data.error??'主播卡存不了')
  return data
}
// The card picked on this page, else the first one.
export const pickedCard=(status:Status|null|undefined)=>status?.cards.find(c=>c.id===settings().caster)??status?.cards[0]
// The card beside the caster, if one is picked and still there. Nobody sits in both seats.
export const pickedPartner=(status:Status|null|undefined)=>status?.cards.find(c=>c.id===settings().partner && c.id!==pickedCard(status)?.id)

// null means there is no dev server behind the page (a static build), so commentary cannot run.
// The server keeps what it found (voices, models); refresh makes it look again.
export async function fetchStatus(refresh=false):Promise<Status|null>{
  let status:Status|null
  try{
    const res=await fetch('/api/commentary/status'+(refresh?'?refresh=1':''))
    status=res.ok && res.headers.get('content-type')?.includes('json')?await res.json():null
  }catch{return null}
  const kit=oldKit(),card=pickedCard(status)
  if(status && kit && card){
    try{
      const saved=await saveCard(card.id,kit)
      status.cards=status.cards.map(c=>c.id===saved.id?saved:c)
    }catch{}
    saveSettings({...settings(),caster:card.id})
  }
  return status
}
