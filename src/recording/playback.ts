import {Race} from '../game/race.ts'
import type {RaceEvent} from '../game/events.ts'
import {countdown,lineFields,steps,units,type Car,type Recording} from './fields.ts'

// Walks along the lines of one value, a tick at a time.
function walk(knots:readonly number[],unit:number){
  let next=1,start=0,from=knots[0],span=knots[1],change=knots[2]
  return (tick:number)=>{
    while(tick>start+span && next+2<knots.length){
      start+=span
      from+=change
      next+=2
      span=knots[next]
      change=knots[next+1]
    }
    return (from+change*((tick-start)/span))/unit
  }
}

// A race that shows a recording instead of working anything out. Everything that reads a Race can read it,
// and it only uses arithmetic that every browser does alike.
export function playback(recording:Recording):Race{
  const {ticks,changes,fates,events}=recording
  const race=new Race(structuredClone(recording.config))
  const lines=recording.lines.map(car=>car.map((knots,i)=>walk(knots,units[i])))
  let change=0,fate=0,event=0
  race.step=()=>{
    if(race.tick>=ticks)return
    const heard=race.tick,tick=++race.tick
    race.cars.forEach((c,car)=>{
      lineFields.forEach((key,i)=>{c[key]=lines[car][i](tick)})
      for(const key of countdown)if(c[key])c[key]--
    })
    for(;changes[change]?.[0]===tick;change++){
      const [,car,field,value]=changes[change]
      Object.assign(race.cars[car],{[steps[field]]:value} as Partial<Car>)
    }
    for(;fates[fate]?.[0]===tick;fate++)race.fate=fates[fate][1]??undefined
    for(;events[event]?.tick===heard;event++){
      const {type,tick:at,...data}=events[event]
      race.events.emit(type as RaceEvent['type'],at,data as never)
    }
  }
  return race
}
