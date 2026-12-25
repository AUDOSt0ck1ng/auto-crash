import type {Simulator} from '../../rulesets/index.ts'
import type {Race,RaceConfig} from './race.ts'

// The incident detector behind the crash report: what happened to each car and which of its build choices
// or its state at that moment explain it. Rule based and deterministic, no DOM here.
// It reads events and the per-car counters every ruleset since v13 keeps, and guards fields an old one lacks.

// Seen from carId. otherId is the other car involved, if any.
export type IncidentKind=
  'spin'|'slip'|'wall'|'drift'|'turbo'|
  // rearHit: carId ran into otherId from behind. rearEnded: otherId ran into carId. side: a side swipe.
  'rearHit'|'rearEnded'|'side'|
  // pass: carId overtook otherId. passed: otherId overtook carId. lead / lostLead: first place changed hands.
  'pass'|'passed'|'lead'|'lostLead'|
  'interrupted'|'pitPart'|'launch'|'land'|'spikes'|'fate'
export type CauseId=
  // Grip and tires.
  'overload'|'banana'|'noGrip'|'worn'|'drifting'|'braking'|'awd'|
  // Contact.
  'bumped'|'noProtection'|'armored'|'noHandling'|'duck'|
  // Pace.
  'turbo'|'engine'|'noEngine'|'rivalSlip'|'rivalBrake'|'ownSlip'|'pit'|'dash'|
  'luck'
export type Incident={t:number,tick:number,carId:number,otherId?:number,kind:IncidentKind,causes:CauseId[]}

// The car as the rules read it. Every field may be missing on an old ruleset.
type Loose={[key:string]:unknown}
const num=(o:Loose|undefined,key:string)=>{const v=o?.[key];return typeof v==='number' && isFinite(v)?v:0}
const flag=(o:Loose|undefined,key:string)=>o?.[key]===true
const loose=(o:unknown)=>(o && typeof o==='object'?o:undefined) as Loose|undefined

// What the detector remembers of a car from the tick before: counters to diff, and the state a slide
// clears on the very tick it starts (a skid ends the drift).
type Before={slips:number,spins:number,walls:number,drifts:number,boostLeft:number,drifting:boolean,braking:boolean,impact:number}
const before=(c:Loose):Before=>({slips:num(c,'slips'),spins:num(c,'spins'),walls:num(c,'walls'),drifts:num(c,'drifts'),
  boostLeft:num(c,'boostLeft'),drifting:flag(c,'drifting'),braking:flag(c,'braking'),impact:num(c,'impact')})

// Everything a cause rule may look at: the car, its build, the other car and the tick before.
export type Scene={kind:IncidentKind,car:Loose,prev:Before,config:Loose,other?:Loose}
const tuning=(s:Scene,key:string)=>num(loose(s.config.tuning),key)
const equipment=(s:Scene)=>loose(loose(s.car.spec)?.equipment)
const sliding=(c:Loose|undefined)=>flag(c,'skidding') || num(c,'spin')>0
const crash:IncidentKind[]=['spin','slip','wall']
const contact:IncidentKind[]=['rearEnded','side','launch','land']
const ahead:IncidentKind[]=['pass','lead']
const behind:IncidentKind[]=['passed','lostLead']

