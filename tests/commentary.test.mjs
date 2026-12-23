import test from 'node:test'
import assert from 'node:assert/strict'
import * as sim from '../rulesets/v26/rules.ts'
import {digest,schedule,raceKey,due,lead,resume} from '../src/commentary/commentary.ts'

const names=['赤焰','海浪','芒果','葡萄']
const clip=(t,duration)=>({t,text:'句'+t,file:t+'.mp3',duration})

test('schedule queues overlapping lines',()=>{
  assert.deepEqual(schedule([clip(0,3),clip(1,2)]).map(s=>s.start),[0,3])
})
test('schedule drops lines more than 4 s late',()=>{
  const slots=schedule([clip(0,10),clip(2,1),clip(11,1)])
  assert.deepEqual(slots.map(s=>[s.t,s.start]),[[0,0],[11,11]])
})
test('the opening plays before GO and sets how long the grid waits',()=>{
  const slots=schedule([clip(-12,4),clip(-6,2),clip(0,1)])
  assert.deepEqual(slots.map(s=>s.start),[-12,-6,0])
  assert.equal(lead(slots),12)
  assert.equal(lead(schedule([clip(1,1)])),3)
  assert.equal(lead(schedule([clip(-2,1)])),3)
})
test('digest lists the grid left to right',()=>{
  const config=sim.solo(7,0)
  assert.deepEqual(digest(sim,config,names).grid,names.slice(0,config.cars.length))
  config.grid=[2,0,3,1]
  assert.deepEqual(digest(sim,config,names).grid,[names[1],names[3],names[0],names[2]])
})
test('schedule sorts by t',()=>{
  assert.deepEqual(schedule([clip(5,1),clip(1,1)]).map(s=>s.t),[1,5])
})
test('digest is deterministic and ends with results',()=>{
  const config=sim.solo(7,0)
  const a=digest(sim,config,names), b=digest(sim,config,names)
  assert.deepEqual(a,b)
  assert.equal(a.results.length,config.cars.length)
  assert.ok(a.duration>0)
  assert.ok(a.events.length>0)
  a.events.forEach((e,i)=>{if(i)assert.ok(e.t>=a.events[i-1].t)})
  assert.equal(a.laps,config.laps)
})
test('digest does not change the race',()=>{
  const config=sim.solo(11,1)
  const race=new sim.Race(structuredClone(config))
  while(!race.done)race.step()
  assert.deepEqual(digest(sim,config,names).results.map(r=>r.name),race.order.map(c=>names[c.id]))
})
test('raceKey is 16 hex chars and stable',async()=>{
  const key=await raceKey(sim.solo(3,0))
  assert.match(key,/^[0-9a-f]{16}$/)
  assert.equal(await raceKey(sim.solo(3,0)),key)
  assert.notEqual(await raceKey(sim.solo(4,0)),key)
})
test('due plays a line only near its start and skips lines missed during a stall',()=>{
  const slots=schedule([clip(0,2),clip(3,2),clip(6,2)])
  const played=new Set()
  assert.deepEqual(due(slots,played,-1),{play:[],caption:undefined})
  assert.deepEqual(due(slots,played,0.1).play.map(s=>s.t),[0])
  assert.equal(due(slots,played,0.5).caption,'句0')
  // The tab was hidden from 0.5 s to 7 s: line 3 is over, line 6 just started.
  const late=due(slots,played,7)
  assert.deepEqual(late.play.map(s=>s.t),[6])
  assert.equal(late.caption,'句6')
  assert.deepEqual(due(slots,played,7.2).play,[])
})
test('resume after a jump: lines begun count as played, the one on air picks up mid-way',()=>{
  const slots=schedule([clip(-5,2),clip(0,3),clip(10,2)])
  const mid=resume(slots,1.5)
  assert.deepEqual([...mid.played].map(s=>s.t),[-5,0])
  assert.equal(mid.airing.slot.t,0)
  assert.equal(mid.airing.offset,1.5)
  const quiet=resume(slots,5)
  assert.equal(quiet.airing,undefined)
  assert.equal(resume(slots,-10).played.size,0)
})

test('the digest names cars as the garage does',async()=>{
  const config=sim.solo(3,0)
  config.cars[0].model='jeep'
  config.cars[1].model='duck'
  const cars=digest(sim,config,['甲','乙','丙']).cars.map(c=>c.model)
  assert.deepEqual(cars.slice(0,2),['越野吉普','橡皮鴨'])
})
