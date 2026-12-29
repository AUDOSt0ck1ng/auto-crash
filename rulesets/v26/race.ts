import {courseOf,type TrackId} from './courses.ts'
import type {Course} from './course.ts'
import {gravity} from './gravity.ts'
import {styleOf,styleRules} from './driving.ts'
import {plainSpec} from './skillBalance.ts'
import {pitRules,pitLine,shouldPit,stopSeconds} from './pit.ts'
import {drawPart,fitPart,startGear,type PitPart} from './pitParts.ts'
import {growthRules,turbo,parts,resolveCar,type CarConfig} from './vehicles.ts'
import {RaceEvents} from './events.ts'
import {checkChaos,teamOf} from './chaosSetup.ts'
import {fullTuning,type ChaosTuning} from './chaosTuning.ts'
import {dangerCost,hold,tempt,touchDisasters,type Fate} from './disasters.ts'
import {bumperRules,bumpRear,bumpSide,calm,coast,coasting} from './bumper.ts'
import {chargeDash} from './dash.ts'
import {padsOn,padCost,shove,strike,touchPads,type Pad} from './pads.ts'
import {wear,tireFactors,freshTires,heatRate} from './tires.ts'
export {parts}
import {radius,half,length,forest,lanes,gap,runway,isBend} from './track.ts'
export {straight,radius,half,length} from './track.ts'
export const hz = 120, laps = forest.defaultLaps, maxLaps = 30
const wake={range:32, width:2.8, speed:.10, acceleration:.20, hold:1.4, fade:1}
export const ruleset=26
// mode is left out for racing, so records from before chaos mode need no change.
export type RaceConfig = {mode?:'chaos',chaos?:Partial<ChaosTuning>,track?:TrackId,version:13|14|15|16|17|18|19|20|21|22|23|24|25|typeof ruleset, grid?:number[], laps:number, seed:number, cars:CarConfig[]}
export function random(seed:number){
  return () => ((seed = (Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
}
export function draw(seed:number){
  const rng=random(seed), pool=parts.map((_,i)=>i)
  return Array.from({length:3},()=>pool.splice(Math.floor(rng()*pool.length),1)[0])
}
export const maxCars=4
function checkCount(count:number){
  if(!Number.isInteger(count)||count<1||count>maxCars)throw new RangeError('Invalid car count')
}
export function equipmentSeed(seed:number,id:number){return (seed^Math.imul(id+1,0x45d9f3b))>>>0}
export function solo(seed:number, choice:number,count=maxCars,lapCount=laps):RaceConfig {
  checkCount(count)
  const rng=random(seed)
  return {version:ruleset,grid:Array.from({length:count},(_,id)=>id),laps:lapCount,seed,cars:Array.from({length:count},(_,i)=>({model:'standard',tuning:{},partSeed:equipmentSeed(seed,i),part:i?Math.floor(rng()*parts.length):choice}))}
}
const standardBox=Object.freeze({width:2.55,length:4.1})
const jeepBox=Object.freeze({width:3.10,length:4.1})
const agileBox=Object.freeze({width:2.30,length:4})
const duckSizes=[1,.85,.70,.55,.40]
const duckBoxes=new Map(duckSizes.map(size=>{
  // Only half the visual shrinkage affects contact. Dodge rolls still apply.
  const scale=1-(1-size)/2
  return [size,Object.freeze({width:2.55*scale,length:3.8*scale})]
}))
function longitudinalGap(a:Car,b:Car){return (a.box.length+b.box.length)/2}
function separation(a:Car,b:Car){return (a.box.width+b.box.width)/2}
export const chargeTicks=2*hz, warpHitLimit=2
// From ruleset 17, opening a portal drains speed: the target drops by this share while charging.
export const warpRules={slow:.15}
// Portals charge by distance, counted in laps of the forest oval on every circuit: ready after one,
// then every third. nextWarpLap is the count of the next one, starting from 1 at the line.
export const warpInterval=3
const warpLap=length
export function warpLimit(laps:number){return Math.max(0,Math.ceil((laps-1)/warpInterval-1e-6))}
// Inner lanes cover less ground in the bends, so each lane inward waits a little longer.
const startTicks=[0,14,29,39] as const
export const dashRules={cap:100,regen:6,light:10,heavy:20,cooldown:hz,duration:2.5*hz,
  runway:80,speed:2,accel:5,loss:.2,interruptPower:2}
export const duckDashRegen=9
const boxes:Record<CarConfig['model'],Readonly<{width:number,length:number}>>={
  standard:standardBox,duck:standardBox,agile:agileBox,jeep:jeepBox,growth:growthRules.box,motorcycle:Object.freeze({width:1.2,length:3.1})
}
// Chaos races line up in two rows: the back one starts further behind and later.
const rows={metres:12,ticks:hz}
function vehicle(config:CarConfig,id:number,slot:number,distance:number,chaos:boolean){
  const stock=resolveCar(config),base=chaos?stock:plainSpec(stock,config,distance)
  const column=slot%lanes.length,back=slot>=lanes.length
  const stages=config.model==='growth'?Array.from({length:101},(_,percent)=>{
    const growth=percent/100
    const loss=1-growthRules.lossReduction*growth
    const spec=Object.freeze({...base,top:base.top*(1+growthRules.topGain*growth),power:base.power*(1+growthRules.powerGain*growth),
      rearLoss:base.rearLoss*loss,sideLoss:base.sideLoss*loss})
    return {growth,spec}
  }):undefined
  const x=lanes[3-column]
  const duckDash=config.model==='duck' && config.skill==='dash'
  const box=boxes[config.model]
  const shrinking=config.model==='duck'
  return {
    get box():typeof box{return shrinking?duckBoxes.get(this.size)!:box},
    get edge():number{return forest.edge-(this.box.width-standardBox.width)/2},
    growth:stages?.[0].growth??0,spec:stages?.[0].spec??base,stages,
    model:config.model,part:config.part,id,style:styleOf(config.driving),d:chaos&&!back?rows.metres:0,v:0,time:Infinity,boost:false,boostLeft:0,target:0,acceleration:0,curve:false,drifting:false,drifts:0,slideStart:0,slideFrom:0,
    skidding:false,slip:0,sideSpeed:0,spin:0,recovery:0,wallTick:-hz,slips:0,slipTicks:0,spins:0,walls:0,emptyLap:0,
    demand:0,capacity:0,braking:false,earlyBrake:false,
    startTick:startTicks[column]+(back?rows.ticks:0),rearImpact:false,...freshTires(),
    size:1,misses:0,missTick:-hz,leakTick:-hz,kick:0,gust:0,
    dash:config.skill==='dash',duckDash,dashRegen:duckDash?duckDashRegen:dashRules.regen,energy:0,dashLeft:0,dashCount:0,dashTicks:0,hitCooldown:0,
    warp:config.skill==='warp',charge:0,warpHits:0,warpUses:0,warpBonus:0,jumpCount:0,nextWarpLap:2,jumpTick:-1,jumpSeconds:0,entryD:0,entryX:0,exitD:0,exitX:0,
    // pit: on the way in, stopped, on the way out. pitNext is the progress of the next entry.
    pit:'' as ''|'in'|'stop'|'out',pitting:false,pitDecided:false,pitNext:0,pitFrom:0,pitBox:0,pitLeft:0,pits:0,serviceD:0,airHits:0,
    gear:startGear(config,stock.equipment),pitParts:[] as PitPart[],
    // Chaos only: the speed change of the last hit in m/s, which side it throws the car to
    // (1 or -1), and for how many ticks.
    toss:0,tossSide:1,knockTicks:0,
    // Chaos only: the car that hit this one last, and ticks left of a rush from a pad.
    // padPass is where the last pad it used lies, in metres since the start. wild is a rush the driver did not choose,
    // lunge one from its own dash, at the car prey if there is one.
    hitBy:-1,rocket:0,wild:false,lunge:false,prey:-1,ready:0,padPass:-1,
    // Chaos only: bouncing between the walls after a crash of its own, or pushed aside by a teammate. Either way it stays on
    // its wheels.
    flat:'' as ''|'wall'|'mate',
    // Chaos only, in ticks: sliding out of control, safe from another spin, safe from another knock, airborne.
    knock:0,steady:0,spinNext:false,grace:0,air:0,
    airTicks:0,airFromD:0,airToD:0,airFromX:0,airToX:0,flights:0,chain:0,retired:false,
    // Chaos only: picked to be sent back, standing still in protest, and how often it protested. Tire lost to spikes
    // since the last stop, whether it still leaks, and the last roll whose spikes it hit. The next stop is free.
    // The tick a storm last threw it.
    accused:false,held:false,protests:0,torn:0,leaking:false,spiked:-1,freeStop:false,springTick:-1e6,
    branch:0,climb:1,x,aim:x,vx:0,hits:0,impact:0,oldD:0,oldV:0,draft:0,hold:0,inWake:false}
}
type Car=ReturnType<typeof vehicle>
export function duckPowerPct(c:Car,race:Race){
  if(c.model!=='duck')return 0
  return c.size===1?3:c.size===.85?2:c.size===.70?1:0
}
export function skillLocked(c:Car,race:Race){
  return c.spin>0 || (c.model==='duck' && c.size<=.55)
}
function updateDash(c:Car,duration:number,race:Race,approach:number){
  if(c.hitCooldown)c.hitCooldown--
  if(c.dashLeft && (c.curve || c.v>=approach || c.skidding)){
    c.dashLeft=0
    race.events.emit('OnSkillEnd',race.tick,{carId:c.id,skill:'dash',reason:c.skidding?'interrupted':'curve'})
  }
  if(!c.dashLeft && !skillLocked(c,race)){
    if(!c.energy)race.events.emit('OnSkillCharge',race.tick,{carId:c.id,skill:'dash'})
    c.energy=Math.min(dashRules.cap,c.energy+c.dashRegen/hz)
    if(c.energy>=dashRules.cap-1e-8 && race.runway(c)>=dashRules.runway && !c.skidding && !c.recovery &&
      c.v+c.spec.power/mass(c,race)*dashRules.accel*tireFactors(c.tire,c.temperature).grip*.28<approach){
      c.energy=0
      c.dashLeft=duration
      c.dashCount++
      race.events.emit('OnSkillActivate',race.tick,{carId:c.id,skill:'dash'})
    }
  }
  if(c.dashLeft)c.dashTicks++
}
function absorb(c:Car,heavy:boolean){
  if(!c.dash || c.dashLeft || c.hitCooldown)return
  c.energy=Math.min(dashRules.cap,c.energy+(heavy?dashRules.heavy:dashRules.light))
  c.hitCooldown=dashRules.cooldown
}
// Separate each skill roll from the opponent equipment stream.
export function warpSeconds(seed:number,id:number,cast=0){
  const key=seed ^ Math.imul(cast,0x85ebca6b) ^ 0x57415250 ^ Math.imul(id+1,0x9e3779b9)
  const roll=random(Math.imul(key^(key>>>16),0x85ebca6b))()
  return roll<.5 ? 3 : roll<.85 ? 4 : 5
}
// Sweep a shallow arc across the track, nearest to the requested exit first.
function jump(c:Car,race:Race,tick:number){
  const {seed,laps,trackLength:length,cars:field}=race
  const seconds=warpSeconds(seed,c.id,c.jumpCount)
  const target=Math.min(length*laps,c.d+c.v*seconds)
  for(let back=0;back<=18;back+=.5){
    for(let i=0;i<=46;i++){
      const dx=Math.ceil(i/2)*.5*(i%2?1:-1)
      const x=c.x+dx
      if(Math.abs(x)>c.edge)continue
      const d=target-back-(12-Math.sqrt(144-dx*dx))
      if(d<=c.d)continue
      const branch=race.course.split(d)?Math.sign(x):0
      if(race.course.split(d)&&Math.abs(x)<c.box.width/2)continue
      if(field.some(o=>o!==c && !o.pit && Math.abs(race.gap(o.d-d))<6 && Math.abs(o.x-x)<Math.max(3,separation(c,o))))continue
      c.entryD=c.d
      c.entryX=c.x
      // One ready charge at a time. A jump crossing a refill point cannot chain.
      c.jumpCount++
      while((c.nextWarpLap-1)*warpLap<=d)c.nextWarpLap+=warpInterval
      resetSlide(c)
      c.jumpTick=tick
      c.jumpSeconds=seconds
      c.exitD=c.d=d
      c.exitX=c.x=c.aim=x
      c.vx=c.draft=c.hold=0
      c.branch=branch
      c.curve=race.runway(c)<=0
      return
    }
  }
}
// Sample the same pre-movement positions for every driver. Wakes don't stack.
function updateDraft(c:Car,field:Car[],race:Race){
  let strength=0
  for(const front of field){
    if(race.separated(front,c))continue
    const ahead=race.gap(front.d-c.d)
    if(ahead<longitudinalGap(c,front) || ahead>=wake.range || front.v<15)continue
    const alignment=Math.max(0,1-Math.abs(c.x-front.x)/wake.width)
    strength=Math.max(strength,alignment*Math.min(1,(wake.range-ahead)/20))
  }
  if(strength>0 && !c.inWake)race.events.emit('OnEnterSlipstream',race.tick,{carId:c.id})
  c.inWake=strength>0
  if(strength>0 && strength>=c.draft){
    c.draft=Math.min(strength,c.draft+2/hz)
    c.hold=wake.hold*hz
  }else if(c.hold>0)c.hold--
  else c.draft=Math.max(strength,c.draft-1/(wake.fade*hz))
}
const slide=lanes[1]-lanes[0]
function slideSpeed(c:Car){return Math.min(25.3,c.spec.turn*1.15)}
export function isFinalBend(d:number,lapCount:number){
  const finish=length*lapCount
  return d>=finish-half && d<finish && isBend(d)
}
// Peak lateral acceleration in m/s². Allow short transients above steady corner speed.
function gripCapacity(c:Car,grip:number){
  return (47**2/radius)*grip**3*(c.spec.turn/22)**.65*(c.spec.lateralSpeed/5.6)
}
function risk(c:Car,race:Race){
  if(c.d<race.trackLength*race.laps-half)return .35
  const order=race.order, rank=order.indexOf(c)
  if(!rank)return order.length===1 || c.d-order[1].d>12 ? 0 : .45
  if(rank===order.length-1)return 1
  return order[rank-1].d-c.d<16 ? .85 : .55
}
function resetSlide(c:Car){
  c.skidding=false
  c.slip=c.sideSpeed=c.spin=c.recovery=0
  c.drifting=false
}
function updateGrip(c:Car,race:Race,grip:number,braking:boolean,lateral:number){
  c.capacity=gripCapacity(c,grip)
  const turnRadius=race.course.turnRadius(c.d,c.x),outward=race.course.outward(c.d,c.x)
  const corner=c.curve?c.v**2/turnRadius:0
  const steering=Math.abs(c.vx)/lateral
  c.demand=corner*(c.drifting?1.12:1)+(braking?4:0)+steering*Math.min(6,c.v*.16)
  const overload=c.demand/c.capacity-1
  if(c.recovery)c.recovery--
  // Integrate sustained overload. Recovery prevents immediate repeated spins.
  if(c.spin){
    c.spin--
    if(!c.spin){c.recovery=hz/2;c.slip=0;c.skidding=false;c.aim=c.x}
  }else if(!c.recovery){
    const build=overload*2*(c.spec.awd ? .3 : 1)
    const decay=.85*(c.spec.awd?1.5:1)
    c.slip=Math.max(0,Math.min(1,c.slip+(overload>0?build:-decay)/hz))
    if(c.skidding && c.slip<.04){
      c.skidding=false
      c.recovery=hz/3
    }
    if(!c.skidding && c.slip>=.15){
      c.skidding=true
      c.slips++
      c.drifting=false
      c.aim=c.x
    }
    if(c.slip===1){
      c.spin=hz
      c.spins++
      // Scrub speed at breakaway, then coast on the remaining momentum.
      c.v*=.3
      c.sideSpeed+=c.vx
      c.vx=0
    }
  }
  if(c.skidding){
    c.slipTicks++
    c.target=c.spin?0:Math.min(c.target,Math.sqrt(c.capacity*turnRadius)*.6)
    const direction=c.curve?outward:Math.sign(c.sideSpeed || c.vx || 1)
    if(!c.spin)c.sideSpeed+=direction*22*c.slip/hz
  }
  if(c.spin){
    // In track coordinates an unsteered car slides outward as the road curves.
    if(c.curve){
      const angle=c.v/turnRadius/hz*outward
      const v=c.v*Math.cos(angle)-c.sideSpeed*Math.sin(angle)
      c.sideSpeed=c.v*Math.sin(angle)+c.sideSpeed*Math.cos(angle)
      c.v=Math.max(0,v)
    }
    const speed=Math.hypot(c.v,c.sideSpeed)
    const drag=speed?Math.max(0,1-7*grip/(speed*hz)):0
    c.v*=drag
    c.sideSpeed*=drag
  }else c.sideSpeed*=1-(c.skidding?1.6:6)/hz
  c.x+=c.sideSpeed/hz
  if(Math.abs(c.x)>c.edge){
    const side=Math.sign(c.x)
    c.x=side*c.edge
    if(c.sideSpeed*side>0 && race.tick-c.wallTick>hz/2){
      const impact=Math.abs(c.sideSpeed)
      c.walls++
      c.wallTick=race.tick
      c.v*=1-Math.min(.38,.04+.045*impact)
      c.tire=Math.max(0,c.tire-impact*.35)
      c.sideSpeed*=-.55
      c.aim=side*lanes[3]
      c.drifting=false
      if(!c.spin){c.slip=0;c.skidding=false;c.recovery=hz/2}
    }
  }
}
function chooseDrift(c:Car,field:Car[],race:Race){
  if(c.spec.awd)return false
  const bend=race.course.bend(c.d,c.x),lastLap=c.d>=race.trackLength*(race.laps-1)
  if(bend.split)return false
  const finalBend=lastLap && bend.last,out=bend.outward*c.x
  // Nearly bare tires only slide for the finish.
  if(c.impact || (!finalBend && c.tire<10) || out+slide>c.edge || Math.abs(c.aim-c.x)>.35)return false
  if(c.skidding || c.recovery)return false
  const load=c.v**2/race.course.entryRadius(c.d,c.x)/gripCapacity(c,tireFactors(c.tire,c.temperature).grip)
  if(load>1.6+risk(c,race)*.55+styleRules.load*c.style.drift)return false
  const turn=finalBend?tireFactors(c.tire,c.temperature).turn:1
  const grip=c.spec.turn*turn, speed=Math.min(c.v,slideSpeed(c)*turn)
  if(speed<=grip)return false
  const saved=bend.angle*((bend.radius+out)/grip-(bend.radius+out+slide/2)/speed)
  const chasing=lastLap && field.some(o=>o.d>c.d)
  const reserve=finalBend ? 0 : chasing?.04:.1
  if(saved<=reserve*(1-styleRules.saving*c.style.drift))return false
  return !field.some(o=>o!==c && !o.pit && bend.outward*o.x>out-separation(c,o) && bend.outward*o.x<out+slide+separation(c,o) &&
    Math.abs(race.gap(o.d-c.d))<9+Math.abs(o.v-c.v)*.6)
}
function steer(c:Car,field:Car[],race:Race){
  if(c.drifting || c.skidding)return
  if(c.impact>0 || Math.abs(c.x-c.aim)>.35)return
  let best=Infinity
  const {pass}=c.style,caution=1-styleRules.traffic*pass,keen=1+styleRules.keen*pass
  const inside=race.runway(c)<58
  // Pull towards the inside of the bend, in proportion to how far it turns.
  const bend=race.course.bend(c.d,c.x),pull=bend.outward*Math.min(1,bend.angle/Math.PI)
  for(const lane of lanes){
    if(race.course.split(c.d)&&lane*c.x<0)continue
    const move=Math.abs(lane-c.x)
    if(move>3.6)continue
    let cost=move*.32+(inside?lane*pull:Math.abs(lane)*.45)
    if(race.chaos)cost+=padCost(c,lane,race)+dangerCost(c,lane,race)
    if(c.pitting)cost+=6*Math.abs(lane-race.course.pit!.lane)
    for(const other of field){
      if(other===c || Math.abs(other.x-lane)>=Math.min(slide-1e-7,separation(c,other)+.35))continue
      if(race.separated(c,other))continue
      const ahead=race.gap(other.d-c.d)
      const clearance=longitudinalGap(c,other)
      if(race.chaos && !calm(race) && teamOf(c.id)!==teamOf(other.id) && ahead>0 && ahead<bumperRules.reach){cost-=bumperRules.hunt*race.tuning.hunt*keen;continue}
      // Ram a rival charging a portal while it can still be reached before the jump.
      // Hitting a charging car costs the rammer nothing.
      if(other.charge && !c.charge && ahead>-clearance &&
        ahead<clearance+Math.max(0,c.v-other.v)*other.charge/hz){cost-=25;continue}
      if(Math.abs(ahead)<clearance+1.4 && move>1)cost+=100
      // Heavier cars are less put off by lighter traffic ahead.
      else if(ahead>0 && ahead<10+Math.max(0,c.v-other.v)*.75)cost+=15*mass(other,race)/mass(c,race)*caution
      else if(!inside && ahead>=12 && ahead<wake.range && other.v>=15 && Math.abs(other.x-lane)<1.5)cost-=3
      else if(ahead<0 && ahead>-10 && other.v>c.v && move>1)cost+=8*caution
    }
    if(cost<best){best=cost;c.aim=lane}
  }
}
export const defaultLeakStep=3
export function controlFactor(size:number,step=defaultLeakStep){return 1-(step/15)*(1-size)}
// Indexed by the starting field size, including AI and finished cars.
const leakThresholds=[[],[],[3,5,7,9],[4,6,9,11],[5,8,11,14],[],[],[],[12,20,28,36]]
export function nextLeak(hits:number,count:number){
  return leakThresholds[count].find(limit=>limit>hits)
}
export function duckSize(hits:number,count:number){
  const stage=leakThresholds[count].filter(limit=>hits>=limit).length
  return duckSizes[stage]
}
export function mass(c:Car,race:Race){
  return c.spec.mass*duckMass(c.model==='duck'?c.size:1)
}
function duckMass(size:number){return .5+.5*size}
export const gustTicks=hz/2
// Unsteady airflow on a deflated duck. Each window draws its own share of the
// acceleration to lose, averaging out the gain from the lighter body.
export function gust(seed:number,id:number,tick:number,size:number){
  if(size>=1)return 0
  const key=seed^Math.imul(id+1,0x2c1b3c6d)^Math.imul(Math.floor(tick/gustTicks)+1,0x297a2d39)
  return 2*(1-duckMass(size))*random(Math.imul(key^(key>>>16),0x27d4eb2d))()
}
function bounce(c:Car,other:Car,race:Race){
  if(c.model!=='duck')return
  const size=duckSize(c.hits-c.airHits,race.cars.length)
  if(size<c.size)c.leakTick=race.tick
  c.size=size
  const side=Math.sign(c.x-other.x)|| (c.id<other.id?1:-1)
  // A heavier hit flings the duck further, a lighter one barely moves it.
  const force=Math.min(2,mass(other,race)/mass(c,race))
  c.kick=(Math.abs(c.x+side)>c.edge ? -side : side)*force
}
// A glancing rub has no extra impulse. Hard lateral closing speed transfers
// momentum across the pair and consumes grip, even on a four-wheel drive car.
function sideImpulse(c:Car,delta:number){
  c.sideSpeed+=delta
  if(c.spin || c.recovery)return
  c.slip=Math.min(1,c.slip+Math.abs(delta)*.085*(c.spec.awd ? .6 : 1))
}
// A dashing car knocks the one ahead aside and squeezes past. Shares scale each car's own rearLoss.
const ramRules={rearLoss:.5,frontLoss:.75,push:4,recoil:.3}
function ram(rear:Car,front:Car,severity:number,race:Race){
  const mr=mass(rear,race),mf=mass(front,race)
  const shareR=2*mf/(mr+mf),shareF=2*mr/(mr+mf)
  rear.v*=1-(1+severity)*rear.spec.rearLoss*shareR*ramRules.rearLoss
  front.v*=1-(1+severity)*front.spec.rearLoss*shareF*ramRules.frontLoss
  let side=Math.sign(front.x-rear.x)||(front.x>0?-1:1)
  // Too close to the edge to give way: throw it across the other side.
  if(front.x*side>front.edge-1.5)side=-side
  sideImpulse(front,side*ramRules.push*shareF)
  sideImpulse(rear,-side*ramRules.push*ramRules.recoil*shareR)
  front.drifting=false
  const free=lanes.filter(x=>side*(x-front.x)>1)
  if(free.length)front.aim=side>0?free[0]:free[free.length-1]
}
function contact(a:Car,b:Car,race:Race){
  if(race.separated(a,b))return false
  const distance=race.gap(b.d-a.d)
  const width=separation(a,b),clearance=longitudinalGap(a,b)
  const lateral=Math.abs(a.x-b.x)
  const duck=a.model==='duck'||b.model==='duck'
  const pair=a.id*race.stride+b.id
  if(Math.abs(distance)>=clearance-1e-7 || lateral>=width-1e-7){
    // A small separation margin prevents the solver rerolling on near-touching frames.
    if(race.contacts[pair] && (Math.abs(distance)>clearance+.2 || lateral>width+.2))race.contacts[pair]=0
    return false
  }
  if(race.contacts[pair]===2)return false
  // Chaos counts one hit per contact until the cars part, so a thrown car can hit the next one at once.
  // Cars touching when the calm start ends have to part before they can hit each other.
  // Teammates only block each other, or push one another aside in a rush. A rush hits even a rival already touching.
  const rushing=a.rocket>0||b.rocket>0
  const friends=race.chaos && teamOf(a.id)===teamOf(b.id) && !(rushing && race.tuning.blastMates)
  if(friends && a.rocket>0!==b.rocket>0){
    shove(a.rocket?a:b,a.rocket?b:a)
    // Squeeze past, as after a ram, instead of losing the rush behind it.
    race.contacts[pair]=2
    return false
  }
  const fresh=(!race.contacts[pair]||rushing) && !calm(race) && !friends && (race.chaos || (!a.impact && !b.impact) || !!a.charge || !!b.charge)
  const rearImpact=Math.abs(race.gap(b.oldD-a.oldD))>=clearance-1e-6
  if(race.chaos && !friends)race.contacts[pair]=1
  const passThrough=rearImpact && (distance>0?b:a).charge>0
  if(duck && fresh){
    const sequence=++race.encounters[pair]
    const key=race.seed^Math.imul(pair+1,0x9e3779b9)^Math.imul(sequence,0x85ebca6b)
    const rng=random(Math.imul(key^(key>>>16),0x27d4eb2d))
    race.contacts[pair]=1
    for(const c of [a,b]){
      if(c.size<1 && rng()<1-c.size){
        race.contacts[pair]=2
        c.misses++
        c.missTick=race.tick
        race.events.emit('OnMiss',race.tick,{carId:c.id,otherId:c===a?b.id:a.id})
        return false
      }
    }
  }
  if(fresh && (a.charge || b.charge)){
    race.contacts[pair]=1
    if(a.charge)a.warpHits+=b.dashLeft?dashRules.interruptPower:1
    if(b.charge)b.warpHits+=a.dashLeft?dashRules.interruptPower:1
  }
  // Only closing speed above 5 m/s adds damage, capped at twice the base loss.
  const closing=Math.max(0,Math.sign(distance)*(a.v-b.v))
  const severity=Math.min(1,Math.max(0,closing-5)/20)
  const ramming=rearImpact && !passThrough && (distance>0?a:b).dashLeft>0
  // A ram is one contact until the cars separate, even if the windup or dash ends mid-pass.
  if(passThrough){
    race.contacts[pair]=2
  }else if(ramming){
    if(distance>0)ram(a,b,severity,race)
    else ram(b,a,severity,race)
    race.contacts[pair]=2
  }else if(rearImpact){
    const [rear,front]=distance>0?[a,b]:[b,a]
    rear.d-=clearance-Math.abs(distance)
    if(race.chaos){
      if(fresh && rushing)strike(rear.rocket?rear:front,rear.rocket?front:rear,race)
      else if(fresh)bumpRear(rear,front,race)
      else rear.v=Math.min(rear.v,front.v)
    }else{
      // A heavier car keeps part of its closing speed and shoves the lighter one ahead.
      const mr=mass(rear,race), mf=mass(front,race)
      const shove=Math.max(0,rear.v-front.v)*Math.max(0,(mr-mf)/(mr+mf))
      if(rear.model!=='duck')rear.v=Math.min(rear.v,front.v+shove)*(fresh ? 1-(1+severity)*rear.spec.rearLoss*(2*mf/(mr+mf))*(rear.dashLeft?dashRules.loss:1) : 1)
      front.v+=shove
    }
  }else{
    const [inner,outer]=a.x<b.x?[a,b]:[b,a]
    // The lighter car gives up more of the overlap, and the heavier one bleeds less speed.
    const mi=mass(inner,race), mo=mass(outer,race)
    const sideI=2*mo/(mi+mo), sideO=2*mi/(mi+mo)
    // Equal masses reduce exactly to the midpoint used before ruleset 17.
    inner.x=Math.max(-inner.edge,Math.min(outer.edge-width,(mi*inner.x+mo*outer.x-mo*width)/(mi+mo)))
    outer.x=inner.x+width
    const lateralClosing=inner.vx+inner.sideSpeed-outer.vx-outer.sideSpeed
    if(fresh && rushing)strike(inner.rocket?inner:outer,inner.rocket?outer:inner,race)
    else if(fresh && race.chaos)bumpSide(inner,outer,lateralClosing,race)
    else if(fresh && !race.chaos && lateralClosing>4){
      const impulse=Math.min(8,(lateralClosing-4)*.5)
      if(!outer.charge)sideImpulse(inner,-impulse*sideI)
      if(!inner.charge)sideImpulse(outer,impulse*sideO)
    }
    inner.vx=outer.vx=0
    if(fresh && !race.chaos){
      if(!outer.charge)inner.v*=1-inner.spec.sideLoss*sideI*(inner.dashLeft?dashRules.loss:1)
      if(!inner.charge)outer.v*=1-outer.spec.sideLoss*sideO*(outer.dashLeft?dashRules.loss:1)
      inner.aim=[...lanes].reverse().find(x=>x<=inner.x+.1)??lanes[0]
      outer.aim=lanes.find(x=>x>=outer.x-.1)??lanes[3]
    }
  }
  if(fresh || ramming){
    if(rearImpact){
      a.tire=Math.max(0,a.tire-wear.impact*(1+severity))
      b.tire=Math.max(0,b.tire-wear.impact*(1+severity))
    }
    absorb(a,rearImpact)
    absorb(b,rearImpact)
    a.hits++; b.hits++
    bounce(a,b,race)
    bounce(b,a,race)
    a.rearImpact=b.rearImpact=rearImpact
    a.impact=b.impact=hz/2
    race.events.emit('OnCollision',race.tick,{carId:a.id,otherId:b.id,kind:rearImpact?'rear':'side'})
  }
  return race.contacts[pair]!==2
}
// Plan the next stop shortly before the lane, once enough road has shown how fast the tires wear.
function planPit(c:Car,race:Race){
  const {pit}=race.course
  if(c.accused)c.pitting=c.pitDecided=false
  if(!pit || c.pit || c.accused || c.pitNext-c.d>(pit.decide??pitRules.decide))return
  // Spikes send a car straight in, also if a knock made it forget. On the last lap new tires no longer pay.
  if(c.leaking && !c.knock && !c.air && !c.rocket){
    c.pitDecided=true
    c.pitting=race.trackLength*race.laps-c.pitNext>=race.trackLength
    return
  }
  if(c.pitDecided)return
  c.pitDecided=true
  const driven=c.d-c.serviceD
  if(driven<200)return
  c.pitting=shouldPit(c.tire,Math.max(0,100-c.tire-c.torn)/driven,race.trackLength*race.laps-c.pitNext,race.course,c.freeStop?0:stopSeconds(c.model),
    c.model==='duck'?controlFactor(c.size,race.leakStep):1,c.style.pit)
}
// Called once a car has passed the entry. A spinning, sliding or charging car misses it.
function passPit(c:Car,race:Race){
  const {pit}=race.course
  if(!pit || c.pit || c.d<c.pitNext)return
  // First in takes the furthest box, so nobody has to squeeze past a stopped car.
  const taken=race.cars.filter(o=>o.pit==='in'||o.pit==='stop').map(o=>o.pitBox)
  const full=race.chaos && taken.includes(0)
  if(c.pitting && !full && c.d-c.pitNext<2 && !c.spin && !c.skidding && !c.charge){
    if(c.dashLeft)race.events.emit('OnSkillEnd',race.tick,{carId:c.id,skill:'dash',reason:'cancelled'})
    c.dashLeft=0
    resetSlide(c)
    c.pitBox=Math.max(0,Math.min(pit.boxes.length,...taken)-1)
    c.pit='in'
    c.pitFrom=c.x=c.x-pit.join
    c.kick=c.impact=c.draft=c.hold=c.boostLeft=0
    c.inWake=c.boost=c.curve=c.braking=c.earlyBrake=false
    race.events.emit('OnPitEnter',race.tick,{carId:c.id})
  }
  c.pitting=c.pitDecided=false
  while(c.pitNext<=c.d)c.pitNext+=race.trackLength
}
// Speed that keeps a queueing car behind another, given the metres between them.
function queueSpeed(o:Car,ahead:number){
  return ahead>0 && ahead<12?Math.max(0,o.v+(ahead-7)*2):Infinity
}
function drivePit(c:Car,race:Race){
  const pit=race.course.pit!,scale=(pit.exit-pit.entry)/pit.metres
  const start=c.pitNext-race.trackLength,box=pit.boxes[c.pitBox]
  const s=(c.d-start)/scale
  const others=race.cars.filter(o=>o!==c && o.pit && o.pit!=='stop')
  c.demand=0
  if(c.pit==='stop'){
    c.v=c.vx=c.target=0
    if(c.pitLeft>0){
      c.pitLeft--
      // Pump a leaking duck back up in steps.
      if(c.model==='duck')c.size=Math.max(c.size,duckSizes[Math.ceil(4*c.pitLeft/(stopSeconds(c.model)*hz))])
      if(c.pitLeft)return
      Object.assign(c,freshTires())
      c.torn=0
      c.leaking=false
      c.airHits=c.hits
      c.serviceD=c.d
      const {index,part}=drawPart(race.seed,c.id,c.pits,c.model)
      fitPart(c,index,part)
      race.events.emit('OnPitPart',race.tick,{carId:c.id,part:part.name})
      c.pits++
      // The stop also refills the skill: a full dash, or one jump on top of the regular ones.
      if(c.dash || race.chaos && race.tuning.charge)c.energy=dashRules.cap
      if(c.warp)c.warpBonus=1
    }
    c.pit='out'
  }
  const base=c.spec,tire=tireFactors(c.tire,c.temperature),brake=base.brake*tire.brake*.5
  let target=c.pit==='out' && pit.metres-s<pitRules.release?base.turn:pitRules.limit
  if(c.pit==='in')target=Math.min(target,Math.max(1,Math.sqrt(2*brake*Math.max(0,box-s))))
  for(const o of others)target=Math.min(target,queueSpeed(o,race.gap(o.d-c.d)/scale))
  c.target=target
  c.braking=c.v-target>=brake/hz
  c.v+=Math.max(-brake*2/hz,Math.min(target-c.v,base.power/mass(c,race)*tire.grip/hz))
  let next=s+c.v/hz
  if(c.pit==='in' && next>=box-.02){
    next=box
    c.v=0
    c.pit='stop'
    c.pitLeft=c.freeStop?1:Math.round(stopSeconds(c.model)*hz)
    c.freeStop=false
  }
  const x=pitLine(Math.min(next,pit.metres),box,c.pitFrom,pit)
  c.vx=(x-c.x)*hz
  c.x=x
  c.d=start+next*scale
  c.temperature+=heatRate(c.v,c.temperature,false,false,c.braking,false)/hz
  c.tire=Math.max(0,c.tire-wear.straight*base.equipment.wearRate/hz)
  if(next<pit.metres)return
  c.pit=''
  c.x=c.aim=pit.lane
  c.vx=0
  c.curve=race.runway(c)<=0
  // Merge through a car already alongside instead of shoving it.
  for(const o of race.cars)if(o!==c && !o.pit && Math.abs(race.gap(o.d-c.d))<longitudinalGap(c,o)+.2)
    race.contacts[Math.min(o.id,c.id)*race.stride+Math.max(o.id,c.id)]=2
  race.events.emit('OnPitExit',race.tick,{carId:c.id})
}
export class Race {
  // Per pair: 0 separated, 1 solid contact, 2 passing through.
  readonly contacts:Uint8Array
  readonly encounters:Uint32Array
  readonly chaos:boolean
  // Cars per row of the pair tables. Racing keeps 4: pair numbers also seed the duck's dodges.
  readonly stride:4|8
  readonly pads:readonly Pad[]
  readonly tuning:ChaosTuning
  // What the die brought last, until it is over, and whether the last roll of the race is done.
  fate:Fate|undefined
  diceOver=false
  readonly events=new RaceEvents()
  private leads=new Map<number,number>()
  private overtakes(field:Car[]){
    // Retain the previous leader through exact ties. A tied grid start is not a pass.
    for(let i=0;i<field.length;i++)for(let j=i+1;j<field.length;j++){
      const a=field[i], b=field[j], key=a.id*this.stride+b.id
      const before=Math.sign(a.oldD-b.oldD)||this.leads.get(key)
      const after=Math.sign(a.d-b.d)||Math.sign(b.time-a.time)
      if(after)this.leads.set(key,after)
      else if(before)this.leads.set(key,before)
      if(before && after && before!==after){
        this.events.emit('OnOvertake',this.tick,{carId:after>0?a.id:b.id,otherId:after>0?b.id:a.id})
      }
    }
  }
  leakStep=defaultLeakStep
  dashSpeed=dashRules.speed
  dashDuration=dashRules.duration
  readonly seed:number
  tick=0
  cars: Car[]
  readonly laps:number
  readonly version:RaceConfig["version"]
  readonly course:Course
  readonly trackLength:number
  gap(d:number){return this.course.gap(d)}
  runway(c:Car){return this.course.runway(c.d,c.x)}
  separated(a:Car,b:Car){
    if(a.pit||b.pit||a.air||b.air)return true
    return a.x*b.x<0&&this.course.split(a.d)&&this.course.split(b.d)
  }
  constructor(config:RaceConfig){
    this.course=courseOf(config.track)
    this.trackLength=this.course.length
    this.version=config.version
    if(config.version!==ruleset)throw new RangeError('Incompatible race config')
    if(!Number.isInteger(config.laps)||config.laps<1||config.laps>maxLaps)throw new RangeError('Invalid lap count')
    this.laps=config.laps
    if(config.mode!==undefined && config.mode!=='chaos')throw new RangeError('Unknown race mode')
    this.chaos=config.mode==='chaos'
    this.stride=this.chaos?8:4
    if(this.chaos)checkChaos(config)
    else{
      checkCount(config.cars.length)
      if(config.chaos!==undefined)throw new RangeError('Only chaos races have chaos settings')
    }
    this.tuning=fullTuning(config.chaos)
    this.pads=this.chaos?padsOn(config.track??'forest',this.tuning.pads):[]
    this.contacts=new Uint8Array(this.stride**2)
    this.encounters=new Uint32Array(this.stride**2)
    this.seed=config.seed
    // Indexed by car ID. Slot zero is the outermost lane.
    const {grid}=config
    if(!Array.isArray(grid) || grid.length!==config.cars.length || new Set(grid).size!==grid.length ||
      [...grid].some(slot=>!Number.isInteger(slot) || slot<0 || slot>=grid.length))throw new RangeError('Invalid starting grid')
    this.cars=config.cars.map((car,id)=>vehicle(car,id,grid[id],this.trackLength*config.laps,this.chaos))
    for(const c of this.cars)c.pitNext=this.course.pit?.entry??Infinity
  }
  get order(){
    return [...this.cars].sort((a,b)=>a.time-b.time || b.d-a.d || a.startTick-b.startTick || a.id-b.id)
  }
  // Seconds the others still have to finish, once the first chaos car is home.
  get finishLeft():number|undefined{
    if(!this.chaos || this.done)return
    const first=Math.min(...this.cars.map(c=>c.time))
    if(isFinite(first))return Math.max(0,first+this.tuning.window-this.tick/hz)
  }
  // Time is up. Late cars keep their order behind the finishers, with a time past the limit:
  // it must stay finite, because records are saved as JSON.
  private closeRace(){
    const limit=Math.min(...this.cars.map(c=>c.time))+this.tuning.window
    if(!isFinite(limit) || this.tick<Math.ceil(limit*hz))return
    let place=0
    for(const c of this.order){
      if(c.time<=limit)continue
      Object.assign(c,{retired:true,time:limit+.001*++place,v:0,target:0,acceleration:0,boost:false,
        air:0,rocket:0,knock:0,spin:0,chain:0,spinNext:false,held:false,accused:false})
    }
  }
  get done(){return this.cars.every(c=>isFinite(c.time))}
  step(){
    const {laps,course,trackLength:length}=this
    if(!this.tick)this.events.emit('OnRaceStart',0,{seed:this.seed})
    if(this.chaos)tempt(this)
    const field=this.cars.filter(c=>!isFinite(c.time) && this.tick>=c.startTick)
    for(const c of field){
      if(!c.warp || (!c.charge && (c.pit||c.pitting)) || (!c.charge && !c.warpBonus && ((c.nextWarpLap-1)*warpLap>=length*laps || c.d<(c.nextWarpLap-1)*warpLap)))continue
      if(this.order[0]===c){
        if(c.charge)this.events.emit('OnSkillEnd',this.tick,{carId:c.id,skill:'warp',reason:'cancelled'})
        c.charge=0
      }else if(!c.charge && !skillLocked(c,this)){
        // Opening the portal spends the charge, regardless of how the windup ends.
        c.warpUses++
        // The regular charge goes first. One from the pits waits until it is needed.
        if((c.nextWarpLap-1)*warpLap<length*laps && c.d>=(c.nextWarpLap-1)*warpLap)while((c.nextWarpLap-1)*warpLap<=c.d)c.nextWarpLap+=warpInterval
        else c.warpBonus=0
        c.warpHits=0
        c.charge=chargeTicks
        this.events.emit('OnSkillCharge',this.tick,{carId:c.id,skill:'warp'})
      }
    }
    for(const c of field)updateDraft(c,field,this)
    for(const c of field){
      planPit(c,this)
      if(c.pit||c.held||coasting(c))continue
      const bend=this.runway(c)<=0
      if(!bend || c.impact)c.drifting=false
      else if(!c.curve && chooseDrift(c,field,this)){
        c.drifting=true
        c.drifts++
        c.slideStart=c.x
        c.slideFrom=c.d
      }
      if(c.drifting){
        const {outward,metres}=course.bend(c.d,c.x)
        c.aim=c.slideStart+outward*slide*Math.min(1,(c.d-c.slideFrom)/metres)
      }
    }
    if(this.tick%30===0){
      // Cars still waiting on the staggered grid occupy their lanes too.
      const traffic=this.cars.filter(c=>!isFinite(c.time))
      for(const c of field)if(!c.pit && !c.held && !coasting(c))steer(c,traffic,this)
    }
    for(const c of field){
      if(course.split(c.d)&&c.x*c.aim<=0)c.aim=Math.sign(c.x)*1.6
      c.oldD=c.d
      c.oldV=c.v
      if(c.pit){
        drivePit(c,this)
        continue
      }
      if(coasting(c)){
        coast(c,this)
        passPit(c,this)
        continue
      }
      if(c.held){
        hold(c,this)
        passPit(c,this)
        continue
      }
      if(c.grace)c.grace--
      if(c.steady)c.steady--
      if(c.impact)c.impact--
      const base=c.spec
      const tire=tireFactors(c.tire,c.temperature)
      const lateral=base.lateralSpeed*tire.grip*(c.spin ? .05 : c.skidding ? .35-.2*c.slip : c.drifting ? .4 : 1)
      c.vx=c.spin?0:Math.max(-lateral,Math.min(lateral,(c.aim-c.x)*7))
      if(!c.spin && c.kick && c.impact>hz/4){
        c.x=Math.max(-c.edge,Math.min(c.edge,c.x+c.kick*6/hz))
        c.vx=0
      }
      c.x+=c.vx/hz
      const wasCurve=c.curve
      c.curve=this.runway(c)<=0
      // Recompute stopping distance every tick, including during a dash.
      const brake=base.brake*tire.brake
      const weight=gravity.g*gravity.strength
      // Along the direction of travel: positive downhill, where it also works against the brakes.
      const pull=-weight*Math.sin(course.pitch(c.d,c.x)),stopping=brake-pull
      let approach=Infinity
      if(!c.curve){
        const limit=Math.sqrt(gripCapacity(c,tire.grip)*course.entryRadius(c.d,c.x))
        const entry=limit*(.88+.36*risk(c,this))*(1+styleRules.corner*c.style.corner)
        // The height lost on the way there turns into speed the brakes must also remove.
        approach=Math.sqrt(Math.max(0,entry**2+2*brake*Math.max(0,this.runway(c)-c.v/hz)-2*weight*course.drop(c.d,c.x)))
      }
      if(c.pitting){
        approach=Math.min(approach,Math.sqrt(pitRules.limit**2+brake*Math.max(0,c.pitNext-c.d)))
        // Line up behind others heading in, since the lane is one car wide.
        if(c.pitNext-c.d<40)for(const o of field)if(o!==c && (o.pitting||o.pit==='in'))approach=Math.min(approach,queueSpeed(o,this.gap(o.d-c.d)))
      }
      if(c.dash)updateDash(c,this.dashDuration,this,approach)
      if(base.boost>1){
        if(wasCurve && !c.curve)c.boostLeft=turbo.seconds*hz
        c.boost=c.boostLeft>0
        if(c.boost)c.boostLeft--
      }
      const turboTop=1+c.gear.turboTop/100
      const turboPower=c.boost?base.boost:1
      const drive=c.dashLeft?1:1-base.lanePenalty*Math.abs(c.vx)/lateral
      // Deflation limits sustainable speed independently of collision penalties.
      const control=controlFactor(c.size,this.leakStep)
      if(c.model==='duck')c.gust=gust(this.seed,c.id,this.tick,c.size)
      const acceleration=(base.power*(1+duckPowerPct(c,this)/100)/mass(c,this)*(1-c.gust))*turboPower*tire.grip*drive*(1+wake.acceleration*c.draft)*(c.dashLeft?dashRules.accel:1)
      // Drag grows with speed squared, so a slope moves the balance point by the square root of the
      // change in net push. Cars with little power for their weight feel it most. Bends are limited by grip instead.
      const climb=Math.sqrt(Math.max(.25,1+pull/acceleration)),step=gravity.settle/hz
      c.climb+=Math.max(-step,Math.min(step,climb-c.climb))
      c.target=(c.curve?(c.drifting?slideSpeed(c):base.turn)*tire.turn:base.top*c.climb)*control*(c.boost&&!c.curve?turboTop:1)*drive*(1+wake.speed*c.draft)*(c.dashLeft?this.dashSpeed:1)*(c.charge?1-warpRules.slow:1)
      c.earlyBrake=!c.dashLeft && c.v>approach
      if(!c.dashLeft)c.target=Math.min(c.target,approach)
      updateGrip(c,this,tire.grip,c.v-c.target>=stopping/hz,lateral)
      const hardBrake=!c.spin && c.v-c.target>=stopping/hz
      c.braking=hardBrake
      const traction=1-c.recovery/hz
      const change=c.spin?pull/hz:Math.max(-stopping/hz,Math.min(c.target-c.v,(acceleration*traction+pull)/hz))
      c.v=Math.max(0,c.v+change)
      // Charge only actual lateral travel, not the number of AI steering decisions.
      c.temperature+=heatRate(c.v,c.temperature,c.curve,!!c.dashLeft,hardBrake,c.skidding)/hz
      const rate=(c.curve?wear.curve*(c.drifting?2:1):wear.straight)+(hardBrake?wear.braking:0)
        +(c.dashLeft && !c.duckDash?wear.dash:0)+wear.lane*Math.abs(c.vx)/(lanes[1]-lanes[0])
      c.tire=Math.max(0,c.tire-rate*base.equipment.wearRate/hz)
      // Convert actual travel into centerline progress on concentric arcs.
      c.d+=c.v/hz*course.progress(c.d,c.x)
      passPit(c,this)
    }
    // Separating one pair may push a car against its other neighbour.
    for(let pass=0;pass<16;pass++){
      let adjusted=false
      for(let i=0;i<field.length;i++){
        for(let j=i+1;j<field.length;j++){
          if(contact(field[i],field[j],this))adjusted=true
        }
      }
      if(!adjusted)break
    }
    if(this.chaos)for(const c of field){
      touchPads(c,this)
      touchDisasters(c,this)
    }
    if(this.chaos)chargeDash(field.filter(c=>c.d<length*laps),this)
    for(const c of field){
      if(course.split(c.d)){
        const side=c.branch||Math.sign(c.x)||1
        c.branch=side
        c.x=side*Math.max(c.box.width/2,side*c.x)
      }else c.branch=0
      if(!c.tire && !c.emptyLap)c.emptyLap=Math.min(laps,1+Math.floor(c.oldD/length))
      c.acceleration=(c.v-c.oldV)*hz
      if(c.dashLeft && --c.dashLeft===0)
        this.events.emit('OnSkillEnd',this.tick,{carId:c.id,skill:'dash',reason:'completed'})
      if(c.charge){
        if(c.warpHits>=warpHitLimit){
          c.charge=0
          this.events.emit('OnSkillEnd',this.tick,{carId:c.id,skill:'warp',reason:'interrupted'})
        }else if(c.d>=length*laps || this.order[0]===c){
          c.charge=0
          this.events.emit('OnSkillEnd',this.tick,{carId:c.id,skill:'warp',reason:'cancelled'})
        }else if(--c.charge===0){
          jump(c,this,this.tick+1)
          const success=c.jumpTick===this.tick+1
          if(success)this.events.emit('OnSkillActivate',this.tick,{carId:c.id,skill:'warp'})
          this.events.emit('OnSkillEnd',this.tick,{carId:c.id,skill:'warp',reason:success?'completed':'cancelled'})
        }
      }
      // Use net progress after pushes and portal jumps. Never lose an earned stage.
      if(c.stages && c.growth<1){
        const progress=Math.min(1,Math.max(0,c.d/(length*laps)/growthRules.fullAt))
        const stage=c.stages[Math.floor(100*progress+1e-9)]
        if(stage.growth>c.growth){
          c.growth=stage.growth
          c.spec=stage.spec
        }
      }
      if(laps===1 ? this.tick===c.startTick : c.oldD<length*(laps-1) && c.d>=length*(laps-1))
        this.events.emit('OnFinalLap',this.tick,{carId:c.id})
      if(c.d>=length*laps){
        if(c.dashLeft)this.events.emit('OnSkillEnd',this.tick,{carId:c.id,skill:'dash',reason:'finish'})
        c.time=c.jumpTick===this.tick+1?(this.tick+1)/hz:(this.tick+(length*laps-c.oldD)/(c.d-c.oldD))/hz
        c.d=length*laps
        c.v=0
        resetSlide(c)
        c.impact=c.vx=0
        c.draft=c.hold=0
        c.target=c.acceleration=0
        c.boost=false
        c.air=c.rocket=c.knock=c.chain=0
        c.held=c.accused=false
        c.spinNext=false
      }
    }
    if(this.events.has('OnOvertake'))this.overtakes(field)
    this.tick++
    if(this.chaos)this.closeRace()
  }
}

