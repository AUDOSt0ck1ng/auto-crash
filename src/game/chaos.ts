// The chaos rules the game reads. They stay out of race.ts, whose exports every ruleset shares.
export * from '../../rulesets/v26/chaosSetup.ts'
export {springRules} from '../../rulesets/v26/springs.ts'
import {finishers,teamScore,winningTeam} from '../../rulesets/v26/chaosSetup.ts'

// The outcome of a finished chaos race, from its record.
export function outcome(results:readonly {id:number,time:number}[]){
  const home=finishers(results),score=teamScore(home)
  return {team:winningTeam(home),score,tied:score[0]===score[1]}
}
