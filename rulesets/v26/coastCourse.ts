import {coastLoop} from './coastLoop.ts'
import {createCityCourse} from './cityCourse.ts'

const {roads,laps,finish}=coastLoop
export const coastCourse=createCityCourse({
  id:'coast-b',loop:laps[0],upper:roads.coast,middle:roads.village,bridges:[roads.cliff,roads.viaduct],
  grid:finish-roads.grid.sample(0).z,main:roads.main,pit:roads.pit,boxes:[1344,1336,1328,1320]
})
