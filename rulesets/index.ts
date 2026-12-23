import * as v26 from './v26/rules.ts'

// Everything a replay needs from one ruleset: its Race and the rules the HUD reads.
export type Simulator=typeof v26
export const latest=v26.ruleset
// Only this explicitly named, unreleased version may change without a freeze.
export const development:number|undefined=26

// Every ruleset a record may name, mapped to its frozen folder. Older folders are loaded only
// when a race of that ruleset is replayed.
// TypeScript sees each folder's classes as distinct types, because each declares its own private
// fields. The game reads every ruleset through the newest one's types, and rulesets.test.mjs
// checks that every folder exports what the game reads.
const frozen=(load:()=>Promise<unknown>)=>()=>load() as Promise<Simulator>
const loaders:Record<number,()=>Promise<Simulator>>={
  13:frozen(()=>import('./v13/rules.ts')),
  14:frozen(()=>import('./v14/rules.ts')),
  15:frozen(()=>import('./v15/rules.ts')),
  16:frozen(()=>import('./v16/rules.ts')),
  17:frozen(()=>import('./v17/rules.ts')),
  18:frozen(()=>import('./v18/rules.ts')),
  19:frozen(()=>import('./v19/rules.ts')),
  20:frozen(()=>import('./v20/rules.ts')),
  21:frozen(()=>import('./v21/rules.ts')),
  22:frozen(()=>import('./v22/rules.ts')),
  23:frozen(()=>import('./v23/rules.ts')),
  24:frozen(()=>import('./v24/rules.ts')),
  25:frozen(()=>import('./v25/rules.ts')),
  26:async()=>v26
}

export const supported=Object.keys(loaders).map(Number)
export const isSupported=(version:unknown)=>typeof version==='number' && Object.hasOwn(loaders,version)

// The simulator of the race on screen. The HUD reads rules from it, so a replay shows the
// values of its own ruleset. Live binding: importers see each change.
export let active:Simulator=v26
export const newest:Simulator=v26
export function use(sim:Simulator){active=sim}

export function simulator(version:number):Promise<Simulator>{
  if(!isSupported(version))return Promise.reject(new RangeError(`規則版本 ${version} 無法重播`))
  return loaders[version]()
}
