import {random,equipmentSeed,ruleset,type RaceConfig} from './race.ts'
import {models,parts,type CarConfig} from './vehicles.ts'

// Teams, points and settings of a chaos race. Cars 0-3 are the player's team, 4-7 the rivals.
export const chaosCars=8,chaosLaps=10
export const chaosPoints=[10,8,6,5,4,3,2,1]
// Seconds the rest of the field has to finish once the first car is home. Later cars score nothing.
export const finishWindow=15
export type Team=0|1

export function teamOf(id:number):Team{return id<chaosCars/2?0:1}
// Cars that finished inside the window, first home first. Takes a race's cars or a record's results.
export function finishers(cars:readonly {id:number,time:number}[]):number[]{
  const first=Math.min(...cars.map(c=>c.time))
  if(!Number.isFinite(first))return []
  return cars.filter(c=>c.time<=first+finishWindow).sort((a,b)=>a.time-b.time).map(c=>c.id)
}
export function teamScore(ids:readonly number[]):[number,number]{
  const score:[number,number]=[0,0]
  ids.forEach((id,place)=>{score[teamOf(id)]+=chaosPoints[place]})
  return score
}
// The team of the first car home wins a tie.
export function winningTeam(ids:readonly number[]):Team{
  const [mine,theirs]=teamScore(ids)
  return mine===theirs?teamOf(ids[0]):mine>theirs?0:1
}
export function chaosConfig(seed:number,laps:number,player:{model:CarConfig['model'],part:number}):RaceConfig{
  const rng=random((seed^0x43484153)>>>0),ids=Object.keys(models) as CarConfig['model'][]
  const pick=(count:number)=>Math.floor(rng()*count)
  return {version:ruleset,mode:'chaos',grid:Array.from({length:chaosCars},(_,id)=>id),laps,seed,
    cars:Array.from({length:chaosCars},(_,id)=>({...id?{model:ids[pick(ids.length)],part:pick(parts.length)}:player,
      tuning:{},partSeed:equipmentSeed(seed,id)}))}
}
export function checkChaos(config:RaceConfig){
  if(config.cars.length!==chaosCars)throw new RangeError('Chaos races need eight cars')
  if(config.track!==undefined)throw new RangeError('Chaos races only run in the forest')
  if(config.cars.some(c=>c.skill))throw new RangeError('Racing skills are not allowed in chaos races')
}
