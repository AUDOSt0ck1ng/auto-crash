import test from 'node:test'
import assert from 'node:assert/strict'
import {Race} from '../src/game/race.ts'
import {chaosConfig,teamOf,teamScore,finishers,winningTeam} from '../src/game/chaos.ts'

const setup=(seed=1,laps=2)=>chaosConfig(seed,laps,{model:'duck',part:2})

test('a chaos race has two teams of four and keeps the player car',()=>{
  const config=setup()
  assert.equal(config.mode,'chaos')
  assert.equal(config.cars.length,8)
  assert.deepEqual([config.cars[0].model,config.cars[0].part],['duck',2])
  assert.ok(config.cars.every(c=>c.skill===undefined))
  assert.deepEqual([0,3,4,7].map(teamOf),[0,0,1,1])
  assert.deepEqual(setup(),config)
  assert.notDeepEqual(setup(2).cars.slice(1),config.cars.slice(1))
})
test('only cars inside the countdown score, and the first finisher breaks a tie',()=>{
  assert.deepEqual(teamScore([0,1,2,3,4,5,6,7]),[29,10])
  assert.deepEqual(teamScore([4,0,5,1,6,2,7,3]),[17,22])
  const times=[100,120,120.01,Infinity,105]
  assert.deepEqual(finishers(times.map((time,id)=>({id,time}))),[0,4,1])
  assert.deepEqual(finishers([{id:0,time:Infinity}]),[])
  assert.deepEqual(teamScore([4,0,1,5,2,6]),[18,18])
  assert.equal(winningTeam([4,0,1,5,2,6]),1)
  assert.equal(winningTeam([0,4,5,1,6]),1)
})
test('the grid has two rows that do not overlap',()=>{
  const race=new Race(setup())
  assert.equal(new Set(race.cars.map(c=>`${c.d}/${c.x}`)).size,8)
  assert.deepEqual([...new Set(race.cars.map(c=>c.d))].sort((a,b)=>a-b),[0,12])
})
test('invalid chaos settings are refused',()=>{
  const bad=change=>{const c=setup();change(c);return ()=>new Race(c)}
  assert.throws(bad(c=>{c.cars.length=4;c.grid=[0,1,2,3]}),RangeError)
  assert.throws(bad(c=>{c.track='industrial-a'}),RangeError)
  assert.throws(bad(c=>{c.cars[5].skill='dash'}),RangeError)
  assert.throws(bad(c=>{c.mode='other'}),RangeError)
  assert.throws(()=>new Race({...setup(),mode:undefined}),RangeError)
})
test('a full pit lane is skipped until the next lap',()=>{
  const race=new Race(setup(1,6)),[a,...rest]=race.cars
  for(const c of race.cars)c.startTick=0
  rest.forEach((c,i)=>Object.assign(c,{d:250+20*i}))
  Object.assign(rest[0],{pit:'stop',pitBox:0,pitLeft:1e6})
  const entry=race.course.pit.entry+race.trackLength
  Object.assign(a,{d:entry-.1,v:15,x:4.8,aim:4.8,pitNext:entry,pitting:true,pitDecided:true})
  race.step()
  assert.equal(a.pit,'')
  assert.equal(a.pitNext,entry+race.trackLength)
})
