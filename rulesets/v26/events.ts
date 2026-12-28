import type {CarConfig} from './vehicles.ts'
import type {FateId} from './chaosTuning.ts'

type Skill = {carId:number, skill:NonNullable<CarConfig['skill']>}
type Payloads = {
  OnRaceStart: {seed:number}
  OnCollision: {carId:number, otherId:number, kind:'rear'|'side'}
  OnMiss: {carId:number,otherId:number}
  OnOvertake: {carId:number, otherId:number}
  OnSkillCharge: Skill
  OnSkillActivate: Skill
  OnSkillEnd: Skill & {reason:'completed'|'interrupted'|'cancelled'|'curve'|'finish'}
  OnEnterSlipstream: {carId:number}
  OnFinalLap: {carId:number}
  OnPitEnter: {carId:number}
  // The part drawn at this stop, by name.
  OnPitPart: {carId:number,part:string}
  OnPitExit: {carId:number}
  // Chaos: thrown by a spring, and coming down, on another car if there is one below.
  OnRush: {carId:number}
  // otherId is the rival it aims at. Without one it only gains ground.
  OnDash: {carId:number,otherId?:number}
  OnLaunch: {carId:number,byId?:number}
  // Chaos: the die is rolled, its event named, and what comes of it.
  OnDice: {face:number,fate:FateId}
  OnFate: {fate:FateId,carId?:number}
  OnVerdict: {carId:number,upheld:boolean}
  OnSwap: {}
  OnSpikes: {carId:number}
  OnSpring: {carId:number}
  OnLand: {carId:number,otherId?:number}
}
export type RaceEventName = keyof Payloads
export type RaceEvent<K extends RaceEventName = RaceEventName> = {
  [P in K]: Readonly<{type:P,tick:number} & Payloads[P]>
}[K]

// One dispatcher per race. Events are synchronous and contain no mutable car references.
export class RaceEvents {
  private listeners=new Map<RaceEventName,Set<(event:RaceEvent)=>void>>()
  on<K extends RaceEventName>(type:K,listener:(event:RaceEvent<K>)=>void){
    let set=this.listeners.get(type)
    if(!set)this.listeners.set(type,set=new Set())
    const wrapped=(event:RaceEvent)=>listener(event as unknown as RaceEvent<K>)
    set.add(wrapped)
    return ()=>set.delete(wrapped)
  }
  has(type:RaceEventName){return !!this.listeners.get(type)?.size}
  emit<K extends RaceEventName>(type:K,tick:number,data:Payloads[K]){
    const set=this.listeners.get(type)
    if(!set?.size)return
    const event=Object.freeze({type,tick,...data}) as RaceEvent
    for(const listener of [...set])listener(event)
  }
}
