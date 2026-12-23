// The newest ruleset's track. Rulesets are frozen in rulesets/vN; see rulesets/README.md.
export * from '../../rulesets/v26/track.ts'

import {forest,straight,radius,half,lanes,sample,gridPosition,isBend,runway} from '../../rulesets/v26/track.ts'

// Keep display choices outside the frozen simulation data.
export const currentTrack=Object.freeze({
  ...forest,name:'三寶森林賽車場',theme:'forest' as const,
  straight,radius,half,lanes,sample,gridPosition,isBend,runway
})
export const trackName=currentTrack.name
