import {hz,random,type Race} from './race.ts'
import {lanes,length as forestLap} from './track.ts'
import {launch} from './flight.ts'
import {fateSeconds,type FateId} from './chaosTuning.ts'
import type {Pad} from './pads.ts'

type Car=Race['cars'][number]
// Every so often an eight-sided die decides what happens to the whole field. Times in seconds since the roll:
// the die tumbles until `named`, and the event acts from `acts` on.
export const fateRules={named:2,acts:4,
  // Sent back: the car protests, the verdict falls, and is carried out while the car still stands.
  verdict:6,carry:8,denied:.7,front:4,brake:30,
  // Spikes: when they come up, how close counts, what they cost at once and per second until the pits.
  up:7,halfLength:1.2,halfWidth:1.6,cost:50,leak:2,
  // A storm covers `stretch` metres with a row of boards every `row`, and spares a car it threw for `spare` seconds.
  stretch:110,row:10,spare:2.7,
  // How far ahead drivers see spikes and boards, and how much they avoid them.
  // On a circuit longer than `long`, spikes and storms lie this far ahead of the middle of the field, or hardly anybody
  // would meet them in time.
  long:800,spikesAhead:[100,320],stormAhead:[40,200],
  spikeLook:70,spikeCost:40,boardLook:28,boardCost:12} as const
export type Fate={
  // Which roll this is, its tick, the face that came up, what that face says, and what happens instead if that is impossible.
  index:number,start:number,face:number,rolled:FateId,id:FateId,
  // The car sent back, or -1, and how its protest ended.
  carId:number,verdict:''|'denied'|'upheld',
  // Where the spikes lie, in metres into the lap, and in which lanes. The boards of a storm.
  at:number,lanes:readonly number[],boards:readonly Pad[]
}
// One stream per roll and purpose, so no draw disturbs another.
function draws(race:Race,index:number,salt:number){
  const key=race.seed^salt^Math.imul(index+1,0x9e3779b9)
  const rng=random(Math.imul(key^(key>>>16),0x7feb352d)>>>0)
  rng()
  return rng
}
export const fateAge=(race:Race)=>race.fate?(race.tick-race.fate.start)/hz:0
export const spikesUp=(race:Race)=>race.fate?.id==='spikes' && fateAge(race)>=fateRules.up
const running=(c:Car)=>!isFinite(c.time) && !c.pit

function roll(race:Race,index:number){
  const face=Math.floor(draws(race,index,0x44494345)()*8),id=race.tuning.dice[face]
  race.fate={index,start:race.tick,face,rolled:id,id,carId:-1,verdict:'',at:0,lanes:[],boards:[]}
  race.events.emit('OnDice',race.tick,{face,fate:id})
}
function name(race:Race,fate:Fate){
  if(fate.id==='back'){
    const picks=race.order.slice(0,fateRules.front).filter(running)
    if(picks.length){
      const c=picks[Math.floor(draws(race,fate.index,0x4241434b)()*picks.length)]
      fate.carId=c.id
      c.accused=true
    }else fate.id='springs'
  }
  race.events.emit('OnFate',race.tick,{fate:fate.id,...fate.carId<0?{}:{carId:fate.carId}})
}
// Forget every slide, flight and shove.
function settle(c:Car){
  Object.assign(c,{drifting:false,skidding:false,slip:0,spin:0,recovery:0,kick:0,impact:0,draft:0,hold:0,boost:false,boostLeft:0,
    rocket:0,wild:false,lunge:false,prey:-1,knock:0,air:0,chain:0,spinNext:false,sideSpeed:0,vx:0,flat:'',padPass:-1,branch:0})
}
// Puts a car somewhere else, through a portal. Wear is judged by the road it really drove.
function place(c:Car,d:number,x:number,race:Race){
  const entry=race.course.pit?.entry??Infinity,length=race.trackLength
  c.entryD=c.d
  c.entryX=c.x
  c.serviceD+=d-c.d
  c.d=c.oldD=c.exitD=d
  c.x=c.aim=c.exitX=Math.max(-c.edge,Math.min(c.edge,x))
  c.jumpTick=race.tick
  c.pitting=c.pitDecided=false
  c.pitNext=entry+length*(Math.floor((d-entry)/length)+1)
  c.curve=race.runway(c)<=0
}
// Speed, flights and shoves belong to the place on the road. Tires, part and damage stay with the car.
const motion=['v','vx','sideSpeed','air','airTicks','airFromD','airToD','airFromX','airToX','chain','rocket','wild','lunge','prey','knock','knockTicks',
  'toss','tossSide','spinNext','flat','hitBy'] as const
