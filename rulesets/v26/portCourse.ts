import {industrialLoop} from './industrialLoop.ts'
import {createCityCourse} from './cityCourse.ts'

const {roads,laps}=industrialLoop
export const portCourse=createCityCourse({
  id:'industrial-a',loop:laps[0],upper:roads.upper,middle:roads.middle,bridges:[roads.bridge],grid:30,
  main:roads.main,pit:roads.pit,boxes:[222,214,206,198]
})
