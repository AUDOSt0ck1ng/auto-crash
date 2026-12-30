import type {Simulator} from '../../rulesets/index.ts'
import type {RaceConfig} from '../game/race.ts'
import {digest,raceKey,schedule,due,lead,resume,type Clip,type Slot} from './commentary.ts'
import {withPreview,type OwnCar} from './preview.ts'
import {loadVoice,playVoice} from '../audio/sound.ts'

export * from './casterStore.ts'
// The page side of live commentary: asking the dev server for a race and playing lines on time.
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
