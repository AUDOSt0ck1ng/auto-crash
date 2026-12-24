import {nightMarketLoop} from './nightMarketLoop.ts'
import {createCityCourse} from './cityCourse.ts'

const {roads,laps,finish}=nightMarketLoop
// The lane opens just after the roads meet, on the ring's side. Drivers who mean to stop
// choose before the fork, so that they can take the ring.
const decide=roads.ring.length+roads.merged.length+130
export const nightMarketCourse=createCityCourse({
  id:'night-market-c',loop:laps[0],upper:roads.ring,middle:roads.market,bridges:[roads.harbour,roads.eastBridge,roads.westBridge],
  grid:finish-roads.grid.sample(0).z,main:roads.main,pit:roads.pit,boxes:[591,583,575,567],decide
})