function swap(race:Race,fate:Fate){
  const field=race.cars.filter(running),order=field.map((_,i)=>i),rng=draws(race,fate.index,0x53574150)
  // One big cycle, so nobody keeps their place.
  for(let i=order.length-1;i>0;i--){
    const j=Math.floor(rng()*i)
    ;[order[i],order[j]]=[order[j],order[i]]
  }
  const spots=field.map(c=>({d:c.d,x:c.x,motion:Object.fromEntries(motion.map(key=>[key,c[key]]))}))
  field.forEach((c,i)=>{
    const spot=spots[order[i]]
    settle(c)
    place(c,spot.d,spot.x,race)
    Object.assign(c,spot.motion)
  })
  // Cars that now overlap have to part before they can hit each other.
  race.contacts.fill(1)
  race.events.emit('OnSwap',race.tick,{})
}
function judge(race:Race,fate:Fate){
  const c=race.cars[fate.carId]
  if(isFinite(c.time))return
  // Only a first protest can be refused, so nobody is sent back twice.
  const denied=!c.protests++ && draws(race,fate.index,0x4a554447)()<fateRules.denied
  fate.verdict=denied?'denied':'upheld'
  race.events.emit('OnVerdict',race.tick,{carId:c.id,upheld:!denied})
}
function carry(race:Race,fate:Fate){
  const c=race.cars[fate.carId]
  c.held=c.accused=false
  if(fate.verdict!=='denied' || isFinite(c.time))return
  // Back to the start of the lap, but never further than a lap of the forest. Just past the line, so rounding never
  // counts it in the lap before.
  const start=Math.max(Math.floor(c.d/race.trackLength)*race.trackLength+.1,c.d-forestLap)
  let d=start,x:number|undefined
  // The first free spot from the line on.
  for(;d<start+60 && x===undefined;d+=x===undefined?6:0)
    x=lanes.find(lane=>!race.cars.some(o=>o!==c && running(o) && Math.abs(race.gap(o.d-d))<7 && Math.abs(o.x-lane)<3))
  settle(c)
  place(c,d,x??c.x,race)
  c.v=0
}
// Metres into the lap from which `ahead` is counted on a long circuit, or undefined where the whole lap is in reach.
function middle(race:Race){
  const field=race.order.filter(running)
  if(race.trackLength>fateRules.long && field.length)return field[field.length>>1].d
}
const within=(race:Race,d:number,from:number)=>(((d-from)%race.trackLength)+race.trackLength)%race.trackLength
const clear=(race:Race,d:number,x:number,metres:number)=>race.pads.every(p=>Math.abs(p.d-d)>=metres || Math.abs(p.x-x)>=1.7)
function laySpikes(race:Race,fate:Fate){
  const rng=draws(race,fate.index,0x5350494b)
  const open=[...lanes],from=middle(race),[near,far]=fateRules.spikesAhead
  fate.lanes=[0,1].map(()=>open.splice(Math.floor(rng()*open.length),1)[0])
  const find=()=>{
    const spots:number[]=[]
    for(let d=30;d<race.trackLength-30;d+=5){
      // Where the road divides, each branch keeps a lane open.
      if(race.course.split(d) && fate.lanes[0]*fate.lanes[1]>0)continue
      if(from!==undefined && (within(race,d,from)<near || within(race,d,from)>far))continue
      if(fate.lanes.every(x=>clear(race,d,x,12)))spots.push(d)
    }
    return spots
  }
  let spots=find()
  if(!spots.length){
    // The road ahead is divided all the way: one lane of each branch instead.
    fate.lanes=[fate.lanes[0],-fate.lanes[1]]
    spots=find()
  }
  fate.at=spots[Math.floor(rng()*spots.length)]
}
function layBoards(race:Race,fate:Fate){
  const {stretch,row}=fateRules,rng=draws(race,fate.index,0x53505247)
  // Far enough in that nobody is thrown back over the line.
  const first=70,last=race.trackLength-stretch-20,draw=rng(),field=middle(race),[near,far]=fateRules.stormAhead
  const from=field===undefined?first+draw*(last-first)
    :Math.max(first,Math.min(last,within(race,field+near+draw*(far-near),0))),boards:Pad[]=[]
  for(let d=from;d<=from+stretch;d+=row){
    const open=[...lanes]
    for(let n=1+Math.floor(rng()*2);n>0;n--){
      const x=open.splice(Math.floor(rng()*open.length),1)[0]
      // Never both lanes of a branch.
      if(race.course.split(d) && boards.some(b=>b.d===d && b.x*x>0))continue
      if(clear(race,d,x,6))boards.push({d,x})
    }
  }
  fate.boards=boards
}
function act(race:Race,fate:Fate){
  if(fate.id==='swap')swap(race,fate)
  else if(fate.id==='back'){
    const c=race.cars[fate.carId]
    c.held=true
    c.rocket=0
  }else if(fate.id==='spikes')laySpikes(race,fate)
  else if(fate.id==='springs')layBoards(race,fate)
  else if(fate.id==='green')for(const c of race.cars)if(!isFinite(c.time))c.freeStop=true
}
// Called before every tick.
export function tempt(race:Race){
  const {tick,fate}=race
  if(!race.diceOver)race.diceOver=race.cars.some(c=>c.d>=race.trackLength*(race.laps-1))
  if(fate){
    const age=tick-fate.start
    if(age===fateRules.named*hz)name(race,fate)
    if(age===fateRules.acts*hz)act(race,fate)
    if(fate.id==='back' && age===fateRules.verdict*hz)judge(race,fate)
    if(fate.id==='back' && age===fateRules.carry*hz)carry(race,fate)
    if(age>=fateRules.named*hz && age>=fateSeconds[fate.id]*hz)race.fate=undefined
  }
  const every=race.tuning.every*hz
  if(tick && tick%every===0 && !race.diceOver)roll(race,tick/every-1)
}
// A protesting car brakes to a stop and stays there, unless someone rams it.
export function hold(c:Car,race:Race){
  c.drifting=c.skidding=c.braking=c.earlyBrake=c.boost=false
  c.slip=c.spin=c.recovery=c.vx=c.sideSpeed=c.target=0
  if(c.impact)c.impact--
  if(c.steady)c.steady--
  c.v=Math.max(0,c.v-fateRules.brake/hz)
  c.d+=c.v/hz*race.course.progress(c.d,c.x)
  c.curve=race.runway(c)<=0
}
export function touchDisasters(c:Car,race:Race){
  if(c.leaking && !c.pit){
    const lost=Math.min(c.tire,fateRules.leak/hz)
    c.tire-=lost
    c.torn+=lost
  }
  const {fate}=race
  if(!fate || c.air || c.pit)return
  if(spikesUp(race) && c.spiked!==fate.index && Math.abs(race.gap(c.d-fate.at))<=fateRules.halfLength &&
    fate.lanes.some(x=>Math.abs(c.x-x)<fateRules.halfWidth)){
    const lost=Math.min(c.tire,fateRules.cost)
    c.spiked=fate.index
    c.tire-=lost
    c.torn+=lost
    c.leaking=true
    race.events.emit('OnSpikes',race.tick,{carId:c.id})
  }
  if(fate.boards.length && race.tick-c.springTick>=fateRules.spare*hz &&
    fate.boards.some(b=>Math.abs(race.gap(c.d-b.d))<=fateRules.halfLength && Math.abs(c.x-b.x)<fateRules.halfWidth)){
    c.springTick=race.tick
    c.hitBy=-1
    launch(c,race,'storm')
  }
}
// What a lane costs a driver because of what lies in it.
export function dangerCost(c:Car,lane:number,race:Race){
  const {fate}=race
  if(!fate)return 0
  const {spikeLook,spikeCost,boardLook,boardCost}=fateRules
  let cost=0
  if(fate.lanes.includes(lane)){
    const ahead=race.gap(fate.at-c.d)
    // Dearer the further the next open lane is, so drivers cross a blocked one to get there.
    if(ahead>0 && ahead<spikeLook)cost+=spikeCost+8*Math.min(...lanes.filter(x=>!fate.lanes.includes(x)).map(x=>Math.abs(x-lane)))
  }
  for(const b of fate.boards){
    const ahead=race.gap(b.d-c.d)
    if(b.x===lane && ahead>0 && ahead<boardLook)cost+=boardCost
  }
  return cost
}
