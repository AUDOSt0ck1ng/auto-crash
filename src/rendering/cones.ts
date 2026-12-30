import type {Road} from './road'

export const coneSize=2.2
// A row of cones straight across a closed road, between two offsets from its centreline.
export function coneRow(road:Road,d:number,from=-6,to=6){
  const gaps=Math.round((to-from)/3)
  return Array.from({length:gaps+1},(_,i)=>road.sample(d,from+(to-from)*i/gaps))
}
