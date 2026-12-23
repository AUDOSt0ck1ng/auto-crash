import type {CarConfig,resolveCar} from './vehicles.ts'

// Skills are worth about the same seconds in every race, so they decide short ones. Distances in metres.
// Cars without a skill carry less gear. Percentages at factor 1, for races of `long` or more.
export const plainRules={top:1.5,power:8,turn:1,wear:15,long:4900,short:1470,factor:5.5}
// Grows as the race distance (lap length times laps) shrinks.
export function plainFactor(distance:number){
  const {long,short,factor}=plainRules
  return 1+(factor-1)*Math.max(0,(long-distance)/(long-short))
}
type Spec=ReturnType<typeof resolveCar>
export function plainSpec(spec:Spec,config:CarConfig,distance:number):Spec{
  if(config.skill)return spec
  const k=plainFactor(distance)/100
  return Object.freeze({...spec,top:spec.top*(1+plainRules.top*k),power:spec.power*(1+plainRules.power*k),turn:spec.turn*(1+plainRules.turn*k),
    equipment:{...spec.equipment,wearRate:spec.equipment.wearRate*(1-plainRules.wear/100)}})
}
