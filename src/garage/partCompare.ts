import {models,resolveCar,type CarConfig} from '../game/vehicles.ts'
import type {RaceConfig} from '../game/race.ts'
import {formatLoss} from './looks.ts'

// How a part changes the car, for the garage. Every "after" number comes from the ruleset's
// resolveCar, so the screen never works out stats on its own.
type Spec=ReturnType<typeof resolveCar>
type Base=typeof models[CarConfig['model']]
export type Change='better'|'worse'|'same'
export type Row={key:string,label:string,before:number,after:number,pct:number,change:Change,text:string}

const trim=(digits:number)=>(value:number)=>String(Number(value.toFixed(digits)))
const kmh=(value:number)=>(value*3.6).toFixed(1)
const share=new Intl.NumberFormat('zh-TW',{style:'percent',maximumFractionDigits:0}).format
// lower: smaller numbers help the car.
const stats:{key:string,label:string,lower?:boolean,format:(value:number)=>string,base:(model:Base)=>number,after:(spec:Spec)=>number}[]=[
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
  return stats.map(({key,label,lower,format,base,after})=>{
    const before=base(model),now=after(spec)
    const pct=before?Math.round((now/before-1)*1000)/10:0
    const change:Change=pct===0?'same':(pct>0)!==Boolean(lower)?'better':'worse'
    const sign=pct>0?'+':pct<0?'−':'±'
    return {key,label,before,after:now,pct,change,text:`${format(before)} → ${format(now)}（${sign}${Math.abs(pct)}%）`}
  })
}
// Cars without a skill get a bonus in racing (skillBalance.ts); it is noted, not added to the numbers.
export function noSkillBonus(config:RaceConfig){
  return config.mode!=='chaos' && !config.cars[0].skill
}
export function comparisonHtml(rows:readonly Row[],noSkill:boolean){
  return `<small class="compareTitle">裝上零件後${noSkill?'<span class="noSkill">無技能加成</span>':''}</small>`+
    rows.map(row=>`<div><small>${row.label}</small><span class="${row.change}">${row.text}</span></div>`).join('')
}
