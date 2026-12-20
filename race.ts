import {parts,resolveCar,type CarConfig} from './vehicles.ts'
import {RaceEvents} from './events.ts'
import {wear,tireFactors} from './tires.ts'
export {parts}
import {length,forest,lanes,gap,runway,isBend,progressScale} from './track.ts'
export {straight,radius,half,length} from './track.ts'
export const hz = 120, laps = forest.defaultLaps, maxLaps = 30
const wake={range:32, width:2.8, speed:.10, acceleration:.20, hold:1.4, fade:1}
export const ruleset=13
export type RaceConfig = {version:typeof ruleset, laps:number, seed:number, cars:CarConfig[]}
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
  return {version:ruleset,laps:lapCount,seed,cars:Array.from({length:count},(_,i)=>({model:'standard',tuning:{},partSeed:equipmentSeed(seed,i),part:i?Math.floor(rng()*parts.length):choice}))}
}
const width=2.55, clearance=4.1, edge=forest.edge
export const chargeTicks=2*hz, warpHitLimit=2
export const warpInterval=3
export function warpLimit(laps:number){return Math.round(laps/warpInterval)}
// Inner lanes cover less ground in the bends, so each lane inward waits a little longer.
export const startDelay=.1
export const dashRules={cap:100,regen:6,light:10,heavy:20,cooldown:hz,duration:2.5*hz,
  runway:80,speed:2,accel:5,loss:.2}
