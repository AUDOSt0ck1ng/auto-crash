import {hz,random,type Race} from './race.ts'
import {knock} from './bumper.ts'
import {lanes} from './track.ts'

type Car=Race['cars'][number]
// A car hit by a rushing one is blasted far back down the road. Landing on a car throws that one too and
// bounces again over `again` metres, at most as often in a row as the race allows. The shortest blast is two thirds of the
// race's longest. Distances in metres, times in seconds.
export const flightRules={seconds:1.6,keep:.9,again:[6,12],againSeconds:.9,
  storm:[8,22],stormSeconds:1.2} as const

// Seeded by race, car and flight, so a replay lands in the same places.
function flightRandom(seed:number,id:number,flight:number){
  const key=seed^0x53505247^Math.imul(id+1,0x9e3779b9)^Math.imul(flight+1,0x85ebca6b)
  return random(Math.imul(key^(key>>>16),0x7feb352d)>>>0)
}
// again is the bounce after landing on a car, storm a throw from a spring board.
export function launch(c:Car,race:Race,kind:'blast'|'again'|'storm'='blast'){
  const {flight}=race.tuning,[min,max]=kind==='blast'?[flight*2/3,flight]:flightRules[kind]
  const rng=flightRandom(race.seed,c.id,c.flights++)
  rng()
  c.air=c.airTicks=Math.round(({blast:flightRules.seconds,again:flightRules.againSeconds,storm:flightRules.stormSeconds}[kind])*hz)
  c.airFromD=c.d
  c.airToD=c.d-min-rng()*(max-min)
  c.airFromX=c.x
  // Where the road divides the branches lie far apart, so a flight in or out of there keeps to its side.
  const {split}=race.course,side=split(c.airFromD)||split(c.airToD)?c.branch||Math.sign(c.x)||1:0
  const open=side?lanes.filter(lane=>lane*side>0):lanes
  c.airToX=open[Math.floor(rng()*open.length)]
  c.drifting=c.skidding=c.spinNext=false
  // It may cross the same pad again on its way back up.
  c.padPass=-1
  c.rocket=c.slip=c.spin=c.recovery=c.knock=c.kick=c.vx=c.sideSpeed=c.impact=0
  if(kind==='storm')race.events.emit('OnSpring',race.tick,{carId:c.id})
  if(kind==='blast')race.events.emit('OnLaunch',race.tick,{carId:c.id,...c.hitBy<0?{}:{byId:c.hitBy}})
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
    knock(hit,true,undefined,race.tuning.daze)
    hit.hitBy=c.id
    if(c.chain<race.tuning.chain){
      c.chain++
      launch(c,race,'again')
      return
    }
  }
  c.chain=0
  c.v*=flightRules.keep
  c.aim=c.x
}
