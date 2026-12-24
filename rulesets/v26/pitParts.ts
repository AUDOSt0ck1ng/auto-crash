import {parts,rollPart,turbo,motorTopPct} from './vehicles.ts'
import type {CarConfig,resolveCar} from './vehicles.ts'

// Every pit stop fits one random part on top of the others until the finish. AI never plans for it.
export const partShare=.5
// Percent, summed over the garage part and every pit part. turboTop is the turbo's own top speed.
export type Gear={top:number,turn:number,accel:number,boost:number,turboTop:number,penalty:number,wear:number}
export const gearLimits:Readonly<Gear>={top:35,turn:20,accel:150,boost:100,turboTop:20,penalty:20,wear:60}
export const gearFloor={wear:-40}
export type PitPart={name:string,effect:string}
type Spec=ReturnType<typeof resolveCar>
type Part=ReturnType<typeof rollPart>
type Fitted={gear:Gear,spec:Spec,stages?:{spec:Spec}[],pitParts:PitPart[]}

function combine(gear:Gear,index:number,part:Part,share:number):Gear{
  const {stat}=parts[index],next={...gear}
  const add=(key:keyof Gear,value:number)=>{next[key]=Math.min(gearLimits[key],next[key]+value*share)}
  add(stat,part.bonus)
  if(stat==='boost')add('turboTop',turbo.topPct)
  if(stat==='accel')add('top',motorTopPct)
  add('penalty',part.penalty)
  add('wear',Math.round((part.wearRate-1)*100))
  next.wear=Math.max(gearFloor.wear,next.wear)
  return next
}
export function startGear(config:CarConfig,part:Part){
  return combine({top:0,turn:0,accel:0,boost:0,turboTop:0,penalty:0,wear:0},config.part,part,1)
}
// Swaps one set of percentages for another, keeping growth and other bonuses on the spec.
function refit(spec:Spec,from:Gear,to:Gear):Spec{
  const ratio=(key:keyof Gear)=>(1+to[key]/100)/(1+from[key]/100)
  return Object.freeze({...spec,top:spec.top*ratio('top'),accel:spec.accel*ratio('accel'),power:spec.power*ratio('accel'),
    turn:spec.turn*ratio('turn')*(1-to.penalty/100)/(1-from.penalty/100),boost:1+to.boost/100,
    equipment:{...spec.equipment,wearRate:spec.equipment.wearRate*ratio('wear')}})
}
const labels:[keyof Gear,string][]=[['top','極速'],['turn','過彎'],['accel','加速'],['boost','出彎動力'],['turboTop','渦輪極速'],['penalty','過彎'],['wear','行駛胎耗']]
// What the part really changed, after the limits.
function describe(from:Gear,to:Gear){
  const texts=labels.flatMap(([key,label])=>{
    const change=(to[key]-from[key])*(key==='penalty'?-1:1)
    return change?[`${label} ${change>0?'+':'−'}${+Math.abs(change).toFixed(1)}%`]:[]
  })
  return texts.join(' · ')||'已達上限'
}
export function fitPart(c:Fitted,index:number,part:Part){
  const from=c.gear,to=combine(from,index,part,partShare)
  const stage=c.stages?.find(s=>s.spec===c.spec)
  c.gear=to
  for(const s of c.stages??[])s.spec=refit(s.spec,from,to)
  c.spec=stage?.spec??refit(c.spec,from,to)
  c.pitParts.push({name:part.name,effect:describe(from,to)})
}
// Seeded by race, car and stop, so a replay draws the same parts.
export function drawPart(seed:number,id:number,stop:number,model=''){
  let x=(seed^Math.imul(id+1,0x45d9f3b)^Math.imul(stop+1,0x2545f491))>>>0
  x=Math.imul(x^(x>>>16),0x7feb352d)
  x=Math.imul(x^(x>>>15),0x846ca68b)
  x=(x^(x>>>16))>>>0
  const index=x%parts.length
  return {index,part:rollPart(index,Math.imul(x,0x5bd1e995)>>>0,model)}
}
