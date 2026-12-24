import type {Race,RaceConfig} from '../game/race.ts'
import type {Fate} from '../game/chaos.ts'
import type {RaceEvent,RaceEventName} from '../game/events.ts'

// What a recording keeps of each car. tests/recording.test.mjs checks that every field of a car is listed here or
// is one the screens never read.
export type Car=Race['cars'][number]
export type Field=keyof Car&string

// Values that change all the time, kept as straight lines. The number is how far a line may be off at any tick.
export const smooth={d:.005,x:.005,v:.02,vx:.02,sideSpeed:.02,acceleration:.05,target:.05,demand:.05,capacity:.05,
  tire:.05,temperature:.05,energy:.05,draft:.005,slip:.005,gust:.005} as const satisfies Partial<Record<Field,number>>
export const lineFields=Object.keys(smooth) as (keyof typeof smooth)[]
// Lines are stored in whole units, so round values such as a full charge come back exactly.
export const units=lineFields.map(key=>Math.round(2/smooth[key]))

// Ticks left of something. They run down by themselves: only what differs from that is kept.
export const countdown=['boostLeft','spin','recovery','impact','charge','dashLeft','pitLeft','knock','air','rocket'] as const satisfies readonly Field[]
// Everything else on screen, kept to the tick.
export const exact=['time','growth','size','boost','curve','drifting','skidding','braking','earlyBrake','rearImpact','hits','walls','wallTick','airHits',
  'misses','missTick','leakTick','leaking','dashCount','warpHits','warpUses','warpBonus','jumpCount','nextWarpLap','jumpTick','jumpSeconds',
  'entryD','entryX','exitD','exitX','pit','pitting','pits','pitParts','toss','tossSide','knockTicks','hitBy','wild','lunge','prey','flat',
  'airTicks','chain','held','retired','freeStop'] as const satisfies readonly Field[]
export const steps:readonly Field[]=[...countdown,...exact]
// Settled by the config. A part from the pits also changes spec, but the screens read only what stays the same.
export const fixed=['box','edge','stages','model','part','id','dash','duckDash','dashRegen','warp','startTick','spec','gear'] as const satisfies readonly Field[]

const names:Record<RaceEventName,true>={OnRaceStart:true,OnCollision:true,OnMiss:true,OnOvertake:true,OnSkillCharge:true,OnSkillActivate:true,
  OnSkillEnd:true,OnEnterSlipstream:true,OnFinalLap:true,OnPitEnter:true,OnPitPart:true,OnPitExit:true,OnRush:true,OnDash:true,OnLaunch:true,
  OnDice:true,OnFate:true,OnVerdict:true,OnSwap:true,OnSpikes:true,OnSpring:true,OnLand:true}
export const eventNames=Object.keys(names) as RaceEventName[]

export type Recording={
  format:1,config:RaceConfig,ticks:number,
  // Per car and line field: the first value, then pairs of ticks passed and change in value, in units.
  lines:number[][][],
  // Tick, car, index into `steps`, new value.
  changes:[number,number,number,unknown][],
  fates:[number,Fate|null][],
  events:RaceEvent[]
}
