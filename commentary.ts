import type {Simulator} from './rulesets/index.ts'
import type {RaceConfig} from './race.ts'

// Commentary logic shared by the page, the dev server and the tests. No DOM here.
export type Line={t:number,text:string}
export type Clip=Line&{file:string,duration:number}
export type Slot=Clip&{start:number}
export type Digest={laps:number,trackLength:number,duration:number,
  cars:{id:number,name:string,model:string,skill?:string}[],
  events:{t:number,type:string,car:string,other?:string,detail?:string}[],
  lapOrder:{lap:number,order:string[]}[],
  results:{name:string,time:number,hits:number}[]}

const skillNames={warp:'亞空間跳躍',dash:'暴走衝鋒'} as const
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
    on('OnFinalLap',e=>add(e.tick,'進入最後一圈',e.carId))
  }
  const lapOrder:Digest['lapOrder']=[]
  let lap=0
  while(!race.done){
    race.step()
    const lead=Math.max(...race.cars.map(c=>c.d))
    const now=Math.min(race.laps,Math.floor(lead/sim.length))
    if(now>lap){
      lap=now
      lapOrder.push({lap,order:race.order.map(c=>names[c.id])})
    }
  }
  events.sort((a,b)=>a.t-b.t)
  const order=race.order
  return {laps:race.laps,trackLength:Math.round(sim.length),
    duration:round(Math.max(...order.map(c=>c.time))),
    cars:config.cars.map((car,id)=>({id,name:names[id],model:car.model,...car.skill?{skill:skillNames[car.skill]}:{}})),
    events,lapOrder,
    results:order.map(c=>({name:names[c.id],time:round(c.time),hits:c.hits}))}
}

// When each clip actually plays: one voice at a time, and a line more than lateLimit seconds
// behind its moment is dropped instead of talking about the past.
export function schedule(clips:Clip[],lateLimit=4):Slot[]{
  const slots:Slot[]=[]
  let free=0
  for(const clip of [...clips].sort((a,b)=>a.t-b.t)){
    const start=Math.max(clip.t,free)
    if(start-clip.t>lateLimit)continue
    slots.push({...clip,start})
    free=start+clip.duration
  }
  return slots
}

// The same race always gets the same commentary, so replays reuse it without asking an agent again.
export async function raceKey(config:RaceConfig){
  const data=new TextEncoder().encode(JSON.stringify(config))
  const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',data))
  return [...hash.slice(0,8)].map(b=>b.toString(16).padStart(2,'0')).join('')
}
