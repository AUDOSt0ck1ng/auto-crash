import {hz,random,type Race} from './race.ts'
import {knock} from './bumper.ts'
import {lanes} from './track.ts'

type Car=Race['cars'][number]
// Springs are traps: they throw a car back down its lane, or sideways to another one. Distances in metres, times in seconds. Landing on a car throws it and bounces again over `again`
// metres, at most `chain` times in a row.
export const springRules={seconds:.9,min:8,max:20,halfWidth:1.3,keep:.9,again:[6,12],chain:3} as const
// d is metres into the lap.
export type Spring=Readonly<{d:number,x:number}>
// The first is far enough in that a full chain of landings never reaches back over the line.
// Clear of the pit entry at 6 m, its exit at 126 m and the finish line.
export const forestSprings:readonly Spring[]=[
  {d:60,x:-1.6},{d:80,x:4.8},{d:100,x:1.6},{d:155,x:-4.8},{d:190,x:1.6},{d:225,x:-1.6},
  {d:275,x:-4.8},{d:310,x:4.8},{d:345,x:-1.6},{d:390,x:1.6},{d:430,x:-4.8}
]

// Seeded by race, car and flight, so a replay lands in the same places.
function flightRandom(seed:number,id:number,flight:number){
  const key=seed^0x53505247^Math.imul(id+1,0x9e3779b9)^Math.imul(flight+1,0x85ebca6b)
  return random(Math.imul(key^(key>>>16),0x7feb352d)>>>0)
}
export function launch(c:Car,race:Race,short=false){
  const [min,max]=short?springRules.again:[springRules.min,springRules.max]
  const rng=flightRandom(race.seed,c.id,c.flights++)
  rng()
  c.air=c.airTicks=Math.round(springRules.seconds*hz)
  c.airFromD=c.d
  // Back, left or right, equally likely. Beside the wall both sides mean away from it.
  const way=Math.floor(rng()*3),reach=min+rng()*(max-min)
  const near=lanes.reduce((best,lane)=>Math.abs(lane-c.x)<Math.abs(best-c.x)?lane:best)
  const sides=lanes.filter(lane=>way===1?lane<near:lane>near),others=sides.length?sides:lanes.filter(lane=>lane!==near)
  c.airToD=way?c.d:c.d-reach
  c.sprungTo=Math.max(c.sprungTo,c.d)
  c.airFromX=c.x
  c.airToX=way?others[Math.floor(rng()*others.length)]:near
  c.drifting=c.skidding=c.spinNext=false
  c.slip=c.spin=c.recovery=c.knock=c.kick=c.vx=c.sideSpeed=c.impact=0
  race.events.emit('OnLaunch',race.tick,{carId:c.id})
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
  if(c.air||c.pit)return
  const length=race.trackLength
  for(const s of race.springs){
    const next=s.d+Math.ceil((c.oldD-s.d)/length)*length
    // Each spring gets one throw per pass, or a car could be stuck in front of it.
    if(next>c.sprungTo && next<c.d && Math.abs(c.x-s.x)<springRules.halfWidth)return launch(c,race)
  }
}
