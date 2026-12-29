import {styleRules} from './driving.ts'
import {hz,random,type Race} from './race.ts'
import {knock,walls} from './bumper.ts'
import {launch} from './flight.ts'
import {veer} from './dash.ts'
import {teamOf,type ChaosTrack} from './chaosSetup.ts'
import {radius} from './track.ts'

type Car=Race['cars'][number]
// Forced acceleration. A car that touches a pad rushes on for the race's `rush` seconds without steering or brakes, so it
// either rams someone or has to drift through the next bend. A driver who took the pad on purpose holds that drift.
// One who was knocked onto it often ends up in the wall. Speeds in m/s.
export const padRules={accel:80,
  // Every rush starts with this many seconds of pure thrust, also in a bend. Only then does a drift cost speed.
  burst:.4,
  // In a bend the driver throws the car into a drift: it slides out at a share of `slide` drawn between `luck`,
  // more on worn tires and less for a nimble car, and loses `scrub` m/s every second.
  slide:9,luck:[.15,.95],lateral:5.6,worn:.5,scrub:22,
  // A driver in control drifts wide too, but eases off over the last `ease` metres and stays `margin` off the wall.
  ease:3,margin:.6,halfWidth:1.7,halfLength:3,
  // What the rusher keeps of its speed after hitting a car or the wall, and how hard that throws it.
  // Off the wall it shoots across the road at `wallSpeed` and back, like a pinball.
  hitKeep:.6,hitToss:9,wallKeep:.45,wallToss:20,wallSpeed:24,
  // How a teammate in the way is pushed aside.
  asideSpeed:10,asideToss:7,
  // How much drivers want a pad, or avoid one, and how far ahead they look for it and for a car to ram.
  want:30,look:30,reach:45} as const
// d is metres into the lap.
export type Pad=Readonly<{d:number,x:number}>
// One early on the back straight and one ahead of each bend, then more in the other lanes. A race uses the first few. From 100 m on, a blast with a full chain of
// landings never reaches back over the line.
const forestPads:readonly Pad[]=[{d:262,x:-1.6},{d:100,x:1.6},{d:345,x:1.6},
  {d:300,x:4.8},{d:125,x:-4.8},{d:325,x:-4.8},{d:253,x:4.8},{d:365,x:-1.6}]
// The laps in the city are more than three times as long, so they get three pads for every one in the forest: on the bridge, the
// straights and both branches, some with room to rush and some right ahead of a bend.
const harbourPads:readonly Pad[]=[{d:1095,x:-1.6},{d:705,x:1.6},{d:1512,x:-1.6},
  {d:345,x:-1.6},{d:1330,x:1.6},{d:1225,x:1.6},
  {d:268,x:1.6},{d:1465,x:4.8},{d:930,x:-1.6},
  {d:1145,x:-4.8},{d:675,x:-4.8},{d:110,x:1.6},
  {d:1385,x:-4.8},{d:430,x:4.8},{d:1010,x:1.6},
  {d:175,x:-4.8},{d:690,x:4.8},{d:1500,x:4.8},
  {d:1195,x:4.8},{d:388,x:-4.8},{d:575,x:-1.6},
  {d:1345,x:-1.6},{d:735,x:-1.6},{d:1480,x:-4.8}]
const marketPads:readonly Pad[]=[{d:1545,x:-1.6},{d:222,x:1.6},{d:1095,x:-1.6},
  {d:130,x:-1.6},{d:835,x:1.6},{d:1345,x:1.6},
  {d:440,x:1.6},{d:785,x:-1.6},{d:1030,x:-1.6},
  {d:1580,x:1.6},{d:480,x:-4.8},{d:1290,x:-4.8},
  {d:395,x:-1.6},{d:905,x:-1.6},{d:1365,x:-1.6},
  {d:165,x:4.8},{d:865,x:4.8},{d:1060,x:-4.8},
  {d:1610,x:-4.8},{d:540,x:1.6},{d:1270,x:4.8},
  {d:205,x:-4.8},{d:335,x:1.6},{d:1550,x:4.8}]
const coastPads:readonly Pad[]=[{d:1150,x:-1.6},{d:640,x:1.6},{d:1450,x:-1.6},
  {d:180,x:1.6},{d:258,x:-1.6},{d:1060,x:1.6},
  {d:1700,x:1.6},{d:322,x:1.6},{d:950,x:-1.6},
  {d:660,x:-4.8},{d:1225,x:4.8},{d:1560,x:-4.8},
  {d:160,x:-1.6},{d:1010,x:-4.8},{d:1490,x:1.6},
  {d:700,x:-1.6},{d:1120,x:4.8},{d:1740,x:-4.8},
  {d:115,x:4.8},{d:390,x:-1.6},{d:590,x:4.8},
  {d:1255,x:-1.6},{d:1390,x:1.6},{d:1530,x:4.8}]
const padSets:Record<ChaosTrack,number>={forest:1,'industrial-a':3,'coast-b':3,'night-market-c':3}
const circuitPads:Record<ChaosTrack,readonly Pad[]>={forest:forestPads,'industrial-a':harbourPads,'coast-b':coastPads,'night-market-c':marketPads}
export const padsOn=(track:ChaosTrack,count:number)=>circuitPads[track].slice(0,count*padSets[track])

