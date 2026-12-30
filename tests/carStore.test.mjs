import {test} from 'node:test'
import assert from 'node:assert/strict'

const key='auto-crash.carCards.v2'
const car=name=>({version:2,name,model:'duck',skin:{id:'starter-duck'}})
let copy=0
// A fresh module, over a fake server or over a browser without one.
async function fresh(t,mode){
  const saved=new Map(),files=[],control={full:false,broken:false}
  const before={fetch:globalThis.fetch,storage:Object.getOwnPropertyDescriptor(globalThis,'localStorage')}
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem:k=>saved.get(k)??null,
    setItem(k,v){if(control.full)throw Error('QuotaExceededError');saved.set(k,v)}
  }})
  globalThis.fetch=async(url,{method='GET',body}={})=>{
    if(mode==='browser')return new Response('<!doctype html>',{headers:{'content-type':'text/html'}})
    if(control.broken)return new Response('{}',{status:500})
    const id=url.split('/')[3],at=files.findIndex(f=>f.id===id)
    if(method==='POST')files.push({id:'n'+files.length,card:JSON.parse(body)})
    if(method==='PUT')files[at]={id,card:JSON.parse(body)}
    if(method==='DELETE')files.splice(at,1)
    return Response.json(method==='GET'?files:method==='POST'?files.at(-1):files[at]??{})
  }
  t.after(()=>{
    globalThis.fetch=before.fetch
    if(before.storage)Object.defineProperty(globalThis,'localStorage',before.storage)
    else delete globalThis.localStorage
  })
  const store=await import('../src/garage/carStore.ts?copy='+copy++)
  return {...store,saved,control,names:async()=>(await store.loadCars()).entries.map(e=>e.card.name).sort()}
}

for(const mode of ['server','browser'])test(`cars are stored in the ${mode}`,async t=>{
  const store=await fresh(t,mode)
  // Nothing has asked for the list yet, as when a card is kept from the menu.
  const a=await store.storeCar(car('A')),b=await store.storeCar(car('B'))
  assert.notEqual(a.id,b.id)
  assert.deepEqual(await store.names(),['A','B'])
  assert.deepEqual((await store.storeCar(car('A2'),a.id)),{id:a.id,card:car('A2')})
  assert.deepEqual(await store.names(),['A2','B'])
  await store.dropCar(b.id)
  assert.deepEqual(await store.names(),['A2'])
  await store.replaceCars(card=>card.name==='A2'?{...card,name:'A3'}:undefined)
  assert.deepEqual(await store.names(),['A3'])
})
test('in the browser the newest card comes first',async t=>{
  const store=await fresh(t,'browser')
  await store.storeCar(car('A'))
  await store.storeCar(car('B'))
  assert.deepEqual((await store.loadCars()).entries.map(e=>e.card.name),['B','A'])
})
test('a card that cannot be read is counted and survives a save',async t=>{
  const store=await fresh(t,'browser'),odd={id:'odd',card:{version:9}}
  store.saved.set(key,JSON.stringify([odd]))
  assert.equal((await store.loadCars()).skipped,1)
  await store.storeCar(car('A'))
  assert.deepEqual(JSON.parse(store.saved.get(key))[1],odd)
})
test('a failed save throws and leaves the list alone',async t=>{
  const local=await fresh(t,'browser')
  await local.storeCar(car('A'))
  local.control.full=true
  await assert.rejects(local.storeCar(car('B')))
  assert.deepEqual(await local.names(),['A'])
  const server=await fresh(t,'server')
  await server.storeCar(car('A'))
  server.control.broken=true
  await assert.rejects(server.storeCar(car('B')),/車輛卡/)
  server.control.broken=false
  assert.deepEqual(await server.names(),['A'])
})
