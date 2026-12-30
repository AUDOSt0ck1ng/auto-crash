import {parseCarCard,type CarCard} from './carCard.ts'
import type {CarEntry} from './carFilter.ts'

// The car cards: files behind the dev server, or this browser's storage when there is none.
const api='/api/car-cards'
const key='auto-crash.carCards.v2'
type Stored={id:string,card:unknown}
let local:boolean|undefined

async function request(path:string,method:string,card?:CarCard):Promise<CarEntry>{
  const res=await fetch(api+path,{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(card)})
  if(!res.ok)throw Error('車輛卡操作失敗，請重新開啟格納庫')
  return res.json()
}
const inBrowser=():Stored[]=>JSON.parse(localStorage.getItem(key)??'[]')
const keepInBrowser=(list:Stored[])=>localStorage.setItem(key,JSON.stringify(list))
async function readAll():Promise<Stored[]>{
  const res=await fetch(api,{cache:'no-store'})
  local=res.status===404||(res.ok&&res.headers.get('content-type')?.includes('text/html')===true)
  if(!local&&!res.ok)throw Error('無法讀取車輛卡')
  return local?inBrowser():res.json()
}
async function here(){
  if(local===undefined)await readAll()
  return local
}

// skipped counts the cards that cannot be read. They stay where they are.
export async function loadCars():Promise<{entries:CarEntry[],skipped:number}>{
  const entries:CarEntry[]=[]
  let skipped=0
  for(const {id,card} of await readAll()){
    try{entries.push({id,card:parseCarCard(card)})}
    catch{skipped++}
  }
  return {entries,skipped}
}
// Without an ID it is a new card.
export async function storeCar(card:CarCard,id?:string):Promise<CarEntry>{
  if(!await here())return request(id?'/'+id:'',id?'PUT':'POST',card)
  const entry={id:id||crypto.randomUUID(),card}
  keepInBrowser([entry,...inBrowser().filter(item=>item.id!==id)])
  return entry
}
export async function dropCar(id:string){
  if(await here())keepInBrowser(inBrowser().filter(item=>item.id!==id))
  else await request('/'+id,'DELETE')
}
// Changes the cards for which change returns another one, where they are. Returns the new list.
export async function replaceCars(change:(card:CarCard)=>CarCard|undefined):Promise<CarEntry[]>{
  const {entries}=await loadCars(),changed=new Map<string,CarCard>()
  for(const entry of entries){
    const card=change(entry.card)
    if(!card)continue
    if(!local)await request('/'+entry.id,'PUT',card)
    entry.card=card
    changed.set(entry.id,card)
  }
  if(local&&changed.size)keepInBrowser(inBrowser().map(item=>changed.has(item.id)?{...item,card:changed.get(item.id)}:item))
  return entries
}
