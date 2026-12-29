import type {Simulator} from '../../rulesets/index.ts'
import type {RaceConfig} from '../game/race.ts'
import type {CarIntro} from '../garage/carStory.ts'
import {models} from '../game/vehicles.ts'
import {IncidentDetector,partsOf,type CauseId,type Incident,type IncidentKind} from '../game/incidents.ts'
import {causeNoun,repeat,settle} from '../game/incidentReport.ts'
import {fateText} from '../game/fateText.ts'
import {finishers,teamOf,teamScore,winningTeam} from '../game/chaos.ts'

// Commentary logic shared by the page, the dev server and the tests. No DOM here.
// by is set on the lines of the 賽評, the second person of a two-person broadcast.
export type Line={t:number,text:string,by?:'side'}
export type Clip=Line&{file:string,duration:number}
export type Slot=Clip&{start:number}
// One thing worth talking about. car did it (or it happened to car), other is the car it involved.
// why explains it from car's side and otherWhy from the other's. The same thing again soon after is
// one event: count times, the last at until.
export type Told={t:number,type:string,car?:string,other?:string,detail?:string,
  why?:string[],otherWhy?:string[],count?:number,until?:number,
  // Chaos: both cars are of one team.
  mate?:true}
type Score=Record<string,number>
export type Digest={
  // Chaos races only: the teams, how it ended, and how long the others had once the first was home.
  mode?:'chaos',teams?:{name:string,cars:string[]}[],score?:Score,winner?:string,countdown?:number,
  laps:number,trackLength:number,duration:number,
  // Known before the start (preview.ts): the circuit, and on each car what it is like and how it suits it.
  track?:{name:string,note:string},
  // cornerPenalty is what the part costs in bends, in percent; points are the build points spent.
  // The player's car also brings what its car card says.
  cars:({id:number,name:string,model:string,skill?:string,part?:string,cornerPenalty?:number,points?:Record<string,number>,
    note?:string,partQuality?:string,partEffect?:string,driving?:string,carFit?:string,partFit?:string}&Partial<CarIntro>)[],
  grid:string[],
  events:Told[],
  // score is what the places at that moment would give (chaos).
  lapOrder:{lap:number,order:string[],score?:Score}[],
  // drifts and turbos are too common to be events, so they are only counted.
  results:{name:string,time:number,hits:number,drifts:number,turbos:number,
    // Chaos: what the place was worth; late cars were not home in time and score nothing.
    points?:number,late?:true}[]}

const skillNames={warp:'亞空間跳躍',dash:'暴走衝鋒'} as const
// Cars are named as the garage names them, so no caster needs to know the code names.
const modelName=(model:string)=>(models as Record<string,{name:string}>)[model]?.name??model
const round=(n:number)=>Math.round(n*100)/100

// The incidents told to the caster. The rest are the other side of one of these, or only counted.
const told:Partial<Record<IncidentKind,string>>={rearHit:'追撞',side:'側撞',pass:'超車',lead:'搶下領先',
  spin:'打滑轉圈',slip:'打滑',wall:'撞牆',interrupted:'技能被打斷',launch:'被撞飛',land:'空中落下相撞',spikes:'踩中道刺'}
const mirror:Partial<Record<IncidentKind,IncidentKind>>={side:'side',land:'land',pass:'passed',lead:'lostLead',rearHit:'rearEnded'}
// True of a build all race long, so they are told once with the car instead of at every event.
const standing=new Set<CauseId>(['noGrip','noProtection','armored','noHandling','noEngine','engine','duck','awd','luck'])
const takesLead='超車搶下領先'
const pointNames={engine:'引擎',grip:'抓地',handling:'操控',protection:'防護'} as const