function vehicle(config:CarConfig,id:number){
  const x=lanes[3-id]
  return {model:config.model,part:config.part,spec:resolveCar(config),id,d:0,v:0,time:Infinity,boost:false,target:0,acceleration:0,curve:false,
    startTick:Math.round(id*startDelay*hz),rearImpact:false,tire:100,
    size:1,misses:0,missTick:-hz,leakTick:-hz,kick:0,
    dash:config.skill==='dash',energy:0,dashLeft:0,dashCount:0,dashTicks:0,hitCooldown:0,
    warp:config.skill==='warp',charge:0,warpHits:0,warpUses:0,jumpCount:0,nextWarpLap:2,jumpTick:-1,jumpSeconds:0,entryD:0,entryX:0,exitD:0,exitX:0,
    x,aim:x,vx:0,hits:0,impact:0,oldD:0,oldV:0,draft:0,hold:0,inWake:false}
}
type Car=ReturnType<typeof vehicle>
function updateDash(c:Car,duration:number,race:Race){
  if(c.hitCooldown)c.hitCooldown--
  if(c.curve && c.dashLeft){
    c.dashLeft=0
    race.events.emit('OnSkillEnd',race.tick,{carId:c.id,skill:'dash',reason:'curve'})
  }
  if(!c.dashLeft){
    if(!c.energy)race.events.emit('OnSkillCharge',race.tick,{carId:c.id,skill:'dash'})
    c.energy=Math.min(dashRules.cap,c.energy+dashRules.regen/hz)
    if(c.energy>=dashRules.cap-1e-8 && runway(c.d)>=dashRules.runway){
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
function jump(c:Car,field:Car[],tick:number,seed:number,laps:number){
  const seconds=warpSeconds(seed,c.id,c.jumpCount)
  const target=Math.min(length*laps,c.d+c.v*seconds)
  for(let back=0;back<=18;back+=.5){
    for(let i=0;i<=46;i++){
      const dx=Math.ceil(i/2)*.5*(i%2?1:-1)
      const x=c.x+dx
      if(Math.abs(x)>edge)continue
      const d=target-back-(12-Math.sqrt(144-dx*dx))
      if(d<=c.d)continue
      if(field.some(o=>o!==c && Math.abs(gap(o.d-d))<6 && Math.abs(o.x-x)<3))continue
      c.entryD=c.d
      c.entryX=c.x
      // One ready charge at a time. A jump crossing a refill point cannot chain.
      c.jumpCount++
      while((c.nextWarpLap-1)*length<=d)c.nextWarpLap+=warpInterval
      c.jumpTick=tick
      c.jumpSeconds=seconds
      c.exitD=c.d=d
      c.exitX=c.x=c.aim=x
      c.vx=c.draft=c.hold=0
      c.curve=isBend(c.d)
      return
    }
  }
}
// Sample the same pre-movement positions for every driver. Wakes don't stack.
function updateDraft(c:Car,field:Car[],race:Race){
  let strength=0
  for(const front of field){
    const ahead=gap(front.d-c.d)
    if(ahead<clearance || ahead>=wake.range || front.v<15)continue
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
function steer(c:Car,field:Car[]){
  if(c.impact>0 || Math.abs(c.x-c.aim)>.35)return
  let best=Infinity
  const inside=runway(c.d)<58
  for(const lane of lanes){
    const move=Math.abs(lane-c.x)
    if(move>3.6)continue
    let cost=move*.32+(inside?lane:Math.abs(lane)*.45)
    for(const other of field){
      if(other===c || Math.abs(other.x-lane)>=width+.35)continue
      const ahead=gap(other.d-c.d)
      if(Math.abs(ahead)<5.5 && move>1)cost+=100
      else if(ahead>0 && ahead<10+Math.max(0,c.v-other.v)*.75)cost+=15
      else if(!inside && ahead>=12 && ahead<wake.range && other.v>=15 && Math.abs(other.x-lane)<1.5)cost-=3
      else if(ahead<0 && ahead>-10 && other.v>c.v && move>1)cost+=8
    }
    if(cost<best){best=cost;c.aim=lane}
  }
}
export const defaultLeakStep=3
export function controlFactor(size:number,step=defaultLeakStep){return 1-(step/15)*(1-size)}
// Indexed by the starting field size, including AI and finished cars.
const leakThresholds=[[],[],[3,5,7,9],[4,6,9,11],[5,8,11,14]]
export function nextLeak(hits:number,count:number){
  return leakThresholds[count].find(limit=>limit>hits)
}
export function duckSize(hits:number,count:number){
  const stage=leakThresholds[count].filter(limit=>hits>=limit).length
  return [1,.85,.70,.55,.40][stage]
}
function bounce(c:Car,other:Car,race:Race){
  if(c.model!=='duck')return
  const size=duckSize(c.hits,race.cars.length)
  if(size<c.size)c.leakTick=race.tick
  c.size=size
  const side=Math.sign(c.x-other.x)|| (c.id<other.id?1:-1)
  c.kick=Math.abs(c.x+side)>edge ? -side : side
}
function contact(a:Car,b:Car,race:Race){
  const distance=gap(b.d-a.d)
  const lateral=Math.abs(a.x-b.x)
  const duck=a.model==='duck'||b.model==='duck'
  const pair=a.id*maxCars+b.id
  if(Math.abs(distance)>=clearance-1e-7 || lateral>=width-1e-7){
    // A small separation margin prevents the solver rerolling on near-touching frames.
    if(race.contacts[pair] && (Math.abs(distance)>clearance+.2 || lateral>width+.2))race.contacts[pair]=0
    return false
  }
  if(race.contacts[pair]===2)return false
  const fresh=!race.contacts[pair] && ((!a.impact && !b.impact) || !!a.charge || !!b.charge)
  const rearImpact=Math.abs(gap(b.oldD-a.oldD))>=clearance-1e-6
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
    if(a.charge)a.warpHits++
    if(b.charge)b.warpHits++
  }
  // A ram through a charging car is one contact, even if the windup ends mid-pass.
  if(passThrough){
    race.contacts[pair]=2
  }else if(rearImpact){
    const [rear,front]=distance>0?[a,b]:[b,a]
    rear.d-=clearance-Math.abs(distance)
    if(rear.model!=='duck')rear.v=Math.min(rear.v,front.v)*(fresh ? 1-rear.spec.rearLoss*(rear.dashLeft?dashRules.loss:1) : 1)
  }else{
    const [inner,outer]=a.x<b.x?[a,b]:[b,a]
    inner.x=Math.max(-edge,Math.min(edge-width,(inner.x+outer.x-width)/2))
    outer.x=inner.x+width
    inner.vx=outer.vx=0
    if(fresh){
      if(!outer.charge)inner.v*=1-inner.spec.sideLoss*(inner.dashLeft?dashRules.loss:1)
      if(!inner.charge)outer.v*=1-outer.spec.sideLoss*(outer.dashLeft?dashRules.loss:1)
      inner.aim=[...lanes].reverse().find(x=>x<=inner.x+.1)??lanes[0]
      outer.aim=lanes.find(x=>x>=outer.x-.1)??lanes[3]
    }
  }
  if(fresh){
    if(rearImpact){
      a.tire=Math.max(0,a.tire-wear.impact)
      b.tire=Math.max(0,b.tire-wear.impact)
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
  return !passThrough
}
export class Race {
  // Per pair: 0 separated, 1 solid contact, 2 passing through.
  readonly contacts=new Uint8Array(maxCars*maxCars)
  readonly encounters=new Uint32Array(maxCars*maxCars)
  readonly events=new RaceEvents()
  private leads=new Map<number,number>()
  private overtakes(field:Car[]){
    // Retain the previous leader through exact ties. A tied grid start is not a pass.
    for(let i=0;i<field.length;i++)for(let j=i+1;j<field.length;j++){
      const a=field[i], b=field[j], key=a.id*lanes.length+b.id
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
  constructor(config:RaceConfig){
    if(config.version!==ruleset)throw new RangeError('Incompatible race config')
    if(!Number.isInteger(config.laps)||config.laps<1||config.laps>maxLaps)throw new RangeError('Invalid lap count')
    this.laps=config.laps
    checkCount(config.cars.length)
    this.seed=config.seed
    this.cars=config.cars.map(vehicle)
  }
  get order(){
    return [...this.cars].sort((a,b)=>a.time-b.time || b.d-a.d || a.id-b.id)
  }
  get done(){return this.cars.every(c=>isFinite(c.time))}
  step(){
    const laps=this.laps
    if(!this.tick)this.events.emit('OnRaceStart',0,{seed:this.seed})
    const field=this.cars.filter(c=>!isFinite(c.time) && this.tick>=c.startTick)
    for(const c of field){
      if(!c.warp || (!c.charge && (c.nextWarpLap>laps || c.d<(c.nextWarpLap-1)*length)))continue
      if(this.order[0]===c){
        if(c.charge)this.events.emit('OnSkillEnd',this.tick,{carId:c.id,skill:'warp',reason:'cancelled'})
        c.charge=0
      }else if(!c.charge){
        // Opening the portal spends the charge, regardless of how the windup ends.
        c.warpUses++
        while((c.nextWarpLap-1)*length<=c.d)c.nextWarpLap+=warpInterval
        c.warpHits=0
        c.charge=chargeTicks
        this.events.emit('OnSkillCharge',this.tick,{carId:c.id,skill:'warp'})
      }
    }
    for(const c of field)updateDraft(c,field,this)
    if(this.tick%30===0)for(const c of field)steer(c,field)
    for(const c of field){
      c.oldD=c.d
      c.oldV=c.v
      if(c.impact)c.impact--
      const base=c.spec
      const tire=tireFactors(c.tire)
      const lateral=base.lateralSpeed*tire.grip
      c.vx=Math.max(-lateral,Math.min(lateral,(c.aim-c.x)*7))
      if(c.kick && c.impact>hz/4){
        c.x=Math.max(-edge,Math.min(edge,c.x+c.kick*6/hz))
        c.vx=0
      }
      c.x+=c.vx/hz
      c.curve=isBend(c.d)
      if(c.dash)updateDash(c,this.dashDuration,this)
      c.boost=base.boost>1 && this.tick>=5*hz && this.tick%(5*hz)<hz
      const drive=c.dashLeft?1:1-base.lanePenalty*Math.abs(c.vx)/lateral
      // Loss of control limits sustainable speed, without an instant impact penalty.
      const control=controlFactor(c.size,this.leakStep)
      c.target=(c.curve?base.turn*tire.turn:base.top)*control*(c.boost?base.boost:1)*drive*(1+wake.speed*c.draft)*(c.dashLeft?this.dashSpeed:1)
      const acceleration=base.accel*tire.grip*drive*(1+wake.acceleration*c.draft)*(c.dashLeft?dashRules.accel:1)
      const brake=base.brake*tire.brake
      const hardBrake=c.v-c.target>=brake/hz
      c.v+=Math.max(-brake/hz,Math.min(c.target-c.v,acceleration/hz))
      // Charge only actual lateral travel, not the number of AI steering decisions.
      const rate=(c.curve?wear.curve:wear.straight)+(hardBrake?wear.braking:0)
        +(c.dashLeft?wear.dash:0)+wear.lane*Math.abs(c.vx)/(lanes[1]-lanes[0])
      c.tire=Math.max(0,c.tire-rate/hz)
      // Convert actual travel into centerline progress on concentric arcs.
      c.d+=c.v/hz*(c.curve?progressScale(c.x):1)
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
    for(const c of field){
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
          jump(c,this.cars,this.tick+1,this.seed,laps)
          const success=c.jumpTick===this.tick+1
          if(success)this.events.emit('OnSkillActivate',this.tick,{carId:c.id,skill:'warp'})
          this.events.emit('OnSkillEnd',this.tick,{carId:c.id,skill:'warp',reason:success?'completed':'cancelled'})
        }
      }
      if(laps===1 ? this.tick===c.startTick : c.oldD<length*(laps-1) && c.d>=length*(laps-1))
        this.events.emit('OnFinalLap',this.tick,{carId:c.id})
      if(c.d>=length*laps){
        if(c.dashLeft)this.events.emit('OnSkillEnd',this.tick,{carId:c.id,skill:'dash',reason:'finish'})
        c.time=c.jumpTick===this.tick+1?(this.tick+1)/hz:(this.tick+(length*laps-c.oldD)/(c.d-c.oldD))/hz
        c.d=length*laps
        c.v=0
        c.impact=c.vx=0
        c.draft=c.hold=0
        c.target=c.acceleration=0
        c.boost=false
      }
    }
    if(this.events.has('OnOvertake'))this.overtakes(field)
    this.tick++
  }
}

