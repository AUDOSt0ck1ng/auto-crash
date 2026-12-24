import test from 'node:test'
import assert from 'node:assert/strict'
import {Race,hz} from '../src/game/race.ts'
import {chaosConfig,chaosDefaults} from '../src/game/chaos.ts'
import {chaosDash,dashTarget} from '../rulesets/v26/dash.ts'

// Eight cars well apart on the first straight and beyond, with nothing else going on.
function field(chaos={}){
  const race=new Race({...chaosConfig(1,10,{model:'standard',part:0}),chaos:{pads:0,every:120,calm:0,...chaos}})
  race.cars.forEach((c,i)=>Object.assign(c,{startTick:0,d:900-60*i,x:0,aim:0,v:30,tire:100,temperature:80,pitNext:Infinity}))
  return race
}
const behind=(race,[c,d,x],[o,e,y])=>{
  Object.assign(race.cars[c],{d,x,aim:x})
  Object.assign(race.cars[o],{d:e,x:y,aim:y})
}
test('the further back, the faster the dash charges, and the leader hardly does',()=>{
  const race=field()
  for(let i=0;i<hz;i++)race.step()
  const gained=race.order.map(c=>c.energy)
  gained.forEach((e,i)=>assert.ok(Math.abs(e-100/chaosDash.seconds[i])<.2,`${i} ${e}`))
  assert.ok(gained[0]*5<gained[7])
  for(let i=1;i<8;i++)assert.ok(chaosDash.seconds[i]<=chaosDash.seconds[i-1])
})
test('turned off, nobody charges or dashes',()=>{
  const race=field({charge:0})
  race.events.on('OnDash',()=>assert.fail())
  for(let i=0;i<30*hz;i++)race.step()
  assert.ok(race.cars.every(c=>!c.energy))
})
test('a full dash hunts a rival in another lane and blasts it',()=>{
  const race=field(),[a]=race.cars,rival=race.cars[4]
  behind(race,[0,500,4.8],[4,525,-1.6])
  a.energy=100
  const dashes=[],launches=[]
  race.events.on('OnDash',e=>dashes.push([e.carId,e.otherId]))
  race.events.on('OnLaunch',e=>launches.push([e.carId,e.byId]))
  for(let i=0;i<chaosDash.lock*hz&&!launches.length;i++)race.step()
  assert.deepEqual(dashes,[[0,4]])
  assert.deepEqual(launches,[[4,0]])
  assert.ok(rival.air)
  assert.ok(a.energy<100)
})
test('it never locks on past a teammate in the way, nor out of reach',()=>{
  const race=field()
  // The rest of the rivals are behind.
  for(const i of [5,6,7])race.cars[i].d=440-20*i
  behind(race,[0,500,1.6],[4,530,1.6])
  assert.equal(dashTarget(race.cars[0],race)?.id,4)
  Object.assign(race.cars[1],{d:515,x:1.6})
  assert.equal(dashTarget(race.cars[0],race),undefined)
  race.cars[1].x=-4.8
  assert.equal(dashTarget(race.cars[0],race)?.id,4)
  race.cars[4].d=500+chaosDash.reach+1
  assert.equal(dashTarget(race.cars[0],race),undefined)
})
test('without a rival it waits, then gains ground on a clear straight',()=>{
  const race=field(),[a]=race.cars
  // Everyone else is far enough away all lap long.
  race.cars.forEach((c,i)=>{if(i)Object.assign(c,{d:a.d-60-20*i,energy:0})})
  a.energy=100
  let at
  race.events.on('OnDash',e=>{if(e.carId===0&&!at){assert.equal(e.otherId,undefined);at={t:race.tick/hz,runway:race.runway(a)}}})
  for(let i=0;i<30*hz&&!at;i++)race.step()
  assert.ok(at.t>=chaosDash.patience-.1)
  assert.ok(at.runway>=chaosDefaults.speed/3.6*chaosDefaults.rush-1)
})
test('nobody dashes before the bumping starts, and a pit stop fills the dash',()=>{
  const race=field({calm:10})
  for(const c of race.cars)c.energy=100
  race.events.on('OnDash',()=>assert.ok(race.tick>=10*hz))
  for(let i=0;i<9*hz;i++)race.step()
  const stop=new Race(chaosConfig(3,10,{model:'standard',part:0})),[c]=stop.cars
  const next=stop.course.pit.entry+3*stop.trackLength
  stop.cars.forEach((o,i)=>Object.assign(o,{startTick:0,d:next-90-(i?100+20*i:0),pitNext:i?Infinity:next,v:20,tire:i?100:5,temperature:80,x:4.8,aim:4.8}))
  while(!c.pits&&stop.tick<40*hz)stop.step()
  assert.equal(c.pits,1)
  assert.equal(c.energy,100)
})
