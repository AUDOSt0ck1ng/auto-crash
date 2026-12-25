import {hz,type Race} from './race.ts'
import {calm,walls} from './bumper.ts'
import {topSpeed,startRush} from './pads.ts'
import {teamOf} from './chaosSetup.ts'

type Car=Race['cars'][number]
// The one skill of chaos mode: every car charges it, faster the further back it runs, and lets go in a rush
// like the one a pad gives. seconds to fill, by place in the race.
export const chaosDash={cap:100,seconds:[120,45,45,30,30,18,18,18],
  // Locked on to a rival it hunts it for up to `lock` seconds, also through bends, and veers across the
  // road at `veer` m/s. It locks on up to `reach` metres ahead.
  lock:2.5,veer:7,reach:45,
  // Half the width of the path a rush sweeps, and how close ahead a teammate in it holds it back.
  path:1.8,mate:30,
  // Seconds a full charge waits for a rival before it is spent on gaining ground.
  patience:5} as const

const racing=(o:Car)=>!o.pit && !o.air && !isFinite(o.time)
// The nearest rival a hunt would catch. None behind a teammate.
export function dashTarget(c:Car,race:Race):Car|undefined{
  const {lock,reach,path}=chaosDash,speed=topSpeed(race)
  let best:Car|undefined,nearest=Infinity
  for(const o of race.cars){
    const ahead=race.gap(o.d-c.d),across=Math.abs(o.x-c.x),mate=teamOf(o.id)===teamOf(c.id)
    if(o===c || !racing(o) || race.separated(c,o) || ahead<=0 || ahead>=Math.min(nearest,reach) || mate && across>=path)continue
    if(!mate && (speed-o.v)*lock<ahead)continue
    nearest=ahead
    best=mate?undefined:o
  }
  return best
}
function clearRun(c:Car,race:Race){
  const {path,mate}=chaosDash
  return race.runway(c)>=topSpeed(race)*race.tuning.rush && !race.cars.some(o=>{
    const ahead=race.gap(o.d-c.d)
    return o!==c && racing(o) && teamOf(o.id)===teamOf(c.id) && ahead>0 && ahead<mate && Math.abs(o.x-c.x)<path
  })
}
// Steers a rushing car at its target. Called every tick of the rush.
export function veer(c:Car,race:Race){
  const o=race.cars[c.prey]
  if(!o || !racing(o) || race.separated(c,o) || race.gap(o.d-c.d)<=0)return
  const step=chaosDash.veer/hz,[low,high]=walls(c,race)
  c.x=Math.max(low+.01,Math.min(high-.01,c.x+Math.max(-step,Math.min(step,o.x-c.x))))
}
// Called once a tick for the cars on the road, in the order they run.
export function chargeDash(field:readonly Car[],race:Race){
  const {charge}=race.tuning
  if(!charge)return
  const {cap,seconds,patience}=chaosDash,order=race.order
  for(const c of field){
    if(c.pit||c.rocket||c.held||c.accused)continue
    c.energy=Math.min(cap,c.energy+cap*charge/seconds[order.indexOf(c)]/hz)
    c.ready=c.energy<cap?0:c.ready+1
    if(!c.ready || calm(race) || c.air || c.knock || c.spin || c.pitting)continue
    const target=dashTarget(c,race)
    if(!target && (c.ready<patience*hz || !clearRun(c,race)))continue
    c.energy=c.ready=0
    c.dashCount++
    startRush(c,race)
    c.lunge=true
    c.prey=target?.id??-1
    if(target)c.rocket=Math.round(chaosDash.lock*hz)
    race.events.emit('OnDash',race.tick,{carId:c.id,...target?{otherId:target.id}:{}})
  }
}
