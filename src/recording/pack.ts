import {Race,hz} from '../game/race.ts'
import {fateIds} from '../../rulesets/v26/chaosTuning.ts'
import {eventNames,lineFields,steps,type Recording} from './fields.ts'

// What may be sent, and what it may grow to when unpacked.
export const maxPacked=8*1024*1024,maxUnpacked=64*1024*1024
const maxTicks=3600*hz

export async function pack(recording:Recording){
  const stream=new Blob([JSON.stringify(recording)]).stream().pipeThrough(new CompressionStream('gzip'))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

function need(ok:unknown,what:string):asserts ok{
  if(!ok)throw new RangeError(`比賽錄製內容無效：${what}`)
}
async function inflate(bytes:Uint8Array){
  need(bytes.length && bytes.length<=maxPacked,'大小')
  const reader=new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream('gzip')).getReader()
  const decoder=new TextDecoder('utf-8',{fatal:true})
  let text='',size=0
  for(;;){
    const {done,value}=await reader.read()
    if(done)return text+decoder.decode()
    size+=value.length
    if(size>maxUnpacked){
      void reader.cancel().catch(()=>{})
      need(false,'解壓後過大')
    }
    text+=decoder.decode(value,{stream:true})
  }
}
const whole=(value:unknown,from:number,to:number):value is number=>Number.isInteger(value) && value as number>=from && value as number<=to
const list=(value:unknown):value is unknown[]=>Array.isArray(value)
const spots=(value:unknown,test:(item:unknown)=>boolean)=>list(value) && value.length<=200 && value.every(test)
const words:Partial<Record<typeof steps[number],readonly string[]>>={pit:['','in','stop','out'],flat:['','wall','mate']}

// Recordings come from another player's browser, so nothing in them is taken on trust.
function check(data:unknown):Recording{
  need(data && typeof data==='object','格式')
  const {format,config,ticks,lines,changes,fates,events}=data as Recording
  need(format===1,'版本')
  need(whole(ticks,1,maxTicks),'長度')
  // The simulator checks the settings itself.
  const race=new Race(structuredClone(config)),cars=race.cars.length
  const car=(value:unknown,none=0)=>whole(value,none,cars-1)
  need(list(lines) && lines.length===cars,'車數')
  for(const fields of lines){
    need(list(fields) && fields.length===lineFields.length,'欄位')
    for(const knots of fields){
      need(list(knots) && knots.length>=3 && knots.length%2===1 && knots.every(Number.isSafeInteger),'軌跡')
      let end=0
      for(let i=1;i<knots.length;i+=2){
        need(knots[i]>0,'軌跡')
        end+=knots[i]
      }
      need(end===ticks,'軌跡')
    }
  }
  // Lists are read in order while the race plays.
  const inOrder=(items:unknown,from:number,tickOf:(item:never)=>unknown)=>{
    need(list(items),'格式')
    let last=from
    for(const item of items){
      need(item && typeof item==='object','格式')
      const tick=tickOf(item as never)
      need(whole(tick,last,ticks),'順序')
      last=tick
    }
  }
  inOrder(changes,1,(c:[number])=>c[0])
  const finished=new Set<number>()
  for(const [,id,index,value] of changes){
    need(car(id) && whole(index,0,steps.length-1),'車輛')
    const field=steps[index],c=race.cars[id]
    if(field==='pitParts'){
      need(spots(value,p=>!!p && typeof p==='object' && typeof (p as {name:unknown}).name==='string' && typeof (p as {effect:unknown}).effect==='string'),'零件')
      continue
    }
    need(typeof value===typeof c[field] && (typeof value!=='number' || Number.isFinite(value)),field)
    if(field==='hitBy'||field==='prey')need(car(value,-1),field)
    if(field in words)need(words[field]!.includes(value as string),field)
    if(field==='size'){
      // Only sizes with a box of their own exist.
      c.size=value as number
      need(c.box,field)
    }
    if(field==='time')finished.add(id)
  }
  need(finished.size===cars,'沒有跑完')
  inOrder(fates,1,(f:[number])=>f[0])
  for(const [,fate] of fates)if(fate!==null)need(typeof fate==='object' && whole(fate.index,0,maxTicks) && whole(fate.start,0,ticks) && whole(fate.face,0,7) &&
    fateIds.includes(fate.id) && fateIds.includes(fate.rolled) && car(fate.carId,-1) && ['','denied','upheld'].includes(fate.verdict) &&
    Number.isFinite(fate.at) && spots(fate.lanes,Number.isFinite) &&
    spots(fate.boards,b=>!!b && Number.isFinite((b as {d:unknown}).d) && Number.isFinite((b as {x:unknown}).x)),'突發事件')
  inOrder(events,0,(e:{tick:number})=>e.tick)
  for(const event of events){
    need(eventNames.includes(event.type),'事件')
    for(const key of ['carId','otherId','byId'] as const)if(key in event)need(car((event as unknown as Record<string,unknown>)[key]),'事件')
  }
  return {format,config,ticks,lines,changes,fates,events}
}
export async function unpack(bytes:Uint8Array):Promise<Recording>{
  try{
    const text=await inflate(bytes)
    // Names of parts end up in HTML. A real recording has no use for markup, quotes or escapes.
    need(!/[<>&'\\]/.test(text),'文字')
    return check(JSON.parse(text))
  }catch(error){
    if(error instanceof RangeError)throw error
    throw new RangeError('比賽錄製內容無法讀取',{cause:error})
  }
}
