import {hz,mass,type Race} from './race.ts'
import {fly} from './springs.ts'
import {lanes} from './track.ts'

type Car=Race['cars'][number]
// Bumper-car contacts. Speeds in m/s, times in seconds.
// minRear and minSide are the least closing speed a contact counts as, so a light touch still bounces.
// A car hit from behind at spinAt or more spins once it stops sliding. Without that a ram would only
// speed the victim up. grace keeps it from being spun again right away; it still bounces.
export const bumperRules={minRear:8,minSide:6,bounce:.6,cap:16,seconds:.5,aside:3,spinAt:4,spinSeconds:.5,spinKeep:.5,
  grace:1.5,steady:1,drag:3,wallBounce:.7,wallKeep:.95,
  // How much drivers like a lane with a rival up to `reach` metres ahead.
  hunt:12,reach:25}

// Speed A loses and B gains. The lighter car changes more.
export function bumpSpeeds(closing:number,min:number,massA:number,massB:number):[number,number]{
  const {bounce,cap}=bumperRules,push=(1+bounce)*Math.max(closing,min)/(massA+massB)
  return [Math.min(cap,push*massB),Math.min(cap,push*massA)]
}
// Takes the wheel away from the driver for a moment. Light touches never extend that, nor repeat it
// until the driver has had `steady` seconds of control: a packed field would push itself around forever.
export function knock(c:Car,spin:boolean){
  spin&&=!c.grace
  if(c.knock){
    c.spinNext||=spin
    return
  }
  if(c.steady && !spin)return
  c.knock=Math.round(bumperRules.seconds*hz)
  c.spinNext=spin
  c.drifting=c.skidding=false
  c.slip=c.spin=c.recovery=c.kick=c.vx=0
}
// The least closing speed only counts while both drivers can take a fresh knock.
const least=(a:Car,b:Car,min:number)=>a.steady||b.steady||a.knock||b.knock?0:min
export function bumpRear(rear:Car,front:Car,race:Race){
  const closing=rear.v-front.v
  const [lost,gained]=bumpSpeeds(closing,least(rear,front,bumperRules.minRear),mass(rear,race),mass(front,race))
  rear.v=Math.max(0,rear.v-lost)
  front.v+=gained
  // Towards the side with more room.
  front.sideSpeed+=front.x>0?-bumperRules.aside:bumperRules.aside
  knock(rear,false)
  knock(front,closing>=bumperRules.spinAt)
}
export function bumpSide(inner:Car,outer:Car,closing:number,race:Race){
  const [left,right]=bumpSpeeds(closing,least(inner,outer,bumperRules.minSide),mass(inner,race),mass(outer,race))
  inner.sideSpeed=-left
  outer.sideSpeed=right
  knock(inner,false)
  knock(outer,false)
}
export function coasting(c:Car){return c.knock>0||c.air>0}
// Moves a thrown car. It follows the road but cannot steer, brake or pit.
export function coast(c:Car,race:Race){
  const {drag,wallBounce,wallKeep,spinSeconds,spinKeep,grace}=bumperRules
  c.pitting=c.braking=c.earlyBrake=c.boost=false
  c.vx=0
  if(c.air)return fly(c,race)
  c.x+=c.sideSpeed/hz
  if(Math.abs(c.x)>c.edge){
    c.x=Math.sign(c.x)*c.edge
    if(c.sideSpeed*c.x>0){
      c.sideSpeed*=-wallBounce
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
