import {radius,length,gap,runway,sample,progressScale} from './track.ts'

// Everything the simulation and the scene need to know about a circuit. Distances are in metres:
// d is race progress along the reference line, x the lateral offset from it.
export type Course={
  readonly id:string
  readonly length:number
  // Drifting assumes the constant-radius half circles of the forest oval.
  readonly drift:boolean
  // Shortest signed distance between two cars, given the difference in progress.
  gap(d:number):number
  // Whether the road is divided here, with cars on either side of x=0 on separate roads.
  split(d:number):boolean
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
  pose(d:number,x:number):{x:number,z:number,yaw:number,height:number,pitch:number}
  // Slope used by gravity, and height lost before the next bend (negative when it is higher).
  // These run every tick, so look them up instead of sampling the terrain.
  pitch(d:number,x:number):number
  drop(d:number,x:number):number
}

export const forestCourse:Course={
  id:'forest-circuit',length,drift:true,gap,runway,
  split:()=>false,
  turnRadius:(_,x)=>radius+x,
  entryRadius:(_,x)=>radius+x,
  outward:()=>1,
  progress:(d,x)=>runway(d)<=0?progressScale(x):1,
  pose(d,x){
    // The grid queues up behind the start of the first straight.
    const p=sample(Math.max(0,d),x)
    return {x:p.x,z:p.z+Math.min(0,d),yaw:p.yaw,height:0,pitch:0}
  },
  pitch:()=>0,
  drop:()=>0
}
