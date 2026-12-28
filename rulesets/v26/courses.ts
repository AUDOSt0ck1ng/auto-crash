import {forestCourse} from './course.ts'
import {portCourse} from './portCourse.ts'
import {coastCourse} from './coastCourse.ts'
import {nightMarketCourse} from './nightMarketCourse.ts'

// Circuits a race config can name. Without a name it runs on the forest oval, as older records do.
const courses={'industrial-a':portCourse,'coast-b':coastCourse,'night-market-c':nightMarketCourse}
export const trackIds=Object.keys(courses) as TrackId[]
export type TrackId=keyof typeof courses
export function courseOf(track?:TrackId){
  if(track===undefined)return forestCourse
  if(!Object.hasOwn(courses,track))throw new RangeError('Invalid circuit')
  return courses[track]
}
