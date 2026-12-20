export const parts = [
  {name:'火箭引擎', stat:'top', label:'極速', min:15,max:25},
  {name:'彈簧輪胎', stat:'turn', label:'過彎', min:24,max:36},
  {name:'超級馬達', stat:'accel', label:'加速', min:30,max:50},
  {name:'香蕉皮輪胎', stat:'top', label:'極速', min:30,max:50, penalty:true},
  {name:'渦輪增壓', stat:'boost', label:'每 5 秒提速', min:24,max:36}
] as const
const grades=['普通','優良','稀有','史詩','傳說']
// Mix nearby seeds before sampling so each car and stat has its own stream.
function sample(seed:number){
  let x=Math.imul(seed^(seed>>>16),0x7feb352d)
  x=Math.imul(x^(x>>>15),0x846ca68b)
  return ((x^(x>>>16))>>>0)/2**32
}
export function rollPart(index:number,seed:number){
  const p=parts[index]
  if(!Number.isInteger(index)||!p)throw new RangeError('Unknown part')
  const key=seed^Math.imul(index+1,0x9e3779b9)
  const chance=sample(key)
  const tier=[.25,.65,.85,.97,1].findIndex(limit=>chance<limit)
  const span=p.max-p.min
  const bounds=[0,.3,.6,.8,1].map(f=>Math.round(span*f))
  const low=bounds[tier],high=bounds[tier+1]??span+1
  const bonus=p.min+low+Math.floor(sample(key^0x351de421)*(high-low))
  const penalty='penalty' in p ? 35-Math.floor(sample(key^0x615fce31)*11) : 0
  const score=((bonus-p.min)/span+(35-penalty)/10)/2
  const grade=penalty?[.3,.6,.8,1,2].findIndex(limit=>score<limit):tier
  const effect=p.label+' +'+bonus+'%'+(penalty?' · 過彎 −'+penalty+'%':p.stat==='boost'?' 持續 1 秒':'')
  return {name:p.name,quality:grades[grade],grade,effect,bonus,penalty,
    top:1,turn:1-penalty/100,accel:1,boost:1,[p.stat]:1+bonus/100}
}
// Only these choices travel over the wire. The ruleset owns all coefficients.
type Tuning = Partial<Record<'engine'|'grip'|'handling'|'protection',number>>
export type CarConfig = {model:keyof typeof models, tuning:Tuning, part:number,partSeed?:number,skill?:'warp'|'dash'}

// Rulesets before 17 accelerate at accel. From 17 on, acceleration is power/mass.
const standard={
  top:39, turn:22, accel:12, brake:25, lateralSpeed:5.6,
  lanePenalty:.02, rearLoss:.12, sideLoss:.04, power:12, mass:1, awd:false
}
export const models={
  standard:{...standard,name:'標準型'},
  // Deflating sheds mass down to half of the base at the smallest size.
  duck:{...standard,name:'橡皮鴨',rearLoss:0,sideLoss:0},
  agile:{...standard,name:'靈活型',top:36,turn:24,lateralSpeed:6.2,lanePenalty:.015,rearLoss:.15,sideLoss:.05,power:10.5,mass:.85},
  // All-wheel drive never drifts, skids or spins.
  jeep:{...standard,name:'越野吉普',power:16.5,turn:23,lateralSpeed:5,mass:1.5,awd:true}
}
// The model each car borrows its body from until it gets its own.
export const looks={standard:'standard',duck:'duck',agile:'agile',jeep:'standard'} as const
export const tuningRules={budget:4,limit:2}
export function resolveCar(config:CarConfig){
  const {model,tuning,part}=config
  if(typeof model!=='string'||!Object.hasOwn(models,model))throw new RangeError('Unknown car model')
  if(!Number.isInteger(part)||!parts[part])throw new RangeError('Unknown part')
  if(!tuning||typeof tuning!=='object'||Array.isArray(tuning))throw new TypeError('Invalid tuning')
  let spent=0
  for(const [key,value] of Object.entries(tuning)){
    if(!['engine','grip','handling','protection'].includes(key)||
      !Number.isInteger(value)||value<0||value>tuningRules.limit)throw new RangeError('Invalid tuning points')
    spent+=value
  }
  if(spent>tuningRules.budget)throw new RangeError('Tuning budget exceeded')
  const {engine=0,grip=0,handling=0,protection=0}=tuning
  const base=models[model], p=rollPart(part,config.partSeed??0)
  return Object.freeze({
    equipment:p,
    top:base.top*(1+.02*engine)*p.top,
    accel:base.accel*(1+.03*engine)*p.accel,
    power:base.power*(1+.03*engine)*p.accel,
    turn:base.turn*(1+.02*grip)*p.turn,
    brake:base.brake*(1+.03*grip),
    lateralSpeed:base.lateralSpeed*(1+.04*handling),
    lanePenalty:base.lanePenalty*(1-.1*handling),
    rearLoss:base.rearLoss*(1-.1*protection),
    sideLoss:base.sideLoss*(1-.1*protection),
    mass:base.mass,awd:base.awd,
    boost:p.boost
  })
}
