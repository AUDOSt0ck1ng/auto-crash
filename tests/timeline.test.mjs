import test from 'node:test'
import assert from 'node:assert/strict'
import * as sim from '../rulesets/v26/rules.ts'
import {timeline,moments,clock} from '../src/game/timeline.ts'
import {detect} from '../src/game/incidents.ts'
import {chaosConfig} from '../src/game/chaos.ts'

const names=['赤焰','海浪','芒果','葡萄']
const h=(t,kind,weight,text=kind+t)=>({t,kind,weight,text})

test('events close together make one moment, named after the kind that weighs most',()=>{
  const list=moments([h(10,'pass',1),h(11,'crash',3),h(12.5,'pass',1),h(30,'skill',3)],60)
  assert.deepEqual(list.map(m=>[m.t,m.kind,m.score]),[[10,'crash',5],[30,'skill',3]])
  const [bumps]=moments([h(1,'pass',4,'lead'),h(1.5,'crash',2,'x'),h(2,'crash',2,'x'),h(2.5,'crash',2,'x')],60)
  assert.equal(bumps.kind,'crash')
})
test('a moment spans at most 2.5 s, however close its events follow each other',()=>{
  const chain=[0,2,4,6,8].map(t=>h(t,'crash',3))
  assert.deepEqual(moments(chain,60).map(m=>m.t),[0,4,8])
})
test('a moment lists its 4 heaviest events',()=>{
  const [m]=moments([h(0,'pass',1,'a'),h(.1,'pass',1,'b'),h(.2,'crash',3,'c'),h(.3,'pass',1,'d'),h(.4,'skill',4,'e')],60)
  assert.deepEqual(m.lines,['e','c','a','b','…'])
})
test('a moment under a score of 3 is not marked',()=>{
  assert.deepEqual(moments([h(5,'pass',1),h(20,'crash',2)],60),[])
})
test('repeats of the same event are counted, not listed again',()=>{
  const [m]=moments([h(1,'crash',2,'赤焰 追撞 海浪'),h(2,'crash',2,'赤焰 追撞 海浪')],60)
  assert.deepEqual(m.lines,['赤焰 追撞 海浪 ×2'])
})
test('only the best moments are kept, one for every 8 seconds, in time order',()=>{
  const list=moments([h(1,'crash',3),h(10,'skill',4),h(20,'crash',3),h(30,'skill',5)],16)
  assert.deepEqual(list.map(m=>m.t),[10,30])
})
test('the timeline runs the race as the replay will',()=>{
  const config=sim.solo(7,0)
  const race=new sim.Race(structuredClone(config))
  while(!race.done)race.step()
  const line=timeline(sim,config,names)
  assert.equal(line.ticks,race.tick)
  assert.deepEqual(line.laps.map(l=>l.lap),Array.from({length:race.laps-1},(_,i)=>i+2))
  assert.ok(line.laps.every((l,i,all)=>l.t>0 && l.t<line.duration && (!i || l.t>all[i-1].t)))
  assert.ok(line.moments.length>0 && line.moments.length<=Math.ceil(line.duration/8))
  assert.deepEqual(timeline(sim,config,names),line)
})
test('clock shows minutes and tenths, with a minus before GO',()=>{
  assert.equal(clock(0),'0:00.0')
  assert.equal(clock(59.96),'0:59.9')
  assert.equal(clock(75.25),'1:15.2')
  assert.equal(clock(-3),'-0:03.0')
})
test('a chaos race marks cars landing on others',()=>{
  const eight=['赤焰','海浪','芒果','葡萄','薄荷','櫻花','墨魚','薯條']
  const line=timeline(sim,chaosConfig(3,3,{model:'standard',part:0}),eight)
  assert.ok(line.moments.length)
  assert.match(line.moments.flatMap(m=>m.lines).join(),/撞飛|砸中/)
})
test('the timeline tells who ran into whom as the crash report does',()=>{
  let checked=0
  for(let seed=1;seed<=5;seed++){
    const config=sim.solo(seed,seed%4)
    const hits=detect(sim,config).incidents.filter(i=>i.kind==='rearHit')
    for(const m of timeline(sim,config,names).moments)for(const line of m.lines.filter(l=>l.includes(' 追撞 '))){
      const text=line.replace(/ ×\d+$/,'')
      assert.ok(hits.some(h=>h.t>=m.t && h.t<=m.t+2.5 && `${names[h.carId]} 追撞 ${names[h.otherId]}`===text),`${seed} ${m.t} ${line}`)
      checked++
    }
  }
  assert.ok(checked>0)
})
