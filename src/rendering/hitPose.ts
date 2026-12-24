import {hz,type Race} from '../game/race.ts'

// How a hit moves the body of a car in chaos races. Only for show.
type Car=Race['cars'][number]
// Hits this hard roll the car over once. The rest only make it hop and lean.
const rollAt=14
const knocked=(c:Car)=>c.knock?1-c.knock/c.knockTicks:0
// Metres above the road during a flight or after a hit. Only for show: a car hit on the ground still
// touches the others.
export function airHeight(c:Car){
  // A blast goes far higher than the bounces after landing on someone.
  if(c.air)return (c.chain?4:9)*Math.sin(Math.PI*(1-c.air/c.airTicks))
  if(!c.knock||c.ricochet)return 0
  return (c.toss<rollAt?.06*c.toss:1.6+.05*c.toss)*Math.sin(Math.PI*knocked(c))
}
// Radians a hit has tipped the car, towards the side it is thrown to.
export function tumble(c:Car){
  if(!c.knock||c.air||c.ricochet)return 0
  return -c.tossSide*(c.toss<rollAt?.035*c.toss*Math.sin(Math.PI*knocked(c)):2*Math.PI*knocked(c))
}
// Metres the chase camera shakes by, fading within a third of a second of a hit.
export function shake(c:Car){
  if(!c.knock)return 0
  const age=(c.knockTicks-c.knock)/hz
  return .022*c.toss*Math.max(0,1-age/.35)
}
