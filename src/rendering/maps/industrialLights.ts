import {bridgeProfile,rampLength,industrialLoop as map} from '../../game/industrialLoop.ts'
import {pairOffset} from '../../../rulesets/v26/cityCourse.ts'
import type {Road} from './road.ts'

export type Lamp={x:number,z:number,yaw:number,height?:number}
const spacing=24
const {roads}=map
type Circuit={roads:Road[],chains:Road[][],shift:(road:Road)=>number,bridges:Road[]}
const chains:Road[][]=[
  [roads.entry,roads.upper,roads.approach,roads.turn,roads.bridge,roads.apron,roads.quay,roads.main,roads.home],
  [roads.middle]
]
// The paired roads are drawn apart, on either side of their shared ends.
function shift(road:Road){return road===roads.upper?pairOffset:road===roads.middle?-pairOffset:0}

// Lamps along the whole circuit, on alternating sides. Each arm reaches over the road it stands beside.
// blocked reports whether something already stands at a spot.
export function lampsAlong({roads,chains,shift,bridges}:Circuit,others:Road[],blocked:(x:number,z:number)=>boolean):Lamp[]{
  const paved=[...new Set([...roads,...others])].filter(road=>!bridges.includes(road)).map(road=>{
    const n=Math.ceil(road.length/2)
    return {clear:road.width/2+2,points:Array.from({length:n+1},(_,i)=>{
      const p=road.sample(i*road.length/n,0)
      return [p.x+shift(road),p.z]
    })}
  })
  function free(x:number,z:number){
    return !blocked(x,z) && !paved.some(({clear,points})=>points.some(([px,pz])=>Math.hypot(px-x,pz-z)<clear))
  }
  function lamp(road:Road,d:number,side:number):Lamp|undefined{
    const bridge=bridges.includes(road)
    // On the bridge they stand on the parapet, clear of the lifting towers.
    if(bridge&&[rampLength,road.length-rampLength].some(tower=>Math.abs(d-tower)<5))return
    const p=road.sample(d,side*(road.width/2+(bridge?.75:3.5)))
    const x=p.x+shift(road),yaw=Math.atan2(-side*Math.cos(p.yaw),side*Math.sin(p.yaw))
    if(bridge)return {x,z:p.z,yaw,height:bridgeProfile(d).height+1}
    if(free(x,p.z))return {x,z:p.z,yaw}
  }
  const lamps:Lamp[]=[]
  for(const chain of chains){
    let side=1,left=spacing/2
    for(const road of chain){
      let d=left
      for(;d<road.length;d+=spacing){
        search:for(const move of [0,3,-3,6,-6,9,-9])for(const s of [side,-side]){
          if(d+move<0||d+move>road.length)continue
          const found=lamp(road,d+move,s)
          if(!found)continue
          lamps.push(found)
          side=-s
          break search
        }
      }
      left=d-road.length
    }
  }
  return lamps
}
export function roadLamps(others:Road[],blocked:(x:number,z:number)=>boolean){
  return lampsAlong({roads:Object.values(roads),chains,shift,bridges:[roads.bridge]},others,blocked)
}
