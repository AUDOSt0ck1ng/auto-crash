import {hz,type Race} from './race.ts'
import {active as rules} from '../../rulesets/index.ts'

type Car=Race['cars'][number]
const seconds=(ticks:number)=>(Math.ceil(ticks*10/hz)/10).toFixed(1)+'s'
const percent=(value:number)=>Math.round(value*100)+'%'

export function liveStatus(c:Car,race:Race){
  const tags:{text:string,tone:string}[]=[]
  function add(text:string,tone='normal'){tags.push({text,tone})}
  if(isFinite(c.time)){
    add('完賽')
    return tags
  }
  if(race.tick<=c.startTick){
    add('等待起跑')
    return tags
  }
  if(c.pit)add(c.pit==='stop'?'補胎中 '+seconds(c.pitLeft):c.pit==='in'?'進站':'出站','gain')
  else if(c.pitting)add('準備進站','gain')
  if(c.freeStop)add('進站免等','gain')
  for(const part of c.pitParts??[])add('加裝 '+part.name+' · '+part.effect,'model')
  add(c.curve?'過彎':'直線')
  if(Math.abs(c.vx)>.5)add(c.vx<0?'往內線':'往外線')
  if(c.model==='growth')add('成長 '+percent(c.growth),'model')
  if(c.spec.awd)add('四輪驅動','model')
  if(c.draft>0)add('尾流 '+percent(c.draft),'gain')
  if(c.boost)add('渦輪增壓 '+seconds(race.version<18?hz-(race.tick-1)%hz:c.boostLeft+1),'gain')
  if(c.dashLeft)add('衝刺 '+seconds(c.dashLeft),'gain')
  if(c.charge)add('瞬移蓄力 '+seconds(c.charge),'skill')
  if(c.jumpTick>=0 && race.tick-c.jumpTick<.85*hz)add('瞬移出場','skill')
  if(rules.skillLocked(c,race) && !c.dashLeft && !c.charge)add('技能封鎖','skill')
  if(c.earlyBrake)add('提前煞車','warn')
  else if(c.braking)add('煞車','warn')
  if(c.drifting)add('漂移','warn')
  if(c.demand>c.capacity && c.capacity>0)add('抓地力超載','warn')
  if(c.spin)add('失控旋轉 '+seconds(c.spin),'bad')
  else if(c.skidding)add('打滑','bad')
  if(c.recovery)add('恢復中 '+seconds(c.recovery),'warn')
  if(c.impact)add((c.rearImpact?'追撞 ':'側撞 ')+seconds(c.impact),'bad')
  if(race.tick-c.wallTick<hz/2)add('撞牆','bad')
  if(!c.tire)add('胎量耗盡','bad')
  if(c.model==='duck'){
    const power=rules.duckPowerPct(c,race)
    if(power)add('氣飽飽 · 動力 +'+power+'%','gain')
    add('尺寸 '+percent(c.size),'model')
    add('閃避率 '+percent(1-c.size)+' · 已閃避 '+c.misses+' 次','model')
    if(race.tick-c.missTick<.7*hz)add('閃避','gain')
    const limit=rules.nextLeak(c.hits-(c.airHits??0),race.cars.length)
    if(limit)add('再撞 '+(limit-c.hits+(c.airHits??0))+' 次漏氣','model')
    else if(c.size<1)add('漏氣已達上限','model')
    if(c.size<1)add('漏氣減速 '+percent(1-rules.controlFactor(c.size,race.leakStep)),'bad')
    if(c.gust)add('氣流擾動 · 加速 −'+percent(c.gust),'bad')
  }
  return tags
}
