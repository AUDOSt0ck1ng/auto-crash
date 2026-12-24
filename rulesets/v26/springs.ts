import {hz,random,type Race} from './race.ts'
import {knock} from './bumper.ts'
import {lanes} from './track.ts'

type Car=Race['cars'][number]
// Springs are weapons. Driving over one is a harmless hop, but a car another one has just thrown is blasted
// far back down the road. Landing on a car throws that one too and bounces again over `again` metres, at most
// `chain` times in a row. Distances in metres, times in seconds.
export const springRules={seconds:1.6,min:40,max:60,halfWidth:2.6,keep:.9,again:[6,12],againSeconds:.9,chain:3,
  hopSeconds:.35} as const
// d is metres into the lap, x the middle of a board two lanes wide.
export type Spring=Readonly<{d:number,x:number}>
// One before and one inside each bend, where the field bunches up. All are far enough in that a blast with a
// full chain of landings never reaches back over the line, and clear of the pit exit at 126 m.
export const forestSprings:readonly Spring[]=[{d:105,x:3.2},{d:190,x:-3.2},{d:350,x:-3.2},{d:435,x:3.2}]

// Seeded by race, car and flight, so a replay lands in the same places.
function flightRandom(seed:number,id:number,flight:number){
  const key=seed^0x53505247^Math.imul(id+1,0x9e3779b9)^Math.imul(flight+1,0x85ebca6b)
  return random(Math.imul(key^(key>>>16),0x7feb352d)>>>0)
}
// short is the bounce after landing on a car.
export function launch(c:Car,race:Race,short=false){
  const [min,max]=short?springRules.again:[springRules.min,springRules.max]
  const rng=flightRandom(race.seed,c.id,c.flights++)
  rng()
  c.air=c.airTicks=Math.round((short?springRules.againSeconds:springRules.seconds)*hz)
  c.airFromD=c.d
  c.airToD=c.d-min-rng()*(max-min)
  c.airFromX=c.x
  c.airToX=lanes[Math.floor(rng()*lanes.length)]
  c.drifting=c.skidding=c.spinNext=false
  c.hop=c.slip=c.spin=c.recovery=c.knock=c.kick=c.vx=c.sideSpeed=c.impact=0
  if(!short)race.events.emit('OnLaunch',race.tick,{carId:c.id,...c.hitBy<0?{}:{byId:c.hitBy}})
}
function under(c:Car,race:Race){
  return race.cars.find(o=>o!==c && !o.air && !o.pit && !isFinite(o.time) && race.tick>=o.startTick &&
    Math.abs(race.gap(o.d-c.d))<(o.box.length+c.box.length)/2 && Math.abs(o.x-c.x)<(o.box.width+c.box.width)/2)
}
export function fly(c:Car,race:Race){
  c.air--
  const done=1-c.air/c.airTicks
  c.d=c.airFromD+(c.airToD-c.airFromD)*done
  c.x=c.airFromX+(c.airToX-c.airFromX)*done
  c.curve=race.runway(c)<=0
  if(c.air)return
  c.d=c.airToD
  c.x=c.airToX
  const hit=under(c,race)
  race.events.emit('OnLand',race.tick,{carId:c.id,...hit?{otherId:hit.id}:{}})
  if(hit){
    knock(hit,true)
    hit.hitBy=c.id
    if(c.chain<springRules.chain){
      c.chain++
      launch(c,race,true)
      return
    }
  }
  c.chain=0
  c.v*=springRules.keep
  c.aim=c.x
}
export function touchSprings(c:Car,race:Race){
  if(c.hop)c.hop--
  if(c.air||c.pit)return
  const length=race.trackLength
  for(const s of race.springs){
    const next=s.d+Math.ceil((c.oldD-s.d)/length)*length
    if(next>=c.d || Math.abs(c.x-s.x)>=springRules.halfWidth)continue
    if(c.knock)launch(c,race)
    else c.hop=Math.round(springRules.hopSeconds*hz)
    return
  }
}
// Whether a hit now would throw this car onto a spring.
export function nearSpring(c:Car,race:Race){
  return race.springs.some(s=>{
    const ahead=race.gap(s.d-c.d)
    return ahead>2 && ahead<30 && Math.abs(c.x-s.x)<springRules.halfWidth
  })
}
