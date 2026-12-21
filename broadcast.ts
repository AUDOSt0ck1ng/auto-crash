import type {Simulator} from './rulesets/index.ts'
import type {RaceConfig} from './race.ts'
import {digest,raceKey,schedule,due,lead,resume,type Clip,type Slot} from './commentary.ts'
import {loadVoice,playVoice} from './sound.ts'

// The page side of live commentary: settings, asking the dev server, and playing lines on time.
export type Status={enabled:true,agent:string,agents:{name:string,found:boolean}[],dubs:{name:string,provider:string,found:boolean,simplify?:boolean,model?:{id:string,name:string}|null,voice?:string|null,voices?:{id:string,name:string,language?:string,gender?:string}[]}[],tts:boolean,configFile:string,prompt:boolean,promptFile:string}
// simplify null: use the dub's setting in data/commentary.json.
export type Settings={on:boolean,agent:string,dub:string,voice:string|null,simplify:boolean|null}
const settingsKey='auto-crash.commentary'

export function settings():Settings{
  try{
    const saved=JSON.parse(localStorage.getItem(settingsKey)??'{}')
    return {on:saved.on===true,agent:typeof saved.agent==='string'?saved.agent:'claude',dub:typeof saved.dub==='string'?saved.dub:'windows',
      voice:typeof saved.voice==='string'?saved.voice:null,simplify:typeof saved.simplify==='boolean'?saved.simplify:null}
  }catch{return {on:false,agent:'claude',dub:'windows',voice:null,simplify:null}}
}
export function saveSettings(value:Settings){
  try{localStorage.setItem(settingsKey,JSON.stringify(value))}catch{}
}

// null means there is no dev server behind the page (a static build), so commentary cannot run.
// The server keeps what it found (voices, models); refresh makes it look again.
export async function fetchStatus(refresh=false):Promise<Status|null>{
  try{
    const res=await fetch('/api/commentary/status'+(refresh?'?refresh=1':''))
    return res.ok && res.headers.get('content-type')?.includes('json')?await res.json():null
  }catch{return null}
}

export class Broadcast{
  private played=new Set<Slot>()
  private stops:(()=>void)[]=[]
  constructor(readonly key:string,readonly slots:Slot[],private buffers:Map<Slot,AudioBuffer>){}
  // Seconds on the grid before GO: the opening, or just the countdown.
  get lead(){return lead(this.slots)}
  // seconds since GO. Returns the subtitle to show now, if any.
  update(seconds:number){
    const {play,caption}=due(this.slots,this.played,seconds)
    for(const slot of play){
      const buffer=this.buffers.get(slot)
      if(buffer)this.stops.push(playVoice(buffer))
    }
    return caption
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
export async function prepare(sim:Simulator,config:RaceConfig,names:string[],caster:Settings,signal:AbortSignal){
  const {agent,dub,voice,simplify}=caster
  const key=await raceKey(config)
  const res=await fetch('/api/commentary',{method:'POST',signal,headers:{'content-type':'application/json'},
    body:JSON.stringify({key,agent,dub,voice,simplify,digest:digest(sim,config,names)})})
  const data=await res.json()
  if(!res.ok)throw Error(data.error??'主播請假了')
  const slots=schedule(data.lines as Clip[])
  const buffers=new Map<Slot,AudioBuffer>()
  await Promise.all(slots.map(async slot=>{
    const buffer=await loadVoice(slot.file)
    if(buffer)buffers.set(slot,buffer)
  }))
  signal.throwIfAborted()
  return new Broadcast(key,slots,buffers)
}

// Exporting a race with its commentary. hasCommentary is null when there is no dev server behind the page.
export async function hasCommentary(config:RaceConfig):Promise<boolean|null>{
  try{
    const res=await fetch('/api/commentary/'+await raceKey(config))
    return res.ok && res.headers.get('content-type')?.includes('json')?(await res.json()).cached===true:null
  }catch{return null}
}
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
