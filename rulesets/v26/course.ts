import {forest,lanes,radius,length,half,straight,gap,runway,sample,progressScale} from './track.ts'

// Everything the simulation and the scene need to know about a circuit. Distances are in metres:
// d is race progress along the reference line, x the lateral offset from it.
// A service lane that leaves the road at entry and rejoins at exit, both in progress metres.
// Cars in it are apart from the race traffic. Lateral positions inside it are relative to its own centre.
export type PitLane={
  readonly entry:number
  readonly exit:number
  // Length driven in the lane.
  readonly metres:number
  // Race lane cars leave from and return to, and the lane centre's lateral position at both ends.
  readonly lane:number
  readonly join:number
  // Lateral positions for driving past and for stopping, and the stopping places in lane metres, one per car.
  readonly drive:number
  readonly box:number
  readonly boxes:readonly number[]
  // Metres before the entry at which drivers decide, if they need longer than usual to line up.
  readonly decide?:number
}
// A whole bend: where it starts, its length and mean radius along the reference line, the angle it
// turns, and the side facing out of it (1 or -1). Divided bends are too narrow to drift in.
export type Bend={
  readonly start:number
  readonly metres:number
  readonly angle:number
  readonly radius:number
  readonly outward:number
  readonly split:boolean
  readonly last:boolean
}
export type Course={
  readonly id:string
  readonly length:number
  // Share of a lap spent in bends, for estimating what worn tires cost.
  readonly bends:number
  readonly pit?:PitLane
  // Shortest signed distance between two cars, given the difference in progress.
  gap(d:number):number
  // Whether the road is divided here, with cars on either side of x=0 on separate roads.
  split(d:number):boolean
  // The bend the car is in, or else the next one.
  bend(d:number,x:number):Bend
  // Metres to the next bend. Zero or less inside one.
  runway(d:number,x:number):number
  // Radius under the car, and the tightest radius of the bend ahead.
  turnRadius(d:number,x:number):number
  entryRadius(d:number,x:number):number
  // Side of the road facing out of the bend: 1 or -1.
  outward(d:number,x:number):number
  // Progress gained per metre driven.
  progress(d:number,x:number):number
  // World position. Pitch is the slope along the direction of travel, positive uphill.
  // With pit set, d and x are read in the pit lane instead of on the road.
  pose(d:number,x:number,pit?:boolean):{x:number,z:number,yaw:number,height:number,pitch:number}
  // Slope used by gravity, and height lost before the next bend (negative when it is higher).
  // These run every tick, so look them up instead of sampling the terrain.
  pitch(d:number,x:number):number
  drop(d:number,x:number):number
}

// Matches the service road drawn beside the first straight, in 2 m road segments.
const segment=length/Math.ceil(length/2)
const pitEntry=3*segment,pitExit=63*segment,joinLane=lanes[3],laneCentre=13.25
function pitOffset(d:number){
  const t=Math.max(0,Math.min(1,Math.min(d-pitEntry,pitExit-d)/26))
  return {x:(laneCentre-joinLane)*t*t*(3-2*t),
    slope:(d-pitEntry<pitExit-d?1:-1)*(laneCentre-joinLane)*6*t*(1-t)/26}
}
const forestBends:readonly Bend[]=[0,half].map((from,i)=>({start:from+straight,metres:Math.PI*radius,angle:Math.PI,radius,
  outward:1,split:false,last:i===1}))
export const forestCourse:Course={
  id:'forest-circuit',length,gap,runway,bends:1-forest.straightFraction,
  pit:{entry:pitEntry,exit:pitExit,metres:pitExit-pitEntry+3,lane:joinLane,join:joinLane,drive:-.4,box:4,
    boxes:[40,50,60,70].map(d=>d-pitEntry)},
  split:()=>false,
  bend:d=>forestBends[((d%length)+length)%length<half?0:1],
  turnRadius:(_,x)=>radius+x,
  entryRadius:(_,x)=>radius+x,
  outward:()=>1,
  progress:(d,x)=>runway(d)<=0?progressScale(x):1,
  pose(d,x,pit){
    if(pit){
      const local=((d%length)+length)%length,offset=pitOffset(local)
      const p=sample(local,joinLane+offset.x+x)
      return {x:p.x,z:p.z,yaw:p.yaw+Math.atan(offset.slope),height:0,pitch:0}
    }
    // The grid queues up behind the start of the first straight.
    const p=sample(Math.max(0,d),x)
    return {x:p.x,z:p.z+Math.min(0,d),yaw:p.yaw,height:0,pitch:0}
  },
  pitch:()=>0,
  drop:()=>0
}
