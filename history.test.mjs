import test from 'node:test'
import assert from 'node:assert/strict'
import {Race,solo,hz} from './race.ts'
import {createRecord,parseRecord,pushRecord,loadHistory,saveHistory,historyKey,historyLimit} from './history.ts'

function finished(config){
  const race=new Race(structuredClone(config))
  while(!race.done && race.tick<200*hz)race.step()
  return race
}
function record(seed){
  const config=solo(seed,seed%5)
  config.cars[1].skill='warp'
  config.cars[2].model='duck'
  return createRecord(config,finished(config),new Date(Date.UTC(2026,11,21,0,0,seed)))
}
function memory(){
  const data=new Map()
  return {getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,String(v)),data}
}

test('a saved record replays to the same finish after JSON transport',()=>{
  const saved=record(7)
  const loaded=parseRecord(JSON.parse(JSON.stringify(saved)))
  const replay=finished(loaded.config)
  assert.deepEqual(replay.order.map(({id,time,hits})=>({id,time,hits})),saved.results)
})

test('history keeps the ten newest races and moves a replayed config to the top',()=>{
  let list=[]
  for(let seed=1;seed<=12;seed++)list=pushRecord(list,record(seed))
  assert.equal(list.length,historyLimit)
  assert.deepEqual(list.map(r=>r.config.seed),[12,11,10,9,8,7,6,5,4,3])
  list=pushRecord(list,{...record(5),savedAt:new Date().toISOString()})
  assert.deepEqual(list.map(r=>r.config.seed),[5,12,11,10,9,8,7,6,4,3])
})

test('storage round trip drops damaged and outdated entries',()=>{
  const store=memory()
  assert.deepEqual(loadHistory(store),[])
  const good=record(3)
  assert.ok(saveHistory([good],store))
  assert.deepEqual(loadHistory(store),[good])
  store.setItem(historyKey,JSON.stringify([{...good,config:{...good.config,version:12}},null,good]))
  assert.deepEqual(loadHistory(store),[good])
  store.setItem(historyKey,'{broken')
  assert.deepEqual(loadHistory(store),[])
})

test('imported v22 replays retain the original grid delays',()=>{
  const config={...solo(42,0),version:22}
  const saved=createRecord(config,finished(config))
  const replay=new Race(parseRecord(saved).config)
  assert.deepEqual(replay.cars.map(c=>c.startTick),[0,12,24,36])
})
test('imports reject wrong rulesets, seeds and car settings',()=>{
  const good=record(4)
  for(const bad of [null,[],{...good,version:2},{...good,savedAt:'yesterday'},
    {...good,config:{...good.config,version:12}},{...good,config:{...good.config,seed:-1}},
    {...good,config:{...good.config,seed:1.5}},{...good,config:{...good.config,laps:0}},
    {...good,config:{...good.config,cars:[{...good.config.cars[0],model:'tank'}]}},
    {...good,results:undefined}]){
    assert.throws(()=>parseRecord(bad))
  }
})
