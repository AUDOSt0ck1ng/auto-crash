import {hz,type Race} from './race.ts'
import {stopSeconds} from '../../rulesets/v26/pit.ts'

// What the sign over a car in the pits says. No DOM here.
type Car=Race['cars'][number]
// share is how much of the stop is over, age the seconds since a stamp landed.
export type PitSign={kind:'in'|'free'|'stop'|'done',text:string,share:number,age:number}
export const stampSeconds=1.5

// Follows the cars from frame to frame: a car on its way out no longer knows when its stop ended or whether it
// had to wait. Jumping straight to that moment in a replay therefore shows no stamp.
export function pitSigns(){
  let shown:Race|undefined,tick=0
  let seen:{pit:string,free:boolean,done:number}[]=[]
  return (race:Race,c:Car):PitSign|undefined=>{
    if(race!==shown||race.tick<tick)seen=[]
    shown=race
    tick=race.tick
    const was=seen[c.id]??={pit:'',free:false,done:-Infinity}
    if(c.pit==='in')was.free=c.freeStop
    if(c.pit==='out' && (was.pit==='in'||was.pit==='stop'))was.done=tick
    was.pit=c.pit
    if(race.done||isFinite(c.time))return
    if(c.pit==='in'||c.pit==='stop' && was.free){
      return was.free?{kind:'free',text:'綠色通道 免等！',share:0,age:0}:{kind:'in',text:'進站！',share:0,age:0}
    }
    if(c.pit==='stop'){
      return {kind:'stop',text:`${c.model==='duck'?'補氣中':'補給中'} ${(c.pitLeft/hz).toFixed(1)}`,share:1-c.pitLeft/(stopSeconds(c.model)*hz),age:0}
    }
    const age=(tick-was.done)/hz,part=c.pitParts?.at(-1)
    if(age<stampSeconds && part)return {kind:'done',text:was.free?`秒補！抽到 ${part.name}`:`抽到 ${part.name}！`,share:1,age}
  }
}
