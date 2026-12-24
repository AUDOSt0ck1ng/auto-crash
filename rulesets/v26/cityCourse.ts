import type {section} from './cityRoad.ts'
import {bridgeProfile} from './industrialLoop.ts'
import {plateauProfile} from './industrialTerrain.ts'
import type {Bend,Course} from './course.ts'

type Road=ReturnType<typeof section>
// A city circuit that divides once a lap. The paired roads are drawn apart by pairOffset.
export type Circuit={
  id:string
  // One lap along the branch on the positive side, from the first road.
  loop:readonly Road[]
  upper:Road
  middle:Road
  bridges:readonly Road[]
  // Metres from the start of the first road to the finish line.
  grid:number
  // The road beside the service lane, the lane, and the z of its boxes, furthest first.
  main:Road
  pit:Road
  boxes:readonly number[]
  // Metres before the lane at which drivers choose to stop, if earlier than usual.
  decide?:number
}
export const pairOffset=3.2
const curveLimit=.006
function radiusAt(curvature:number,offset:number){
  return Math.max(6,1/Math.abs(curvature||.001)-Math.sign(curvature)*offset)
}
export function createCityCourse(map:Circuit){
  const {loop,grid}=map
  const length=loop.reduce((sum,road)=>sum+road.length,0)
  const startOf=(road:Road)=>loop.slice(0,loop.indexOf(road)).reduce((sum,leg)=>sum+leg.length,0)-grid
  const fork=startOf(map.upper),merge=fork+map.upper.length
  // World x that a positive lateral offset points to where the road divides.
  const facing=Math.sign(Math.cos(map.upper.sample(0).yaw))
  function lapDistance(d:number){
    const local=d%length
    return local<0?local+length:local
  }
  function splitAt(d:number){
    const local=lapDistance(d)
    return local>=fork&&local<merge
  }
  // Rank both routes on a common distance axis. Convert metres travelled back
  // to that axis on the shorter/longer alternative, instead of changing speed.
  function sectionAt(d:number,x:number){
    let local=lapDistance(d+grid)
    for(const segment of loop){
      if(local<segment.length){
        const road=segment===map.upper&&x<0?map.middle:segment
        const scale=segment.length/road.length
        const shift=road===map.upper?pairOffset:road===map.middle?-pairOffset:0
        return {road,distance:local/scale,scale,shift}
      }
      local-=segment.length
    }
    return {road:loop[0],distance:0,scale:1,shift:0}
  }
  const pitEntry=startOf(map.main),pitExit=pitEntry+map.main.length
  function boxAt(z:number){
    let d=0
    while(d<map.pit.length&&map.pit.sample(d).z>z)d+=.25
    return d
  }
  function pose(d:number,x:number,pit=false){
    if(pit){
      const share=(lapDistance(d)-pitEntry)/(pitExit-pitEntry)
      return {...map.pit.sample(share*map.pit.length,x),height:0,pitch:0}
    }
    const {road,distance,shift}=sectionAt(d,x)
    const p=road.sample(distance,x-shift)
    p.x+=facing*shift
    return {...p,...map.bridges.includes(road)?bridgeProfile(distance):plateauProfile(p.z,p.x,p.yaw)}
  }
  function makeProfile(side:number){
    const n=Math.ceil(length)
    const heading=(d:number)=>{
      const {road,distance}=sectionAt(d,side)
      return road.sample(distance).yaw
    }
    const table=Array.from({length:n},(_,i)=>{
      const {scale,shift}=sectionAt(i,side)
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
  function profile(d:number,x:number){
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
  const course:Course={
    id:map.id,length,pose,
    bends:[...upper,...middle].filter(p=>!p.runway).length/(upper.length+middle.length),
    pit:{entry:pitEntry,exit:pitExit,metres:map.pit.length,lane:4.8,join:0,drive:-1.8,box:2,boxes:map.boxes.map(boxAt),decide:map.decide},
    gap:d=>d-Math.round(d/length)*length,
    split:splitAt,
    bend(d,x){
      const local=lapDistance(d),bends=x<0?middleBends:upperBends
      return bends.find(b=>local<b.start+b.metres)??bends[0]
    },
    runway:(d,x)=>profile(d,x).runway,
    turnRadius(d,x){const p=profile(d,x);return radiusAt(p.curvature,x-p.shift)},
    entryRadius(d,x){const p=profile(d,x);return radiusAt(p.bend,x-p.shift)},
    outward:(d,x)=>-Math.sign(profile(d,x).curvature),
    progress(d,x){
      const p=profile(d,x)
      return p.scale/Math.max(.55,1-p.curvature*(x-p.shift))
    },
    pitch:(d,x)=>profile(d,x).pitch,
    drop(d,x){const p=profile(d,x);return p.height-p.bendHeight}
  }
  return course
}
