import {models,resolveCar,turbo,type CarConfig} from '../game/vehicles.ts'
import type {RaceConfig} from '../game/race.ts'
import {formatLoss} from './looks.ts'

// How a part changes the car, for the garage. Every "after" number comes from the ruleset's
// resolveCar, so the screen never works out stats on its own.
type Spec=ReturnType<typeof resolveCar>
type Base=typeof models[CarConfig['model']]
export type Change='better'|'worse'|'same'
export type Row={key:string,label:string,before:number,after:number,pct:number,change:Change,
  // The number without the part, both numbers, and all of it in one line.
  base:string,span:string,text:string}

const trim=(digits:number)=>(value:number)=>String(Number(value.toFixed(digits)))
const kmh=(value:number)=>(value*3.6).toFixed(1)
const share=new Intl.NumberFormat('zh-TW',{style:'percent',maximumFractionDigits:0}).format
// lower: smaller numbers help the car.
type Stat={key:string,label:string,lower?:boolean,format:(value:number)=>string,base:(model:Base)=>number,after:(spec:Spec)=>number}
// The turbo only works for a few seconds out of a bend, so it gets rows of its own instead of changing the steady stats.
const turboStats:Stat[]=[
  {key:'boostPower',label:'出彎動力',format:trim(2),base:m=>m.power,after:s=>s.power*s.boost},
  {key:'boostTop',label:'直道極速',format:kmh,base:m=>m.top,after:s=>s.top*(1+turbo.topPct/100)}
]
const stats:Stat[]=[
  {key:'top',label:'極速',format:kmh,base:m=>m.top,after:s=>s.top},
  {key:'power',label:'加速/馬力',format:trim(2),base:m=>m.power,after:s=>s.power},
  {key:'turn',label:'彎速',format:kmh,base:m=>m.turn,after:s=>s.turn},
  {key:'brake',label:'煞車',format:trim(2),base:m=>m.brake,after:s=>s.brake},
  {key:'lanePenalty',label:'變道損失',lower:true,format:formatLoss,base:m=>m.lanePenalty,after:s=>s.lanePenalty},
  {key:'sideLoss',label:'側擦損失',lower:true,format:formatLoss,base:m=>m.sideLoss,after:s=>s.sideLoss},
  {key:'wear',label:'胎耗',lower:true,format:share,base:()=>1,after:s=>s.equipment.wearRate}
]
export function compareCar(car:CarConfig):Row[]{
  const spec=resolveCar(car),model=models[car.model]
  return [...spec.boost>1?turboStats:[],...stats].map(({key,label,lower,format,base,after})=>{
    const before=base(model),now=after(spec)
    const pct=before?Math.round((now/before-1)*1000)/10:0
    const change:Change=pct===0?'same':(pct>0)!==Boolean(lower)?'better':'worse'
    const sign=pct>0?'+':pct<0?'−':'±'
    const span=`${format(before)} → ${format(now)}`
    return {key,label,before,after:now,pct,change,base:format(before),span,text:`${span}（${sign}${Math.abs(pct)}%）`}
  })
}
// Cars without a skill get a bonus in racing (skillBalance.ts); it is noted, not added to the numbers.
export function noSkillBonus(config:RaceConfig){
  return config.mode!=='chaos' && !config.cars[0].skill
}
// Always seven numbers, so the panel keeps its height. fitted tells whether they show the part or the bare car.
// The turbo leaves top speed and power alone, so its two rows take their places.
export function statsHtml(rows:readonly Row[],fitted:boolean,noSkill:boolean){
  const boosted=fitted && rows.some(row=>row.key==='boostPower')
  const swap:Record<string,string>=boosted?{top:'boostTop',power:'boostPower'}:{}
  const list=stats.map(({key})=>rows.find(row=>row.key===(swap[key]??key))!)
  return `<small class="statsHead"><span>${fitted?'裝上零件後':'車輛數據'}</span>${boosted?`<span>出彎後 ${turbo.seconds} 秒</span>`:''}${fitted && noSkill?'<span class="noSkill">無技能加成</span>':''}</small>`+
    list.map(({label,change,pct,base,span})=>`<div class="${fitted?change:'same'}"><small>${label}${fitted && pct?`<i>${pct>0?'+':'−'}${Math.abs(pct)}%</i>`:''}</small><span>${fitted && pct?span:base}</span></div>`).join('')
}
