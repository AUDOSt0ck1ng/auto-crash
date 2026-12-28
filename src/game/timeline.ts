import type {Simulator} from '../../rulesets/index.ts'
import type {RaceConfig} from './race.ts'
import {IncidentDetector} from './incidents.ts'
import {fateText} from './fateText.ts'

// The replay seek bar: where each lap starts and which moments are worth jumping to. No DOM here.
export type Kind='crash'|'pass'|'skill'|'fate'
export type Happening={t:number,kind:Kind,weight:number,text:string}
export type Moment={t:number,kind:Kind,score:number,lines:string[]}
export type Timeline={duration:number,ticks:number,laps:{lap:number,t:number}[],moments:Moment[]}

const skillNames={warp:'亞空間跳躍',dash:'暴走衝鋒'} as const
// How much each kind of event makes a moment worth marking. Taking the lead counts most among passes.
export const weights={fate:4,verdict:5,spikes:4,spring:1,land:4,launch:4,lead:4,side:3,interrupted:4,skill:3,rear:2,pass:1}
// Events this close together are one moment.
export const gap=2.5

// Runs the race headless on its own ruleset, as the replay will play it.
export function timeline(sim:Simulator,config:RaceConfig,names:string[]):Timeline{
  const race=new sim.Race(structuredClone(config))
  const seconds=(tick:number)=>Math.round(tick/sim.hz*100)/100
  const happenings:Happening[]=[]
  const add=(tick:number,kind:Kind,weight:number,text:string)=>happenings.push({t:seconds(tick),kind,weight,text})
  const on=race.events?.on.bind(race.events)
  if(on){
    on('OnOvertake',e=>add(e.tick,'pass',weights.pass,`${names[e.carId]} 超車 ${names[e.otherId]}`))
    // The event of a rear hit lists the cars in no telling order; the detector knows who hit whom.
    const detector=new IncidentDetector().attach(race,sim.hz,config)
    detector.onIncident=i=>{
      if(i.kind==='rearHit' && i.otherId!==undefined)add(i.tick,'crash',weights.rear,`${names[i.carId]} 追撞 ${names[i.otherId]}`)
    }
    on('OnCollision',e=>{if(e.kind!=='rear')add(e.tick,'crash',weights.side,`${names[e.carId]} 側撞 ${names[e.otherId]}`)})
    on('OnLaunch',e=>add(e.tick,'crash',weights.launch,e.byId===undefined?`${names[e.carId]} 噴飛`
      :`${names[e.byId]} 暴衝把 ${names[e.carId]} 撞飛`))
    on('OnLand',e=>{if(e.otherId!==undefined)add(e.tick,'crash',weights.land,`${names[e.carId]} 從天而降砸中 ${names[e.otherId]}`)})
    on('OnFate',e=>{if(e.fate!=='none')add(e.tick,'fate',weights.fate,
      `突發事件：${fateText[e.fate].name}${e.carId===undefined?'':`，${names[e.carId]} 被點名`}`)})
    on('OnVerdict',e=>add(e.tick,'fate',weights.verdict,`${names[e.carId]} ${e.upheld?'抗議成功':'抗議無效，遣返起點'}`))
    on('OnSpikes',e=>add(e.tick,'fate',weights.spikes,`${names[e.carId]} 踩中道刺`))
    on('OnSpring',e=>add(e.tick,'fate',weights.spring,`${names[e.carId]} 被彈簧板彈飛`))
    on('OnPitEnter',e=>add(e.tick,'skill',weights.skill,`${names[e.carId]} 進站補胎`))
    on('OnPitPart',e=>add(e.tick,'skill',weights.skill,`${names[e.carId]} 抽到 ${e.part}`))
    on('OnSkillActivate',e=>add(e.tick,'skill',weights.skill,`${names[e.carId]} 發動 ${skillNames[e.skill]}`))
    on('OnSkillEnd',e=>{if(e.reason==='interrupted')add(e.tick,'skill',weights.interrupted,`${names[e.carId]} 的 ${skillNames[e.skill]} 被打斷`)})
  }
  const laps:Timeline['laps']=[]
  let lap=0,leader=race.order[0]?.id
  while(!race.done){
    race.step()
    const first=race.order[0].id
    if(first!==leader && !race.done)add(race.tick,'pass',weights.lead,`${names[first]} 搶下領先`)
    leader=first
    const now=Math.min(race.laps-1,Math.floor(Math.max(...race.cars.map(c=>c.d))/(race.trackLength??sim.length)))
    if(now>lap){
      lap=now
      laps.push({lap:lap+1,t:seconds(race.tick)})
    }
  }
  return {duration:seconds(race.tick),ticks:race.tick,laps,moments:moments(happenings,race.tick/sim.hz)}
}

// Groups events into moments and keeps the best: a moment spans at most `gap` seconds from its first
// event, needs a score of 3 (a crash and a pass, a skill, a lead change), and a race shows at most one
// moment for every 8 seconds. A moment is the kind that weighs most in it, and lists its 4 heaviest
// events, repeats counted.
export function moments(happenings:Happening[],duration:number,limit=Math.max(1,Math.ceil(duration/8))):Moment[]{
  const groups:Happening[][]=[]
  for(const h of [...happenings].sort((a,b)=>a.t-b.t)){
    const group=groups.at(-1)
    if(group && h.t-group[0].t<=gap)group.push(h)
    else groups.push([h])
  }
  return groups.map(group=>{
    const kinds=new Map<Kind,number>(),texts=new Map<string,{n:number,weight:number}>()
    for(const h of group){
      kinds.set(h.kind,(kinds.get(h.kind)??0)+h.weight)
      const seen=texts.get(h.text)??{n:0,weight:0}
      texts.set(h.text,{n:seen.n+1,weight:seen.weight+h.weight})
    }
    const kind=[...kinds].reduce((a,b)=>b[1]>a[1]?b:a)[0]
    const sorted=[...texts].sort((a,b)=>b[1].weight-a[1].weight)
    const lines=sorted.slice(0,4).map(([text,{n}])=>n>1?`${text} ×${n}`:text)
    if(sorted.length>4)lines.push('…')
    return {t:group[0].t,kind,score:group.reduce((sum,h)=>sum+h.weight,0),lines}
  })
    .filter(m=>m.score>=3)
    .sort((a,b)=>b.score-a.score || a.t-b.t)
    .slice(0,limit)
    .sort((a,b)=>a.t-b.t)
}

// m:ss.s, with a minus sign before GO.
export function clock(seconds:number){
  const tenths=Math.floor(Math.abs(seconds)*10+1e-6)
  return `${seconds<0?'-':''}${Math.floor(tenths/600)}:${((tenths%600)/10).toFixed(1).padStart(4,'0')}`
}