// The fixed cause table. Each rule names the incidents it can explain and how strongly it applies
// (0: not at all). An incident keeps its two strongest causes; ties go to the earlier rule.
export const causeRules:{id:CauseId,kinds:readonly IncidentKind[],score:(s:Scene)=>number}[]=[
  {id:'bumped',kinds:[...crash,...behind,'interrupted'],score:s=>s.prev.impact>0 || num(s.car,'impact')>0?5:0},
  {id:'banana',kinds:[...crash,'interrupted'],score:s=>num(equipment(s),'penalty')>0?4:0},
  {id:'overload',kinds:[...crash,'interrupted'],score:s=>{
    const capacity=num(s.car,'capacity')
    return capacity>0 && num(s.car,'demand')>capacity?3:0
  }},
  {id:'noGrip',kinds:crash,score:s=>tuning(s,'grip')===0?2.5:0},
  {id:'drifting',kinds:crash,score:s=>s.prev.drifting || flag(s.car,'drifting')?3.5:0},
  {id:'braking',kinds:crash,score:s=>s.prev.braking || flag(s.car,'braking')?2:0},
  {id:'worn',kinds:[...crash,...behind],score:s=>{const tire=num(s.car,'tire');return 'tire' in s.car && tire<25?4.5-tire/10:0}},
  {id:'awd',kinds:crash,score:s=>flag(loose(s.car.spec),'awd')?1.5:0},
  {id:'noHandling',kinds:['wall','side'],score:s=>tuning(s,'handling')===0?2:0},
  {id:'duck',kinds:contact,score:s=>s.car.model==='duck'?3:0},
  {id:'noProtection',kinds:contact,score:s=>tuning(s,'protection')===0?2.5:0},
  {id:'armored',kinds:[...contact,'rearHit'],score:s=>tuning(s,'protection')>=2?2:0},
  {id:'rivalSlip',kinds:[...ahead,'rearHit'],score:s=>sliding(s.other)?5:0},
  {id:'rivalBrake',kinds:['rearHit'],score:s=>flag(s.other,'braking')?3:0},
  {id:'dash',kinds:[...ahead,'rearHit'],score:s=>num(s.car,'dashLeft')>0?4:0},
  {id:'turbo',kinds:ahead,score:s=>flag(s.car,'boost') || num(s.car,'boostLeft')>0?4.5:0},
  {id:'engine',kinds:ahead,score:s=>tuning(s,'engine')>=2?2:tuning(s,'engine')===1?1:0},
  {id:'ownSlip',kinds:[...behind,'interrupted'],score:s=>sliding(s.car)?5:0},
  {id:'pit',kinds:behind,score:s=>s.car.pit || flag(s.car,'pitting')?4:0},
  {id:'noEngine',kinds:behind,score:s=>tuning(s,'engine')===0?1.5:0}
]

export function causesOf(scene:Scene):CauseId[]{
  const found=causeRules.map((rule,i)=>({id:rule.id,i,score:rule.kinds.includes(scene.kind)?rule.score(scene):0}))
    .filter(f=>f.score>0)
    .sort((a,b)=>b.score-a.score || a.i-b.i)
    .slice(0,2)
    .map(f=>f.id)
  return found.length?found:['luck']
}

