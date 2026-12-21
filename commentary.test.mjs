import test from 'node:test'
import assert from 'node:assert/strict'
import * as sim from './rulesets/v23/rules.ts'
import {digest,schedule,raceKey} from './commentary.ts'

const names=['赤焰','海浪','芒果','葡萄']
const clip=(t,duration)=>({t,text:'句'+t,file:t+'.mp3',duration})

test('schedule queues overlapping lines',()=>{
  assert.deepEqual(schedule([clip(0,3),clip(1,2)]).map(s=>s.start),[0,3])
})
test('schedule drops lines more than 4 s late',()=>{
  const slots=schedule([clip(0,10),clip(2,1),clip(11,1)])
  assert.deepEqual(slots.map(s=>[s.t,s.start]),[[0,0],[11,11]])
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
