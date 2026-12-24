import {industrialLoop as map,bridgeProfile} from './industrialLoop.ts'
import {plateauProfile} from './industrialTerrain.ts'
import type {Bend,Course} from './course.ts'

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
// The service road runs beside the main road from the quay to the home straight.
const pitEntry=loop.slice(0,loop.indexOf(r.main)).reduce((sum,road)=>sum+road.length,0)-grid
const pitExit=pitEntry+r.main.length
function boxAt(z:number){
  let d=0
  while(d<r.pit.length&&r.pit.sample(d).z>z)d+=.25
  return d
}
function pose(d:number,x:number,pit=false){
  if(pit){
    const share=(lapDistance(d)-pitEntry)/(pitExit-pitEntry)
    return {...r.pit.sample(share*r.pit.length,x),height:0,pitch:0}
  }
  const {road,distance,shift}=portSection(d,x)
  const p=road.sample(distance,x-shift)
  p.x+=shift
  return {...p,...road===r.bridge?bridgeProfile(distance):plateauProfile(p.z,p.x,p.yaw)}
}
const curveLimit=.006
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
    const {height,pitch}=pose(i,side*pairOffset)
    return {curvature,scale,shift,height,pitch,runway:0,bend:curvature,bendHeight:height}
  })
  // Walk back from each bend: distance to it, its tightest curvature and the height of its entry.
  let distance=Infinity,bend=0,bendHeight=0
  for(let i=2*n-1;i>=0;i--){
    const p=table[i%n]
    if(Math.abs(p.curvature)>curveLimit){
      if(distance>0||Math.abs(p.curvature)>Math.abs(bend))bend=p.curvature
      distance=0
      bendHeight=p.height
    }else distance+=1/p.scale
    p.runway=distance
    p.bend=bend
    p.bendHeight=bendHeight
  }
  return table
}
const upper=makeProfile(1),middle=makeProfile(-1)
export function portProfile(d:number,x:number){
  return (x<0?middle:upper)[Math.floor(lapDistance(d))]
}
function listBends(table:ReturnType<typeof makeProfile>):Bend[]{
  const bends:Bend[]=[]
  for(let start=0;start<table.length;start++){
    if(table[start].runway)continue
    let end=start,turn=0,metres=0,split=false
    for(;end<table.length&&!table[end].runway;end++){
      const {curvature,scale}=table[end]
      turn+=curvature/scale
      metres+=1/scale
      split||=splitAt(end)
    }
    bends.push({start,metres:end-start,angle:Math.abs(turn),radius:metres/Math.abs(turn),
      outward:-Math.sign(turn),split:split||splitAt(end),last:false})
    start=end
  }
  return bends.map((bend,i)=>({...bend,last:i===bends.length-1}))
}
const upperBends=listBends(upper),middleBends=listBends(middle)
function radiusAt(curvature:number,offset:number){
  return Math.max(6,1/Math.abs(curvature||.001)-Math.sign(curvature)*offset)
}
export const portCourse:Course={
  id:'industrial-a',length:portLength,pose,
  bends:[...upper,...middle].filter(p=>!p.runway).length/(upper.length+middle.length),
  pit:{entry:pitEntry,exit:pitExit,metres:r.pit.length,lane:4.8,join:0,drive:-1.8,box:2,boxes:[222,214,206,198].map(boxAt)},
  gap:d=>d-Math.round(d/portLength)*portLength,
  split:splitAt,
  bend(d,x){
    const local=lapDistance(d),bends=x<0?middleBends:upperBends
    return bends.find(b=>local<b.start+b.metres)??bends[0]
  },
  runway:(d,x)=>portProfile(d,x).runway,
  turnRadius(d,x){const p=portProfile(d,x);return radiusAt(p.curvature,x-p.shift)},
  entryRadius(d,x){const p=portProfile(d,x);return radiusAt(p.bend,x-p.shift)},
  outward:(d,x)=>-Math.sign(portProfile(d,x).curvature),
  progress(d,x){
    const p=portProfile(d,x)
    return p.scale/Math.max(.55,1-p.curvature*(x-p.shift))
  },
  pitch:(d,x)=>portProfile(d,x).pitch,
  drop(d,x){const p=portProfile(d,x);return p.height-p.bendHeight}
}