// Folds events in time order: a pass that takes the lead is one event, a skid that ends in a spin is
// the spin, and the same thing between the same cars again within `repeat` seconds is counted.
export function condense(events:Told[]):Told[]{
  const list:Told[]=[]
  const same=(a:Told,b:Told)=>a.car===b.car && a.other===b.other
  const explain=(l:Told,e:Told)=>{
    if(!l.why && e.why)l.why=e.why
    if(!l.otherWhy && e.otherWhy)l.otherWhy=e.otherWhy
  }
  for(const e of [...events].sort((a,b)=>a.t-b.t)){
    const recent=(within:number,match:(l:Told)=>boolean)=>[...list].reverse().find(l=>e.t-(l.until??l.t)<=within && match(l))
    const pair=e.type===told.lead?told.pass:e.type===told.pass?told.lead:undefined
    const half=pair && recent(1,l=>l.type===pair && !l.count && same(l,e))
    if(half){
      half.type=takesLead
      explain(half,e)
      continue
    }
    const skid=e.type===told.spin && recent(2,l=>l.type===told.slip && l.car===e.car)
    if(skid)list.splice(list.indexOf(skid),1)
    const again=recent(repeat,l=>l.type===e.type && l.detail===e.detail && same(l,e))
    if(again){
      again.count=(again.count??1)+1
      again.until=e.t
      explain(again,e)
      continue
    }
    list.push({...e})
  }
  return list
}

// Eight cars that ram each other all race long: passes are left to the order of each lap, a blow
// that throws a car is one event told from the car that struck, and the last lap is the leader's.
export function chaosEvents(events:Told[]):Told[]{
  const blows=[told.rearHit,told.side],last=events.find(e=>e.type==='進入最後一圈'),list:Told[]=[]
  const thrown=events.filter(e=>e.type===told.launch && e.other)
  const near=(a:Told,b:Told)=>Math.abs(a.t-b.t)<=.05
  const struck=(hit:Told,e:Told)=>near(hit,e) && (hit.car===e.other && hit.other===e.car || hit.type===told.side && hit.car===e.car && hit.other===e.other)
  for(const e of events){
    if(e.type===told.pass || e.type==='進入最後一圈' && e!==last)continue
    if(blows.includes(e.type) && thrown.some(l=>struck(e,l)))continue
    if(!thrown.includes(e)){
      list.push(e.type===told.launch?{...e,type:'噴飛'}:e)
      continue
    }
    const hit=events.find(b=>blows.includes(b.type) && struck(b,e)),turned=hit?.car===e.car
    const why=turned?hit?.otherWhy:hit?.why,otherWhy=e.why??(turned?hit?.why:hit?.otherWhy)
    list.push({t:e.t,type:'撞飛',car:e.other,other:e.car,...why&&{why},...otherWhy&&{otherWhy}})
  }
  return list
}

