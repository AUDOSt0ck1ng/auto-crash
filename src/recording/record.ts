import {Race,type RaceConfig} from '../game/race.ts'
import type {RaceEvent} from '../game/events.ts'
import {countdown,eventNames,lineFields,smooth,steps,units,type Recording} from './fields.ts'

// Without the minus zero that JSON would drop.
const round=(value:number)=>Math.round(value)+0
// Follows one value and keeps the fewest straight lines that stay within `error` of it at every tick.
function follow(first:number,error:number,unit:number){
  const knots=[round(first*unit)]
  // The last knot, the value of the last tick, and the slopes that still pass close to every tick since the knot.
  let at=0,from=knots[0],last=first,low=-Infinity,high=Infinity,level=true
  // Rounding to units costs up to a quarter of the error.
  const slack=error*.75
  function knot(tick:number,value:number){
    knots.push(tick-at,value-from)
    at=tick
    from=value
    low=-Infinity
    high=Infinity
  }
  function close(tick:number){
    if(tick<=at)return
    const span=tick-at,slope=Math.min(high,Math.max(low,(last-from/unit)/span))
    knot(tick,round((from/unit+slope*span)*unit))
  }
  function widen(tick:number,value:number){
    const span=tick-at,start=from/unit
    return [Math.max(low,(value-slack-start)/span),Math.min(high,(value+slack-start)/span)]
  }
  return {
    knots,
    add(tick:number,value:number){
      const still=value===last
      let [l,h]=still===level?widen(tick,value):[1,0]
      if(l>h){
        close(tick-1)
        ;[l,h]=widen(tick,value)
      }
      low=l
      high=h
      last=value
      // Coming to rest puts a knot right on the value, so a full charge reads as full.
      if(still && !level)knot(tick,round(value*unit))
      level=still
    },
    end(tick:number){close(tick)}
  }
}

// Runs the whole race and keeps what the screens need to show it again.
export function record(config:RaceConfig):Recording{
  const race=new Race(structuredClone(config)),events:RaceEvent[]=[]
  for(const name of eventNames)race.events.on(name,event=>events.push(event))
  const lines=race.cars.map(c=>lineFields.map((key,i)=>follow(c[key],smooth[key],units[i])))
  const before=race.cars.map(c=>steps.map(key=>key==='pitParts'?0:c[key]))
  const changes:Recording['changes']=[],fates:Recording['fates']=[]
  let fate=''
  while(!race.done){
    race.step()
    const {tick}=race
    race.cars.forEach((c,car)=>{
      lineFields.forEach((key,i)=>lines[car][i].add(tick,c[key]))
      const old=before[car]
      steps.forEach((key,i)=>{
        // Parts are only ever added, so their number tells whether they changed.
        const value=key==='pitParts'?c.pitParts.length:c[key],was=old[i]
        if(value!==(i<countdown.length?Math.max(0,was as number-1):was))changes.push([tick,car,i,key==='pitParts'?structuredClone(c.pitParts):value])
        old[i]=value
      })
    })
    const f=race.fate,now=f?[f.index,f.id,f.carId,f.verdict,f.at,f.lanes.length,f.boards.length].join():''
    if(now!==fate)fates.push([tick,f?structuredClone(f):null])
    fate=now
  }
  for(const car of lines)for(const line of car)line.end(race.tick)
  return {format:1,config:structuredClone(config),ticks:race.tick,lines:lines.map(car=>car.map(line=>line.knots)),changes,fates,events}
}
