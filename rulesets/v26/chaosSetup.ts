import {random,equipmentSeed,ruleset,type RaceConfig} from './race.ts'
import {models,parts,type CarConfig} from './vehicles.ts'
import {chaosDefaults,checkTuning} from './chaosTuning.ts'
import type {TrackId} from './courses.ts'

// Teams, points and settings of a chaos race. Cars 0-3 are the player's team, 4-7 the rivals.
export const chaosCars=8
export type Team=0|1
// The circuits open to chaos races: their usual lap count, and roughly how long a lap takes the leader. Their pads are in
// pads.ts.
export const chaosTracks={forest:{laps:10,seconds:15},'industrial-a':{laps:3,seconds:52}} as const satisfies Partial<Record<TrackId|'forest',{laps:number,seconds:number}>>
export type ChaosTrack=keyof typeof chaosTracks
export const isChaosTrack=(track:string):track is ChaosTrack=>Object.hasOwn(chaosTracks,track)
// Where a chaos race runs when this circuit is chosen: the forest, unless the circuit is open to it.
export const chaosTrack=(track:string|undefined):ChaosTrack=>track!==undefined&&isChaosTrack(track)?track:'forest'
// Roughly how often the die is rolled in a race. None is rolled on the last lap.
export function rollCount(laps:number,every:number,track:ChaosTrack='forest'){return Math.floor((laps-1)*chaosTracks[track].seconds/every)}

export function teamOf(id:number):Team{return id<chaosCars/2?0:1}
// Cars that finished inside the window in seconds after the first, first home first. Later cars score nothing.
// Takes a race's cars or a record's results.
export function finishers(cars:readonly {id:number,time:number}[],window=chaosDefaults.window):number[]{
  const first=Math.min(...cars.map(c=>c.time))
  if(!Number.isFinite(first))return []
  return cars.filter(c=>c.time<=first+window).sort((a,b)=>a.time-b.time).map(c=>c.id)
}
export function teamScore(ids:readonly number[],points=chaosDefaults.points):[number,number]{
  const score:[number,number]=[0,0]
  ids.forEach((id,place)=>{score[teamOf(id)]+=points[place]})
  return score
}
// The team of the first car home wins a tie.
export function winningTeam(ids:readonly number[],points=chaosDefaults.points):Team{
  const [mine,theirs]=teamScore(ids,points)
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
  checkTuning(config.chaos)
  if(config.cars.length!==chaosCars)throw new RangeError('Chaos races need eight cars')
  if(config.track!==undefined && !isChaosTrack(config.track))throw new RangeError('This circuit is not open to chaos races')
  if(config.cars.some(c=>c.skill))throw new RangeError('Racing skills are not allowed in chaos races')
}
