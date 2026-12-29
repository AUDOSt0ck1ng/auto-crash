import type {Course,PitLane} from './course.ts'
import {tireFactors} from './tires.ts'
import {styleRules} from './driving.ts'

// Speeds in m/s, distances in metres, tire in percent.
// Pumping a duck back up takes longer than changing tires.
export const pitRules={seconds:3,duckSeconds:5,limit:15,decide:90,reserve:20,blend:16,release:25}

function ease(t:number){
  t=Math.max(0,Math.min(1,t))
  return t*t*(3-2*t)
}
// Lateral path: from the race lane to the driving line, aside into the box and back.
export function pitLine(s:number,box:number,from:number,pit:PitLane){
  const {blend}=pitRules
  const side=ease(1-Math.abs(s-box)/blend)
  const edge=s<box?from:pit.lane-pit.join
  const out=ease(1-Math.min(s,pit.metres-s)/blend)
  return pit.drive+(pit.box-pit.drive)*side+(edge-pit.drive)*out
}
// Seconds lost to worn rubber over a distance. Bends are slower in proportion to the tire's turn
// factor. Worn grip also delays every return to top speed and ends in slides.
export function wornSeconds(tire:number,perMetre:number,distance:number,bends:number){
  const steps=12
  let seconds=0
  for(let i=0;i<steps;i++){
    const f=tireFactors(Math.max(0,tire-perMetre*distance*(i+.5)/steps))
    seconds+=distance/steps*(bends/22*(1/f.turn-1)+(1-bends)/35*(1-f.grip)*.35)
  }
  return seconds
}
export function stopSeconds(model:string){return model==='duck'?pitRules.duckSeconds:pitRules.seconds}
export function pitSeconds(pit:PitLane,stop=pitRules.seconds){
  return stop+pit.metres*(1/pitRules.limit-1/33)+1.5
}
// Stop when the rubber will not last to the next chance (or the finish) and new tires repay the time.
// control is the share of speed a leaking duck keeps: it may also stop early for air. The random part is never counted.
// style is the driver's: above 0 it keeps worn tires longer, below 0 it changes them sooner.
export function shouldPit(tire:number,perMetre:number,left:number,course:Course,stop=pitRules.seconds,control=1,style=0){
  if(!course.pit)return false
  const last=left<=course.length
  if(control===1 && tire-perMetre*Math.min(left,course.length)>=(last?0:pitRules.reserve-styleRules.reserve*style))return false
  const air=left*(course.bends/22+(1-course.bends)/35)*(1/control-1)
  return wornSeconds(tire,perMetre,left,course.bends)-wornSeconds(100,perMetre,left,course.bends)+air>pitSeconds(course.pit,stop)*(1+styleRules.payback*style)
}
