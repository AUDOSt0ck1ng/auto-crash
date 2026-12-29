// The driving strategies the game reads. Like chaos.ts, they stay out of race.ts, whose exports every ruleset shares.
import type {RaceConfig} from './race.ts'
import {rollDriving,type Driving} from '../../rulesets/v26/driving.ts'
export {rollDriving,styleOf,type Driving} from '../../rulesets/v26/driving.ts'

// Gives every car its strategy: the told one, '' for the standard driver, or a draw. The result is part of the
// config, so a replay draws nothing. A room seats its players afterwards.
export function dealDriving(config:RaceConfig,told:(id:number)=>Driving|''|undefined=()=>undefined){
  config.cars.forEach((car,id)=>{
    const driving=told(id)??rollDriving(config.seed,id)
    delete car.driving
    if(driving)car.driving=driving
  })
}
