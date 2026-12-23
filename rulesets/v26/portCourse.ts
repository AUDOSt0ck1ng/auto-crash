import {industrialLoop as map} from './industrialLoop.ts'

const r=map.roads
const grid=30
const loop=map.laps[0]
export const portLength=loop.reduce((sum,road)=>sum+road.length,0)
const fork=r.entry.length-grid,merge=fork+r.upper.length
function lapDistance(d:number){
  const local=d%portLength
  return local<0?local+portLength:local
}
export function splitAt(d:number){
  const local=lapDistance(d)
  return local>=fork&&local<merge
}
export const pairOffset=3.2

// Rank both routes on a common distance axis. Convert metres travelled back
// to that axis on the shorter/longer alternative, instead of changing speed.
export function portSection(d:number,x:number){
  let local=lapDistance(d+grid)
  for(const segment of loop){
    if(local<segment.length){
      const road=segment===r.upper&&x<0?r.middle:segment
      const scale=segment.length/road.length
      const shift=road===r.upper?pairOffset:road===r.middle?-pairOffset:0
      return {road,distance:local/scale,scale,shift}
    }
    local-=segment.length
  }
  return {road:r.entry,distance:0,scale:1,shift:0}
}
function makeProfile(side:number){
  const n=Math.ceil(portLength)
  const heading=(d:number)=>{
    const {road,distance}=portSection(d,side)
    return road.sample(distance).yaw
  }
  const table=Array.from({length:n},(_,i)=>{
    const {scale,shift}=portSection(i,side)
    const delta=heading(i+3)-heading(i-3)
    const curvature=Math.atan2(Math.sin(delta),Math.cos(delta))*scale/6
    return {curvature,scale,shift,runway:0}
  })
  let distance=Infinity
  for(let i=2*n-1;i>=0;i--){
    const p=table[i%n]
    distance=Math.abs(p.curvature)>.006?0:distance+1/p.scale
    p.runway=distance
  }
  return table
}
const upper=makeProfile(1),middle=makeProfile(-1)
export function portProfile(d:number,x:number){
  return (x<0?middle:upper)[Math.floor(lapDistance(d))]
}
