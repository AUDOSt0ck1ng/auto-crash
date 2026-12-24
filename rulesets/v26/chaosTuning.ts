// What a player may change about a chaos race. A race's config only holds the settings that differ from these
// defaults, and a replay uses them again. Numbers that keep the field from locking up stay in bumper.ts.
type Limit=Readonly<{value:number,min:number,max:number,step:number}>
export const chaosLimits={
  // Seconds before cars hit each other, how hard they do, how much weight counts, and how long a hit car
  // slides out of control and then spins.
  calm:{value:3,min:0,max:10,step:.5},
  force:{value:1,min:.5,max:1.5,step:.05},
  weight:{value:2,min:0,max:3,step:.25},
  daze:{value:.7,min:.3,max:1.5,step:.1},
  spin:{value:.5,min:0,max:1.5,step:.1},
  // How many pads, how many seconds a rush lasts, its speed in km/h, and how far it slides out in a bend.
  pads:{value:3,min:0,max:3,step:1},
  rush:{value:1.5,min:.5,max:2.5,step:.1},
  speed:{value:200,min:150,max:230,step:5},
  slide:{value:1,min:.5,max:1.5,step:.05},
  // The farthest a car is blasted back in metres, and how often it may bounce on after landing on others.
  flight:{value:60,min:15,max:60,step:5},
  chain:{value:3,min:0,max:3,step:1},
  // How keen drivers are on ramming rivals and on taking pads.
  hunt:{value:1,min:0,max:2,step:.1},
  want:{value:1,min:0,max:2,step:.1},
  // Seconds to finish once the first car is home.
  window:{value:15,min:5,max:30,step:1}
} as const satisfies Record<string,Limit>
export type ChaosNumber=keyof typeof chaosLimits
export type ChaosTuning=Record<ChaosNumber,number>&{blastMates:boolean,points:readonly number[]}
export const mostPoints=20
const numbers=Object.keys(chaosLimits) as ChaosNumber[]
export const chaosDefaults:ChaosTuning={
  ...Object.fromEntries(numbers.map(key=>[key,chaosLimits[key].value])) as Record<ChaosNumber,number>,
  // Whether a rush blasts teammates too instead of pushing them aside.
  blastMates:false,
  points:[10,8,6,5,4,3,2,1]
}
function valid(key:string,value:unknown){
  if(key==='blastMates')return typeof value==='boolean'
  if(key==='points')return Array.isArray(value) && value.length===chaosDefaults.points.length &&
    value.every(p=>Number.isInteger(p) && p>=0 && p<=mostPoints)
  if(!Object.hasOwn(chaosLimits,key))return false
  const {min,max,step}:Limit=chaosLimits[key as ChaosNumber]
  return typeof value==='number' && value>=min && value<=max && (step<1||Number.isInteger(value))
}
export function checkTuning(tuning:unknown){
  if(tuning===undefined)return
  if(!tuning || typeof tuning!=='object' || Array.isArray(tuning))throw new RangeError('Invalid chaos settings')
  for(const [key,value] of Object.entries(tuning))if(!valid(key,value))throw new RangeError(`Invalid chaos setting: ${key}`)
}
export function fullTuning(tuning?:Partial<ChaosTuning>):ChaosTuning{return {...chaosDefaults,...tuning}}
// The settings that differ from the defaults, or undefined when none do.
export function changedTuning(tuning:ChaosTuning):Partial<ChaosTuning>|undefined{
  const changed=Object.entries(tuning).filter(([key,value])=>String(value)!==String(chaosDefaults[key as keyof ChaosTuning]))
  return changed.length?Object.fromEntries(changed):undefined
}
