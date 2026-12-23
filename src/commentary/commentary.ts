import type {Simulator} from '../../rulesets/index.ts'
import type {RaceConfig} from '../game/race.ts'
import {models} from '../game/vehicles.ts'

// Commentary logic shared by the page, the dev server and the tests. No DOM here.
export type Line={t:number,text:string}
export type Clip=Line&{file:string,duration:number}
export type Slot=Clip&{start:number}
export type Digest={laps:number,trackLength:number,duration:number,
  cars:{id:number,name:string,model:string,skill?:string}[],
  grid:string[],
  events:{t:number,type:string,car:string,other?:string,detail?:string}[],
  lapOrder:{lap:number,order:string[]}[],
  results:{name:string,time:number,hits:number}[]}

const skillNames={warp:'亞空間跳躍',dash:'暴走衝鋒'} as const
// Cars are named as the garage names them, so no caster needs to know the code names.
const modelName=(model:string)=>(models as Record<string,{name:string}>)[model]?.name??model
const round=(n:number)=>Math.round(n*100)/100

// Runs the race headless on its own ruleset and lists what a commentator would talk about.
export function digest(sim:Simulator,config:RaceConfig,names:string[]):Digest{
  const race=new sim.Race(structuredClone(config))
  const seconds=(tick:number)=>round(tick/sim.hz)
  const events:Digest['events']=[]
  const add=(tick:number,type:string,car:number,other?:number,detail?:string)=>{
    const event:Digest['events'][number]={t:seconds(tick),type,car:names[car]}
    if(other!==undefined)event.other=names[other]
    if(detail)event.detail=detail
    events.push(event)
  }
  const on=race.events?.on.bind(race.events)
  if(on){
    on('OnOvertake',e=>add(e.tick,'超車',e.carId,e.otherId))
    on('OnCollision',e=>add(e.tick,e.kind==='rear'?'追撞':'側撞',e.carId,e.otherId))
    on('OnSkillActivate',e=>add(e.tick,'發動技能',e.carId,undefined,skillNames[e.skill]))
    on('OnSkillEnd',e=>{if(e.reason==='interrupted')add(e.tick,'技能被打斷',e.carId,undefined,skillNames[e.skill])})
    on('OnPitEnter',e=>add(e.tick,'進站補胎',e.carId))
    on('OnPitPart',e=>add(e.tick,'維修站隨機加裝'+e.part,e.carId))
    on('OnPitExit',e=>add(e.tick,'換胎完成出站',e.carId))
    on('OnFinalLap',e=>add(e.tick,'進入最後一圈',e.carId))
  }
  const lapOrder:Digest['lapOrder']=[]
  let lap=0
  while(!race.done){
    race.step()
    const lead=Math.max(...race.cars.map(c=>c.d))
    const now=Math.min(race.laps,Math.floor(lead/(race.trackLength??sim.length)))
    if(now>lap){
      lap=now
      lapOrder.push({lap,order:race.order.map(c=>names[c.id])})
    }
  }
  events.sort((a,b)=>a.t-b.t)
  const order=race.order
  return {laps:race.laps,trackLength:Math.round((race.trackLength??sim.length)),
    duration:round(Math.max(...order.map(c=>c.time))),
    cars:config.cars.map((car,id)=>({id,name:names[id],model:modelName(car.model),...car.skill?{skill:skillNames[car.skill]}:{}})),
    // Grid boxes 1 to 4, left to right as the start camera sees them. Older races use car order.
    grid:config.cars.map((_,id)=>id).sort((a,b)=>(config.grid?.[a]??a)-(config.grid?.[b]??b)).map(id=>names[id]),
    events,lapOrder,
    results:order.map(c=>({name:names[c.id],time:round(c.time),hits:c.hits}))}
}

// When each clip actually plays: one voice at a time, and a line more than lateLimit seconds
// behind its moment is dropped instead of talking about the past. Lines before GO (t<0) are the
// opening, spoken while the cars wait on the grid.
export function schedule(clips:Clip[],lateLimit=4):Slot[]{
  const slots:Slot[]=[]
  let free=-Infinity
  for(const clip of [...clips].sort((a,b)=>a.t-b.t)){
    const start=Math.max(clip.t,free)
    if(start-clip.t>lateLimit)continue
    slots.push({...clip,start})
    free=start+clip.duration
  }
  return slots
}

// Seconds the cars wait on the grid before GO so the opening is heard: never under the 3 s countdown.
export function lead(slots:Slot[]){
  return Math.max(3,-Math.min(0,...slots.map(s=>s.start)))
}

// What to do at `seconds` after GO: start every line whose airtime has begun and not yet ended.
// A line whose airtime passed unplayed (the tab was hidden, a frame stalled) is skipped, so missed
// lines never pile up and play at once. played is updated in place.
export function due(slots:Slot[],played:Set<Slot>,seconds:number){
  const play:Slot[]=[]
  let caption:string|undefined
  for(const slot of slots){
    if(seconds<slot.start)break
    const airing=seconds<slot.start+slot.duration
    if(!played.has(slot)){
      played.add(slot)
      if(airing)play.push(slot)
    }
    if(airing)caption=slot.text
  }
  return {play,caption}
}

// Where commentary stands right after the replay jumps to `seconds`: every line that has begun counts
// as played, and the one still on air, if any, picks up offset seconds into its clip.
export function resume(slots:Slot[],seconds:number){
  const played=new Set<Slot>()
  let airing:{slot:Slot,offset:number}|undefined
  for(const slot of slots){
    if(seconds<slot.start)break
    played.add(slot)
    airing=seconds<slot.start+slot.duration?{slot,offset:seconds-slot.start}:undefined
  }
  return {played,airing}
}

// The same race always gets the same commentary, so replays reuse it without asking an agent again.
export async function raceKey(config:RaceConfig){
  const data=new TextEncoder().encode(JSON.stringify(config))
  const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',data))
  return [...hash.slice(0,8)].map(b=>b.toString(16).padStart(2,'0')).join('')
}