// Watches one race. Attach it to a race before it runs, call sample() after every step (headless or live),
// and attach it again, or make a new one, when a new race begins. onIncident hears each one as it happens.
export class IncidentDetector{
  incidents:Incident[]=[]
  onIncident?:(incident:Incident)=>void
  private race?:Race
  private hz=120
  private config?:RaceConfig
  private prev:Before[]=[]
  private leader:number|undefined
  private off:(()=>void)[]=[]
  attach(race:Race,hz:number,config:RaceConfig){
    this.detach()
    this.race=race
    this.hz=hz
    this.config=config
    this.incidents=[]
    this.prev=race.cars.map(c=>before(c as unknown as Loose))
    this.leader=race.order[0]?.id
    const events=race.events as unknown as {on?:(type:string,listener:(e:Loose)=>void)=>(()=>void)|void}|undefined
    const on=(type:string,listener:(e:Loose)=>void)=>{
      const off=events?.on?.(type,listener)
      if(typeof off==='function')this.off.push(off)
    }
    const id=(e:Loose,key:string)=>{const v=e[key];return typeof v==='number'?v:undefined}
    on('OnCollision',e=>{
      const a=id(e,'carId'),b=id(e,'otherId'),tick=num(e,'tick')
      if(a===undefined || b===undefined)return
      if(e.kind!=='rear'){
        this.add(tick,a,'side',b)
        this.add(tick,b,'side',a)
        return
      }
      // The one behind before the hit did the hitting.
      const ca=this.car(a),cb=this.car(b)
      const diff=num(cb,'oldD')-num(ca,'oldD')
      const gap=race.gap?.(diff)??diff
      const [hitter,victim]=gap>=0?[a,b]:[b,a]
      this.add(tick,hitter,'rearHit',victim)
      this.add(tick,victim,'rearEnded',hitter)
    })
    on('OnOvertake',e=>{
      const a=id(e,'carId'),b=id(e,'otherId'),tick=num(e,'tick')
      if(a===undefined || b===undefined)return
      this.add(tick,a,'pass',b)
      this.add(tick,b,'passed',a)
    })
    on('OnSkillEnd',e=>{
      const a=id(e,'carId')
      if(a!==undefined && e.reason==='interrupted')this.add(num(e,'tick'),a,'interrupted')
    })
    on('OnPitPart',e=>{const a=id(e,'carId');if(a!==undefined)this.add(num(e,'tick'),a,'pitPart')})
    on('OnLaunch',e=>{const a=id(e,'carId');if(a!==undefined)this.add(num(e,'tick'),a,'launch',id(e,'byId'))})
    on('OnLand',e=>{
      const a=id(e,'carId'),b=id(e,'otherId'),tick=num(e,'tick')
      if(a===undefined || b===undefined)return
      this.add(tick,a,'land',b)
      this.add(tick,b,'land',a)
    })
    on('OnSpikes',e=>{const a=id(e,'carId');if(a!==undefined)this.add(num(e,'tick'),a,'spikes')})
    on('OnFate',e=>{const a=id(e,'carId');if(a!==undefined && e.fate!=='none')this.add(num(e,'tick'),a,'fate')})
    return this
  }
  detach(){
    for(const off of this.off)off()
    this.off=[]
    this.race=undefined
  }
  // Reads what the last step changed: counters per car and who leads.
  sample(){
    const race=this.race
    if(!race)return
    const tick=race.tick
    race.cars.forEach((raw,i)=>{
      const c=raw as unknown as Loose,was=this.prev[i]??before(c),now=before(c)
      const id=num(c,'id')
      // The tick before is what the causes read, so they are added before it is replaced.
      if(now.spins>was.spins)this.add(tick,id,'spin')
      else if(now.slips>was.slips)this.add(tick,id,'slip')
      if(now.walls>was.walls)this.add(tick,id,'wall')
      if(now.drifts>was.drifts)this.add(tick,id,'drift')
      if(was.boostLeft<=0 && now.boostLeft>0)this.add(tick,id,'turbo')
      this.prev[i]=now
    })
    const first=race.order[0]?.id
    if(first!==undefined && first!==this.leader && !race.done){
      this.add(tick,first,'lead',this.leader)
      if(this.leader!==undefined)this.add(tick,this.leader,'lostLead',first)
    }
    this.leader=first
  }
  private car(id:number){return this.race?.cars[id] as unknown as Loose|undefined}
  private add(tick:number,carId:number,kind:IncidentKind,otherId?:number){
    const car=this.car(carId)
    if(!car || !this.config)return
    const config=loose(this.config.cars[carId]) ?? {}
    const prev=this.prev[carId] ?? before(car)
    const scene:Scene={kind,car,prev,config,other:otherId===undefined?undefined:this.car(otherId)}
    const incident:Incident={t:Math.round(tick/this.hz*100)/100,tick,carId,kind,causes:causesOf(scene)}
    if(otherId!==undefined)incident.otherId=otherId
    this.incidents.push(incident)
    this.onIncident?.(incident)
  }
}

// Each car's part as its ruleset rolled it: the name, and the cornering penalty in percent.
export type PartInfo={name:string,penalty:number}
export type Detected={incidents:Incident[],order:number[],duration:number,parts:PartInfo[]}
export function partsOf(race:Race):PartInfo[]{
  return race.cars.map(c=>{
    const e=loose(loose((c as unknown as Loose).spec)?.equipment)
    return {name:typeof e?.name==='string'?e.name:'零件',penalty:num(e,'penalty')}
  })
}
// Runs the race headless on its own ruleset, as the replay will play it, and lists what happened.
export function detect(sim:Simulator,config:RaceConfig):Detected{
  const race=new sim.Race(structuredClone(config))
  const parts=partsOf(race)
  const detector=new IncidentDetector().attach(race,sim.hz,config)
  while(!race.done){
    race.step()
    detector.sample()
  }
  detector.detach()
  return {incidents:detector.incidents,order:race.order.map(c=>c.id),duration:Math.round(race.tick/sim.hz*100)/100,parts}
}
