// The chaos rules the game reads. They stay out of race.ts, whose exports every ruleset shares.
export * from '../../rulesets/v26/chaosSetup.ts'
export * from '../../rulesets/v26/chaosTuning.ts'
export {fateAge,fateRules,spikesUp,type Fate} from '../../rulesets/v26/disasters.ts'
import type {RaceConfig} from './race.ts'
import {fullTuning} from '../../rulesets/v26/chaosTuning.ts'
import {finishers,teamScore,winningTeam} from '../../rulesets/v26/chaosSetup.ts'

// The outcome of a finished chaos race, from its record.
export function outcome(results:readonly {id:number,time:number}[],config:Pick<RaceConfig,'chaos'>){
  const {window,points}=fullTuning(config.chaos)
  const home=finishers(results,window),score=teamScore(home,points)
  return {team:winningTeam(home,points),score,tied:score[0]===score[1]}
}
