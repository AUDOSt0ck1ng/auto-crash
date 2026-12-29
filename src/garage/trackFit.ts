import fits from './trackFit.json' with {type:'json'}
import {modelIds} from '../game/modelIds.ts'
import type {CarConfig} from '../game/vehicles'
import type {TrackId} from '../game/cityTracks'

// How well each car, and each part on it, suits a circuit: grades from 1 to 5 measured by npm run fit.
// Measured in races. Chaos mode shows the same grades, as a rough guide.
type Model=CarConfig['model']
export type Place={track:TrackId|'forest',laps:number}
type Grades={laps:number,cars:Record<Model,{car:number,parts:number[]}>}
export const fitRuleset=fits.ruleset
export const fitWords=['水土不服','有點勉強','還可以','很適合','主場優勢'] as const

// The measured distance nearest to the chosen one.
export function gradesOf({track,laps}:Place){
  const {short,long}=fits.tracks[track] as {short:Grades,long:Grades}
  return laps-short.laps<=long.laps-laps?short.cars:long.cars
}
export const carFits=(place:Place)=>modelIds.map(model=>({model,grade:gradesOf(place)[model].car}))
export const partFit=(place:Place,model:Model,part:number)=>gradesOf(place)[model].parts[part]
