import type {Simulator} from '../../rulesets/index.ts'
import type {RaceConfig} from '../game/race.ts'
import {digest,raceKey,schedule,due,lead,resume,type Clip,type Slot} from './commentary.ts'
import {withPreview,type OwnCar} from './preview.ts'
import {loadVoice,playVoice} from '../audio/sound.ts'

// The page side of live commentary: settings, asking the dev server, and playing lines on time.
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

// What is on screen while somebody speaks. name is set when two people call the race.
export type Caption={text:string,name?:string,side:boolean}
export class Broadcast{
  private played=new Set<Slot>()
  private stops:(()=>void)[]=[]
  constructor(readonly key:string,readonly slots:Slot[],private buffers:Map<Slot,AudioBuffer>,
    private cast?:{caster:string,partner:string}){}
  // Seconds on the grid before GO: the opening, or just the countdown.
  get lead(){return lead(this.slots)}
  // seconds since GO. Returns the subtitle to show now, if any.
  update(seconds:number):Caption|undefined{
    const {play,caption,by}=due(this.slots,this.played,seconds)
    for(const slot of play){
      const buffer=this.buffers.get(slot)
      if(buffer)this.stops.push(playVoice(buffer))
    }
    return caption===undefined?undefined:{text:caption,side:!!by,...this.cast&&{name:by?this.cast.partner:this.cast.caster}}
  }
  stop(){
    for(const stop of this.stops)stop()
    this.stops=[]
  }
  // The replay jumped to seconds since GO: cut the voice and pick up the line on air mid-way.
  seek(seconds:number){
    this.stop()
    const {played,airing}=resume(this.slots,seconds)
    this.played=played
    const buffer=airing && this.buffers.get(airing.slot)
    if(buffer)this.stops.push(playVoice(buffer,airing!.offset))
  }
  async merge(){
    const res=await fetch(`/api/commentary/${this.key}/merge`,{method:'POST',headers:{'content-type':'application/json'},body:'{}'})
    const data=await res.json()
    if(!res.ok)throw Error(data.error??'合併失敗')
    return data.url as string
  }
}

// Simulates the race, asks the server for its commentary and loads every clip before the race starts.
// How a cached race's commentary is made again: 'voice' re-voices its script, 'script' has it rewritten.
export type Redo='voice'|'script'
// caster and partner are the cards that call a race with no commentary yet, or make it again for a
// redo; a race already called plays as it was.
export async function prepare(sim:Simulator,config:RaceConfig,names:string[],caster:string,partner:string|null,signal:AbortSignal,redo?:Redo,own?:OwnCar){
  const key=await raceKey(config)
  const res=await fetch('/api/commentary',{method:'POST',signal,headers:{'content-type':'application/json'},
    body:JSON.stringify({key,caster,partner,redo:redo??null,digest:withPreview(digest(sim,config,names),sim,config,own)})})
  const data=await res.json()
  if(!res.ok)throw Error(data.error??'主播請假了')
  const slots=schedule(data.lines as Clip[])
  const buffers=new Map<Slot,AudioBuffer>()
  await Promise.all(slots.map(async slot=>{
    const buffer=await loadVoice(slot.file)
    if(buffer)buffers.set(slot,buffer)
  }))
  signal.throwIfAborted()
  return new Broadcast(key,slots,buffers,data.partner?{caster:data.caster?.name??'主播',partner:data.partner.name??'賽評'}:undefined)
}

// How far the commentary of a race being made has got: the script being written, n of total lines
// voiced, or more lines being written for its silences; phase null when nothing is being made.
export type Progress={phase:'script'|'fill'|null}|{phase:'voice',done:number,total:number}
export async function fetchProgress(config:RaceConfig):Promise<Progress|null>{
  try{
    const res=await fetch(`/api/commentary/${await raceKey(config)}/progress`)
    return res.ok?await res.json():null
  }catch{return null}
}
// What the dev server keeps of a race: its voiced commentary (cached) and its script (lines).
// null when there is no dev server behind the page.
// caster: who called it. partner: the 賽評 beside them, if there was one.
export async function commentaryState(config:RaceConfig):Promise<{cached:boolean,lines:boolean,caster:{id:string,name:string}|null,partner:{id:string,name:string}|null}|null>{
  try{
    const res=await fetch('/api/commentary/'+await raceKey(config))
    if(!res.ok || !res.headers.get('content-type')?.includes('json'))return null
    const data=await res.json()
    return {cached:data.cached===true,lines:data.lines===true,caster:data.caster??null,partner:data.partner??null}
  }catch{return null}
}
export const hasCommentary=async(config:RaceConfig)=>(await commentaryState(config))?.cached??null
// The race and its commentary as one .zip; record is the race record as parsed JSON.
export async function packCommentary(record:unknown){
  const res=await fetch('/api/commentary/pack',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({record})})
  if(!res.ok)throw Error((await res.json().catch(()=>({}))).error??'打包失敗')
  return res.blob()
}
// Hands a loaded pack's commentary to the dev server, so its replay uses the voice it came with.
export async function importCommentary(pack:Uint8Array<ArrayBuffer>){
  let res
  try{res=await fetch('/api/commentary/import',{method:'POST',headers:{'content-type':'application/zip'},body:pack})}
  catch{throw Error('需用 npm run dev 開啟才能載入實況語音')}
  if(!res.headers.get('content-type')?.includes('json'))throw Error('需用 npm run dev 開啟才能載入實況語音')
  const data=await res.json()
  if(!res.ok)throw Error(data.error??'實況語音載入失敗')
}
