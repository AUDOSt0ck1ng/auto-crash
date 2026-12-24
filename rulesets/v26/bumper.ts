import {hz,mass,type Race} from './race.ts'
import {fly} from './flight.ts'
import {rush} from './pads.ts'
import {lanes} from './track.ts'

type Car=Race['cars'][number]
// Bumper-car contacts. Speeds in m/s, times in seconds.
// minRear and minSide are the least closing speed a contact counts as, so a light touch still bounces.
// A car hit from behind at spinAt or more spins once it stops sliding. Without that a ram would only
// speed the victim up. grace keeps it from being spun again right away; it still bounces.
export const bumperRules={minRear:14,minSide:10.5,bounce:.85,cap:23,seconds:.7,aside:7,spinAt:4,
  // Above 1, weight counts for more than it does in physics, so light cars visibly fly.
  weight:2,
  // A change of speed of `even` keeps a car out of control for `seconds`; less and more scale within these
  // limits. From `hard` on it always throws the car, even one that has just recovered.
  even:12.5,shortest:.6,longest:1.5,hard:16,
  spinSeconds:.5,spinKeep:.5,
  // Seconds after the start before cars hit each other. Until then they only block.
  calm:3,
  grace:1.5,steady:1,drag:3,wallBounce:.7,ricochetBounce:.9,wallKeep:.95,
  // How much drivers like a lane with a rival up to `reach` metres ahead.
  hunt:12,reach:25}

// Speed A loses and B gains. The lighter car changes more.
export function bumpSpeeds(closing:number,min:number,massA:number,massB:number):[number,number]{
  const {bounce,cap}=bumperRules,a=massA**bumperRules.weight,b=massB**bumperRules.weight
  const push=(1+bounce)*Math.max(closing,min)/(a+b)
  return [Math.min(cap,push*b),Math.min(cap,push*a)]
}
// Takes the wheel away from the driver for a moment. Light touches never extend that, nor repeat it
// until the driver has had `steady` seconds of control: a packed field would push itself around forever.
// toss is how much the hit changed the car's speed.
export function knock(c:Car,spin:boolean,toss:number=bumperRules.even){
  spin&&=!c.grace
  if(c.knock){
    c.spinNext||=spin
    return
  }
  const {seconds,even,shortest,longest,hard}=bumperRules
  if(c.steady && !spin && toss<hard)return
  c.toss=toss
  c.ricochet=false
  c.tossSide=c.sideSpeed<0?-1:1
  c.knock=c.knockTicks=Math.round(seconds*Math.min(longest,Math.max(shortest,toss/even))*hz)
  c.spinNext=spin
  c.drifting=c.skidding=false
  c.slip=c.spin=c.recovery=c.kick=c.vx=0
}
// The least closing speed only counts while both drivers can take a fresh knock, and never exceeds how
// fast they are going: cars packed on the grid must be able to pull away.
const least=(a:Car,b:Car,min:number)=>a.steady||b.steady||a.knock||b.knock?0:Math.min(min,Math.max(a.v,b.v))
export function bumpRear(rear:Car,front:Car,race:Race){
  const closing=rear.v-front.v
  const [lost,gained]=bumpSpeeds(closing,least(rear,front,bumperRules.minRear),mass(rear,race),mass(front,race))
  rear.v=Math.max(0,rear.v-lost)
  front.v+=gained
  // Towards the side with more room.
  front.sideSpeed+=front.x>0?-bumperRules.aside:bumperRules.aside
  rear.hitBy=front.id
  front.hitBy=rear.id
  knock(rear,false,lost)
  knock(front,closing>=bumperRules.spinAt,gained)
}
export function bumpSide(inner:Car,outer:Car,closing:number,race:Race){
  const {minSide,bounce}=bumperRules,min=least(inner,outer,minSide)
  // A fresh hit kicks harder than the cars came together. Every further one gives back only `bounce` of
  // that speed, or cars side by side would throw each other around forever.
  const kick=min?1:bounce/(1+bounce)
  const [left,right]=bumpSpeeds(closing*kick,min,mass(inner,race),mass(outer,race))
  inner.sideSpeed=-left
  outer.sideSpeed=right
  inner.hitBy=outer.id
  outer.hitBy=inner.id
  knock(inner,false,left)
  knock(outer,false,right)
}
export function calm(race:Race){return race.chaos && race.tick<bumperRules.calm*hz}
export function coasting(c:Car){return c.knock>0||c.air>0||c.rocket>0}
// Moves a thrown car. It follows the road but cannot steer, brake or pit.
export function coast(c:Car,race:Race){
  const {drag,wallBounce,ricochetBounce,wallKeep,spinSeconds,spinKeep,grace}=bumperRules
  c.pitting=c.braking=c.earlyBrake=c.boost=false
  c.vx=0
  if(c.air)return fly(c,race)
  if(c.rocket)return rush(c,race)
  c.x+=c.sideSpeed/hz
  if(Math.abs(c.x)>c.edge){
    c.x=Math.sign(c.x)*c.edge
    if(c.sideSpeed*c.x>0){
      c.sideSpeed*=-(c.ricochet?ricochetBounce:wallBounce)
      c.v*=wallKeep
      c.walls++
      c.wallTick=race.tick
    }
  }
  c.v=c.target=Math.max(0,c.v-drag/hz)
  c.d+=c.v/hz*race.course.progress(c.d,c.x)
  c.curve=race.runway(c)<=0
  if(c.impact)c.impact--
  if(--c.knock)return
  c.aim=lanes.reduce((best,lane)=>Math.abs(lane-c.x)<Math.abs(best-c.x)?lane:best)
  c.steady=Math.round(bumperRules.steady*hz)
  if(!c.spinNext)return
  c.spinNext=false
  c.spin=Math.round(spinSeconds*hz)
  c.spins++
  c.v*=spinKeep
  c.grace=Math.round((spinSeconds+grace)*hz)
}
