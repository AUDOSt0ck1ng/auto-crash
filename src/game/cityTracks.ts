import {portCourse} from '../../rulesets/v26/portCourse.ts'
import {coastCourse} from '../../rulesets/v26/coastCourse.ts'
import {nightMarketCourse} from '../../rulesets/v26/nightMarketCourse.ts'
import type {TrackId} from '../../rulesets/v26/courses.ts'

export type {TrackId}
// The city circuits players can choose besides the forest, in the order they are offered.
// The garage preview drives off from cruise, in metres past the line.
export const cityTracks={
  'industrial-a':{name:'A 工業港',course:portCourse,cruise:30},
  'coast-b':{name:'B 海岸公路',course:coastCourse,cruise:30},
  'night-market-c':{name:'C 港邊夜市',course:nightMarketCourse,cruise:550}
} satisfies Record<TrackId,object>
export const cityIds=Object.keys(cityTracks) as TrackId[]
