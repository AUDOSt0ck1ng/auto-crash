import test from 'node:test'
import assert from 'node:assert/strict'
import {Race,hz} from '../src/game/race.ts'
import {bumpSpeeds} from '../rulesets/v26/bumper.ts'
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

// Car 0 right behind car 4 on the first straight. The other six are parked far down the road.
function pair({rear='standard',front='standard',rearState={},frontState={}}={}){
  const config=setup(1,6)
  for(const car of config.cars)car.model='standard'
  config.cars[0].model=rear
  config.cars[4].model=front
  const race=new Race(config),[a]=race.cars,b=race.cars[4]
  race.cars.forEach((c,i)=>Object.assign(c,{startTick:0,temperature:80,d:260+12*i,v:0}))
  Object.assign(b,{d:44.05,v:25,x:-1.6,aim:-1.6,...frontState})
  Object.assign(a,{d:44.05-(a.box.length+b.box.length)/2-.05,v:35,x:-1.6,aim:-1.6,...rearState})
  return {race,a,b}
}
test('bump speeds follow mass and never exceed the cap',()=>{
  assert.deepEqual(bumpSpeeds(10,8,1,1),[8,8])
  assert.deepEqual(bumpSpeeds(0,8,1,1),[6.4,6.4])
  const [heavy,light]=bumpSpeeds(10,8,1.5,.5)
  assert.ok(heavy<light)
  assert.deepEqual(bumpSpeeds(90,8,1,1),[16,16])
})
test('a rear hit throws the front car forward, then spins it',()=>{
  const {race,a,b}=pair()
  race.step()
  assert.ok(a.v<30 && b.v>30)
  assert.equal(a.hits,1)
  assert.equal(b.hits,1)
  assert.ok(b.knock>0 && a.knock>0)
  let spun=false
  for(let i=0;i<hz;i++){
    race.step()
    spun||=b.spin>0
    assert.equal(a.spin,0)
  }
  assert.ok(spun)
})
test('a side hit moves both cars about one lane apart',()=>{
  const {race,a,b}=pair({rearState:{d:44.05,v:25,x:-1.4,aim:1.6},frontState:{x:1.1,aim:-1.6}})
  race.step()
  assert.equal(a.hits,1)
  for(let i=0;i<60;i++)race.step()
  assert.ok(b.x-1.1>2 && -1.4-a.x>2)
})
test('a thrown car can hit a third car within half a second',()=>{
  const {race,b}=pair(),third=race.cars[5]
  Object.assign(third,{d:b.d+6,v:25,x:-1.6,aim:-1.6})
  for(let i=0;i<60 && !third.hits;i++)race.step()
  assert.ok(third.hits>=1 && third.knock>0)
})
test('grace prevents a second spin but not the bounce',()=>{
  const {race,b}=pair({frontState:{grace:hz}})
  race.step()
  assert.ok(b.knock>0)
  assert.equal(b.spinNext,false)
})
test('a thrown car bounces off the wall and stays on the road',()=>{
  const {race,b}=pair({frontState:{x:5,aim:4.8,sideSpeed:14,knock:60}})
  Object.assign(race.cars[0],{d:200})
  for(let i=0;i<30;i++){race.step();assert.ok(Math.abs(b.x)<=b.edge)}
  assert.ok(b.walls>=1 && b.sideSpeed<0)
})
