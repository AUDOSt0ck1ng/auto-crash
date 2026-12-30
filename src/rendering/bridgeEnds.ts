import * as T from 'three'
import type {Road} from './road'

// A measure that may change along the deck.
export type Along=number|((d:number)=>number)
export const at=(value:Along,d:number)=>typeof value==='number'?value:value(d)

// Where a bridge deck meets a road painted on the ground. The deck's kerb is a metre high and 1.5 m wide,
// the painted one is flat and reaches half a metre further, so the deck starts as the painted one and grows.
const growth=10,lap=.5
const grown=(road:Road,d:number)=>T.MathUtils.smoothstep(Math.min(d,road.length-d),0,growth)
export const deckLift=.03
export const kerbHeight=(road:Road)=>(d:number)=>deckLift+(1-deckLift)*grown(road,d)
export const kerbEdge=(road:Road,side:number)=>(d:number)=>side*(road.width/2+2-.5*grown(road,d))

// A deck point. The first and last cross sections reach over the ground road, so no gap shows between them.
export function deckPoint(road:Road,d:number,offset:number){
  const p=road.sample(d,offset),end=d<=0?1:d>=road.length?-1:0
  if(!end)return p
  const inner=road.sample(d+end,offset),dx=p.x-inner.x,dz=p.z-inner.z,long=Math.hypot(dx,dz)
  return {...p,x:p.x+dx/long*lap,z:p.z+dz/long*lap}
}