// Runs the race headless on its own ruleset and lists what a commentator would talk about: the
// incidents of the crash report with their causes, plus skills, pit stops and the final lap.
export function digest(sim:Simulator,config:RaceConfig,names:string[]):Digest{
  const race=new sim.Race(structuredClone(config))
  const seconds=(tick:number)=>round(tick/sim.hz)
  const events:Told[]=[]
  const add=(tick:number,type:string,car?:number,detail?:string)=>{
    const event:Told={t:seconds(tick),type}
    if(car!==undefined)event.car=names[car]
    if(detail)event.detail=detail
    events.push(event)
  }
  const parts=partsOf(race)
  const detector=new IncidentDetector().attach(race,sim.hz,config)
  const on=race.events?.on.bind(race.events)
  if(on){
    on('OnSkillActivate',e=>add(e.tick,'發動技能',e.carId,skillNames[e.skill]))
    on('OnPitEnter',e=>add(e.tick,'進站補胎',e.carId))
    on('OnPitPart',e=>add(e.tick,'維修站隨機加裝'+e.part,e.carId))
    on('OnPitExit',e=>add(e.tick,'換胎完成出站',e.carId))
    on('OnFinalLap',e=>add(e.tick,'進入最後一圈',e.carId))
    on('OnFate',e=>{if(e.fate!=='none')add(e.tick,'突發事件',e.carId,fateText[e.fate].name)})
    on('OnVerdict',e=>add(e.tick,e.upheld?'抗議成功，留在原地':'抗議無效，遣返起點',e.carId))
  }
  const chaos=config.mode==='chaos',teams=['我方','敵方']
  if(chaos)on?.('OnDash',e=>{
    if(e.otherId===undefined)return
    add(e.tick,'衝鋒鎖定',e.carId)
    events.at(-1)!.other=names[e.otherId]
  })
  const scoreOf=(ids:number[]):Score=>{
    const score=teamScore(ids,race.tuning.points)
    return {[teams[0]]:score[0],[teams[1]]:score[1]}
  }
  const lapOrder:Digest['lapOrder']=[]
  let lap=0,settled=false
  while(!race.done){
    race.step()
    detector.sample()
    if(!settled && race.tick>=settle*sim.hz){
      settled=true
      add(race.tick,'起跑後排名',undefined,race.order.map(c=>names[c.id]).join('、'))
    }
    const lead=Math.max(...race.cars.map(c=>c.d))
    const now=Math.min(race.laps,Math.floor(lead/(race.trackLength??sim.length)))
    if(now>lap){
      lap=now
      lapOrder.push({lap,order:race.order.map(c=>names[c.id]),...chaos&&{score:scoreOf(race.order.map(c=>c.id))}})
    }
  }
  detector.detach()
  const {incidents}=detector
  const nouns=(i?:Incident)=>{
    const list=i?.causes.filter(c=>!standing.has(c)).map(c=>causeNoun(c,parts[i.carId]))
    return list?.length?list:undefined
  }
  incidents.forEach((i,n)=>{
    const type=told[i.kind]
    // The grid sorting itself out is told once, as the order after it.
    if(!type || (i.kind==='pass' || i.kind==='lead') && i.t<settle)return
    const other=i.otherId
    const isMirror=(a:Incident|undefined,b:Incident|undefined)=>!!a && !!b && mirror[a.kind]===b.kind && a.tick===b.tick && a.carId===b.otherId && a.otherId===b.carId
    // Both cars of a side swipe or a landing are listed, one right after the other: tell the first.
    if((i.kind==='side' || i.kind==='land') && isMirror(incidents[n-1],i))return
    const event:Told={t:i.t,type,car:names[i.carId]}
    if(other!==undefined)event.other=names[other]
    const why=nouns(i),otherWhy=isMirror(i,incidents[n+1])?nouns(incidents[n+1]):undefined
    if(why)event.why=why
    if(otherWhy)event.otherWhy=otherWhy
    events.push(event)
  })
  const count=(id:number,kind:IncidentKind)=>incidents.filter(i=>i.carId===id && i.kind===kind).length
  const points=(tuning:object|undefined)=>{
    const spent=Object.entries(pointNames).map(([key,name])=>[name,(tuning as Record<string,number>|undefined)?.[key]??0] as const).filter(([,n])=>n>0)
    return spent.length?{points:Object.fromEntries(spent)}:{}
  }
  const order=race.order,home=chaos?finishers(order,race.tuning.window):[]
  const story=condense(chaos?chaosEvents(events):events)
  if(chaos)for(const e of story)if(e.other && teamOf(names.indexOf(e.car!))===teamOf(names.indexOf(e.other)))e.mate=true
  return {...chaos&&{mode:'chaos' as const,teams:teams.map((name,team)=>({name,cars:names.slice(0,config.cars.length).filter((_,id)=>teamOf(id)===team)})),
    score:scoreOf(home),winner:teams[winningTeam(home,race.tuning.points)],countdown:race.tuning.window},
    laps:race.laps,trackLength:Math.round((race.trackLength??sim.length)),
    duration:round(Math.max(...order.map(c=>c.time))),
    cars:config.cars.map((car,id)=>({id,name:names[id],model:modelName(car.model),...car.skill?{skill:skillNames[car.skill]}:{},
      part:parts[id].name,...parts[id].penalty?{cornerPenalty:parts[id].penalty}:{},...points(car.tuning)})),
    // Grid boxes in order, left to right as the start camera sees them; in chaos the last four stand behind. Older races use car order.
    grid:config.cars.map((_,id)=>id).sort((a,b)=>(config.grid?.[a]??a)-(config.grid?.[b]??b)).map(id=>names[id]),
    events:story,lapOrder,
    results:order.map(c=>({name:names[c.id],time:round(c.time),hits:c.hits,
      drifts:count(c.id,'drift'),turbos:count(c.id,'turbo'),
      ...chaos&&(home.includes(c.id)?{points:race.tuning.points[home.indexOf(c.id)]}:{points:0,late:true as const})}))}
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

// A stretch in seconds from GO with no voice on air.
export type Gap={from:number,to:number}
// How long the caster may be quiet before it sounds as if they left.
export const silence=3
// Every stretch of `silence` seconds or more without a voice, from the first line (or GO) to the
// last finish. The countdown to GO is no silence: the screen beeps through it. Rounded inwards, so what fits the numbers fits the silence.
export function silences(clips:Clip[],duration:number):Gap[]{
  const slots=schedule(clips),gaps:Gap[]=[]
  let quiet=Math.min(0,slots[0]?.start??0)
  const busy=[{start:-3,end:0},...slots.map(s=>({start:s.start,end:s.start+s.duration})),{start:duration,end:duration}]
  for(const {start,end} of busy.sort((a,b)=>a.start-b.start)){
    if(start-quiet>=silence)gaps.push({from:Math.ceil(round(quiet)*10)/10,to:Math.floor(round(start)*10)/10})
    quiet=Math.max(quiet,end)
  }
  return gaps
}
export const gapAt=(gaps:Gap[],t:number)=>gaps.find(g=>t>=g.from && t<g.to)
// The new clips that fit in the silences, one after another, moved earlier if they would run into
// the next written line. One that starts outside them or cannot fit is left out.
export function fillIn(clips:Clip[],gaps:Gap[]):Clip[]{
  const placed:Clip[]=[],free=new Map<Gap,number>()
  for(const clip of [...clips].sort((a,b)=>a.t-b.t)){
    const gap=gapAt(gaps,clip.t)
    if(!gap)continue
    const t=Math.max(free.get(gap)??gap.from,Math.min(clip.t,gap.to-clip.duration))
    if(t+clip.duration>gap.to)continue
    placed.push({...clip,t})
    free.set(gap,t+clip.duration)
  }
  return placed
}

// Seconds the cars wait on the grid before GO so the opening is heard: never under the 3 s countdown.
export function lead(slots:Slot[]){
  return Math.max(3,-Math.min(0,...slots.map(s=>s.start)))
}

// A passage is several sentences in one clip, shown one at a time. Nobody knows when each is spoken,
// so every one gets its share of the clip by length. Very short ones stay with the next.
export function captionAt({text,start,duration}:Slot,seconds:number){
  const parts:string[]=[]
  for(const piece of text.match(/[^。！？!?；…]+[。！？!?；…」』）~～]*|[。！？!?；…]+/g)??[text]){
    const last=parts.at(-1)
    if(last!==undefined && (last.length<8 || piece.length<4))parts[parts.length-1]=last+piece
    else parts.push(piece)
  }
  let left=(seconds-start)/duration*text.length
  for(const part of parts){
    left-=part.length
    if(left<0)return part.trim()
  }
  return parts.at(-1)!.trim()
}
// What to do at `seconds` after GO: start every line whose airtime has begun and not yet ended.
// A line whose airtime passed unplayed (the tab was hidden, a frame stalled) is skipped, so missed
// lines never pile up and play at once. played is updated in place.
export function due(slots:Slot[],played:Set<Slot>,seconds:number){
  const play:Slot[]=[]
  let caption:string|undefined,by:Line['by']
  for(const slot of slots){
    if(seconds<slot.start)break
    const airing=seconds<slot.start+slot.duration
    if(!played.has(slot)){
      played.add(slot)
      if(airing)play.push(slot)
    }
    if(airing){
      caption=captionAt(slot,seconds)
      by=slot.by
    }
  }
  return {play,caption,...by&&{by}}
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