// Straight on at full tilt, from a pad or a charged dash.
export function startRush(c:Car,race:Race){
  c.rocket=Math.round(race.tuning.rush*hz)
  c.drifting=c.skidding=c.spinNext=c.lunge=c.wild=false
  c.flat=''
  c.knock=c.slip=c.spin=c.recovery=c.kick=c.vx=c.sideSpeed=0
}
// Anywhere on a pad counts, also for a car that was knocked or shoved onto it.
export function touchPads(c:Car,race:Race){
  if(c.air||c.pit)return
  for(const pad of race.pads){
    const past=race.gap(c.d-pad.d)
    if(Math.abs(past)>padRules.halfLength || Math.abs(c.x-pad.x)>=padRules.halfWidth)continue
    // Once per pass, or a car stopped on the pad would keep setting it off.
    const pass=Math.round(c.d-past)
    if(c.padPass===pass)return
    c.padPass=pass
    // Already rushing: the time starts over, and a hunt goes on.
    if(c.rocket){
      c.rocket=Math.max(c.rocket,Math.round(race.tuning.rush*hz))
      race.events.emit('OnRush',race.tick,{carId:c.id})
      return
    }
    // Thrown onto it, or still recovering and steering for another lane.
    const wild=c.knock>0 || c.spin>0 || c.steady>0 && Math.abs(c.aim-pad.x)>=padRules.halfWidth
    startRush(c,race)
    c.wild=wild
    race.events.emit('OnRush',race.tick,{carId:c.id})
    return
  }
}
// How fast the car slides out in the bend, the same all the way through one rush.
function slideOut(c:Car,race:Race){
  const {slide,luck:[least,most],lateral,worn}=padRules
  const key=race.seed^0x44524654^Math.imul(c.id+1,0x9e3779b9)^Math.imul(c.padPass+1,0x85ebca6b)^Math.imul(c.dashCount,0xc2b2ae35)
  const draw=random(Math.imul(key^(key>>>16),0x7feb352d)>>>0)
  draw()
  return race.tuning.slide*slide*(least+draw()*(most-least))*lateral/c.spec.lateralSpeed*(1+worn*(1-c.tire/100))
}
export const topSpeed=(race:Race)=>race.tuning.speed/3.6
export function rush(c:Car,race:Race){
  const {accel,burst,scrub,wallKeep,wallToss,wallSpeed}=padRules
  c.rocket--
  c.curve=race.runway(c)<=0
  c.drifting=c.curve
  // A hunting car holds on through the bend.
  const slides=c.curve && !(c.lunge && c.prey>=0),thrust=(race.tuning.rush-burst)*hz<=c.rocket
  // Open bends ask less of a drift than the tight ones of the forest.
  const sharp=slides?Math.min(1,radius/race.course.bend(c.d,c.x).radius):0
  c.v=c.target=slides && !thrust?c.v-sharp*scrub/hz:Math.max(c.v,Math.min(topSpeed(race),c.v+accel/hz))
  if(c.lunge)veer(c,race)
  const [low,high]=walls(c,race)
  if(slides){
    const outward=race.course.outward(c.d,c.x),room=(outward>0?high:-low)-padRules.margin-outward*c.x
    c.x+=outward*sharp*slideOut(c,race)*(c.wild?1:Math.min(1,Math.max(0,room/padRules.ease)))/hz
  }
  if(Math.abs(c.x)>=c.edge || c.x<low || c.x>high){
    const side=c.x<=low?-1:1
    c.x=side<0?low:high
    c.v*=wallKeep
    c.walls++
    c.wallTick=race.tick
    c.rocket=0
    c.sideSpeed=-side*wallSpeed
    knock(c,false,wallToss,race.tuning.daze)
    c.flat='wall'
  }
  c.d+=c.v/hz*race.course.progress(c.d,c.x)
  if(!c.rocket)c.aim=c.x
}
// A rushing car pushes a teammate out of its way and carries on.
export function shove(c:Car,mate:Car){
  if(mate.knock)return
  const {asideSpeed,asideToss}=padRules
  // Away from the rusher if it is beside, otherwise to the side with more room.
  const side=Math.abs(mate.x-c.x)>.8?Math.sign(mate.x-c.x):mate.x>0?-1:1
  mate.sideSpeed=side*asideSpeed
  mate.steady=0
  knock(mate,false,asideToss)
  mate.flat='mate'
}
// A rushing car blasts the rival it hits, or a teammate too if the race allows it.
export function strike(c:Car,victim:Car,race:Race){
  c.rocket=0
  c.v*=padRules.hitKeep
  c.hitBy=victim.id
  victim.hitBy=c.id
  launch(victim,race)
  knock(c,false,padRules.hitToss,race.tuning.daze)
}
// What a lane costs a driver because of the pads in it. A rush that ends before the bend is faster, so everyone
// wants it. One that leads into the bend has to be drifted: whoever is behind in
// a nimble enough car tries it. The others only steer for it to ram a rival, which keeps the leader within reach.
export function padCost(c:Car,lane:number,race:Race){
  const {want,look,reach,halfWidth,lateral}=padRules,keen=want*race.tuning.want*(1+styleRules.keen*c.style.pass)
  for(const pad of race.pads){
    const ahead=race.gap(pad.d-c.d)
    if(ahead<=0 || ahead>look || Math.abs(lane-pad.x)>=halfWidth)continue
    if(c.pitting)return want
    // The next car in the pad's path takes the hit.
    let nearest:number=reach,target:Car|undefined
    for(const o of race.cars){
      const gap=race.gap(o.d-c.d)
      if(o.pit || o.air || isFinite(o.time) || gap<=ahead || gap>=nearest || Math.abs(o.x-pad.x)>=1.8)continue
      nearest=gap
      target=o
    }
    if(target)return teamOf(target.id)===teamOf(c.id)?want:-keen
    if(race.course.runway(pad.d,pad.x)>topSpeed(race)*race.tuning.rush)return -keen
    return c.spec.lateralSpeed>=lateral && race.cars.some(o=>o.d>c.d)?-keen:0
  }
  return 0
}
