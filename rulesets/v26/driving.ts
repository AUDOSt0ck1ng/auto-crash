import {random} from './race.ts'

// How a driver behaves, picked per car before the race. Each number runs from -1 to 1: 0 is the standard driver,
// more is bolder. The simulator only reads these four, so any mix of them is a strategy.
// corner: speed into bends. drift: how readily it slides. pass: how much traffic it puts up with, and in chaos how
// keen it is on rivals and pads. pit: how long it keeps worn tires.
export type Style=Readonly<{corner:number,drift:number,pass:number,pit:number}>
export type Driving='aggressive'|'safe'
const standard:Style={corner:0,drift:0,pass:0,pit:0}
export const drivings:Readonly<Record<Driving,Style>>={
  aggressive:{corner:.9,drift:1,pass:1,pit:.6},
  safe:{corner:-.6,drift:-1,pass:-1,pit:-1}
}
// What a full point changes.
export const styleRules={corner:.06,saving:.7,load:.15,traffic:.8,keen:.5,reserve:15,payback:.25} as const
// Records only hold the name. Left out, it is the standard driver.
export function styleOf(name?:Driving):Style{
  if(name===undefined)return standard
  if(typeof name!=='string'||!Object.hasOwn(drivings,name))throw new RangeError('Unknown driving strategy')
  return drivings[name]
}
// What a computer's car drives like, from a draw of its own: parts, grid and events stay as they were.
export function rollDriving(seed:number,id:number):Driving|undefined{
  const key=seed^0x44524956^Math.imul(id+1,0x9e3779b9)
  return ([undefined,'aggressive','safe'] as const)[Math.floor(random(Math.imul(key^(key>>>16),0x85ebca6b))()*3)]
}
