import {hz,mass,type Race} from './race.ts'
import {fly} from './flight.ts'
import {rush} from './pads.ts'
import {lanes} from './track.ts'
import {chaosDefaults} from './chaosTuning.ts'

type Car=Race['cars'][number]
// Bumper-car contacts. Speeds in m/s, times in seconds.
// minRear and minSide are the least closing speed a contact counts as, so a light touch still bounces.
// A car hit from behind at spinAt or more spins once it stops sliding. Without that a ram would only
// speed the victim up. grace keeps it from being spun again right away; it still bounces.
export const bumperRules={minRear:14,minSide:10.5,bounce:.85,cap:23,aside:7,spinAt:4,
  // A change of speed of `even` keeps a car out of control for the race's `daze` seconds; less and more scale within these
  // limits. From `hard` on it always throws the car, even one that has just recovered.
  even:12.5,shortest:.6,longest:1.5,hard:16,
  spinKeep:.5,
  grace:1.5,steady:1,drag:3,wallBounce:.7,ricochetBounce:.9,wallKeep:.95,
  // How much drivers like a lane with a rival up to `reach` metres ahead. What players may change, such as
  // how much weight counts, is in chaosTuning.ts.
  hunt:12,reach:25}

// Speed A loses and B gains. The lighter car changes more: above 1, weight counts for more than it does in
// physics, so light cars visibly fly.
export function bumpSpeeds(closing:number,min:number,massA:number,massB:number,weight=chaosDefaults.weight,cap=bumperRules.cap):[number,number]{
  const {bounce}=bumperRules,a=massA**weight,b=massB**weight
  const push=(1+bounce)*Math.max(closing,min)/(a+b)
  return [Math.min(cap,push*b),Math.min(cap,push*a)]
}
// Takes the wheel away from the driver for a moment. Light touches never extend that, nor repeat it
// until the driver has had `steady` seconds of control: a packed field would push itself around forever.
// toss is how much the hit changed the car's speed.
export function knock(c:Car,spin:boolean,toss:number=bumperRules.even,daze=chaosDefaults.daze){
  spin&&=!c.grace
  if(c.knock){
    c.spinNext||=spin
    return
  }
  const {even,shortest,longest,hard}=bumperRules
  if(c.steady && !spin && toss<hard)return
  c.toss=toss
  c.flat=''
  c.tossSide=c.sideSpeed<0?-1:1
  c.knock=c.knockTicks=Math.round(daze*Math.min(longest,Math.max(shortest,toss/even))*hz)
  c.spinNext=spin
  c.drifting=c.skidding=false
  c.slip=c.spin=c.recovery=c.kick=c.vx=0
}
// The least closing speed only counts while both drivers can take a fresh knock, and never exceeds how
// fast they are going: cars packed on the grid must be able to pull away.
const least=(a:Car,b:Car,min:number)=>a.steady||b.steady||a.knock||b.knock?0:Math.min(min,Math.max(a.v,b.v))
export function bumpRear(rear:Car,front:Car,race:Race){
  const {weight,daze}=race.tuning,closing=rear.v-front.v,min=least(rear,front,bumperRules.minRear)
  // Only a fresh hit is made harder. See bumpSide.
  const force=min?race.tuning.force:1
  const [lost,gained]=bumpSpeeds(closing*force,min*force,mass(rear,race),mass(front,race),weight,bumperRules.cap*force)
  rear.v=Math.max(0,rear.v-lost)
  front.v+=gained
  // Towards the side with more room.
  front.sideSpeed+=front.x>0?-bumperRules.aside:bumperRules.aside
  rear.hitBy=front.id
  front.hitBy=rear.id
  knock(rear,false,lost,daze)
  knock(front,closing>=bumperRules.spinAt,gained,daze)
}
export function bumpSide(inner:Car,outer:Car,closing:number,race:Race){
  const {weight,daze,force}=race.tuning,{minSide,bounce}=bumperRules,min=least(inner,outer,minSide)
  // A fresh hit kicks harder than the cars came together. Every further one gives back only `bounce` of
  // that speed, or cars side by side would throw each other around forever.
  const kick=min?force:bounce/(1+bounce)
  const [left,right]=bumpSpeeds(closing*kick,min*force,mass(inner,race),mass(outer,race),weight,bumperRules.cap*force)
  inner.sideSpeed=-left
  outer.sideSpeed=right
  inner.hitBy=outer.id
  outer.hitBy=inner.id
  knock(inner,false,left,daze)
  knock(outer,false,right,daze)
}
// How far to either side a car can go: the edges of the road, or of its own branch where the road divides.
export function walls(c:Car,race:Race):[number,number]{
  if(!race.course.split(c.d))return [-c.edge,c.edge]
  const inner=c.box.width/2
  return (c.branch||Math.sign(c.x)||1)>0?[inner,c.edge]:[-c.edge,-inner]
}
export function calm(race:Race){return race.chaos && race.tick<race.tuning.calm*hz}
export function coasting(c:Car){return c.knock>0||c.air>0||c.rocket>0}
// Moves a thrown car. It follows the road but cannot steer, brake or pit.
export function coast(c:Car,race:Race){
  const {drag,wallBounce,ricochetBounce,wallKeep,spinKeep,grace}=bumperRules
  c.pitting=c.braking=c.earlyBrake=c.boost=false
  c.vx=0
  if(c.air)return fly(c,race)
  if(c.rocket)return rush(c,race)
  c.x+=c.sideSpeed/hz
  const [low,high]=walls(c,race)
  if(c.x<low || c.x>high){
    const side=c.x<low?-1:1
    c.x=side<0?low:high
    if(c.sideSpeed*side>0){
      c.sideSpeed*=-(c.flat==='wall'?ricochetBounce:wallBounce)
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
  const {spin}=race.tuning
  if(!spin)return
  c.spin=Math.round(spin*hz)
  c.spins++
  c.v*=spinKeep
  c.grace=Math.round((spin+grace)*hz)
}
