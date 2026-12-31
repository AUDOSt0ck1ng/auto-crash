import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {hardHit,topHit,hitStrength,holdSeconds,holdCooldown,mayHold,flashLevel,flashSeconds,gates,shakeScale,chaseShake,hitWatcher,sparkPool} from '../src/rendering/effects/impactFx.ts'
import {bumperRules} from '../rulesets/v26/bumper.ts'
import {flightRules} from '../rulesets/v26/flight.ts'
import {hz} from '../src/game/race.ts'
import {readImpactFx} from '../src/ui/impactSetting.ts'

test('only hits that always throw the car count, and harder ones count for more',()=>{
  assert.equal(hardHit,bumperRules.hard)
  for(const scrape of [0,4,12.5,15.9])assert.equal(hitStrength(scrape),0)
  assert.equal(hitStrength(15.9,true),0)
  assert.ok(hitStrength(hardHit)>0)
  let last=0
  for(let toss=hardHit;toss<=topHit+4;toss+=.5){
    const s=hitStrength(toss)
    assert.ok(s>=last && s<=1)
    last=s
  }
  assert.equal(hitStrength(topHit),1)
  assert.ok(hitStrength(18,true)>hitStrength(18))
  assert.equal(hitStrength(0,false,true),1)
})
test('the picture holds between 0.06 and 0.10 s, longer for harder hits, and not again right away',()=>{
  assert.equal(holdSeconds(0),.06)
  assert.ok(Math.abs(holdSeconds(1)-.1)<1e-9)
  assert.ok(holdSeconds(.5)>holdSeconds(.2))
  assert.equal(holdSeconds(5),holdSeconds(1))
  assert.ok(holdCooldown>=.5)
  assert.equal(mayHold(10,-Infinity),true)
  assert.equal(mayHold(10.3,10),false)
  assert.equal(mayHold(10+holdCooldown+.01,10),true)
})
test('the flash is brief and stronger for harder hits',()=>{
  assert.ok(flashSeconds<=.12)
  assert.ok(flashLevel(1,0)>flashLevel(.1,0))
  assert.ok(flashLevel(1,0)<=1)
  assert.equal(flashLevel(1,flashSeconds),0)
  assert.equal(flashLevel(1,-.01),0)
  assert.ok(flashLevel(1,.05)<flashLevel(1,0))
})
test('less motion and the switch decide which effects run',()=>{
  assert.deepEqual(gates(true,false,true,true),{hold:true,flash:true,sparks:true,graded:true})
  // Other cars and other views get sparks only.
  assert.deepEqual(gates(true,false,true,false),{hold:false,flash:false,sparks:true,graded:true})
  assert.deepEqual(gates(true,false,false,true),{hold:false,flash:false,sparks:true,graded:true})
  // Less motion keeps the sparks but no flash; the freeze is not motion.
  assert.deepEqual(gates(true,true,true,true),{hold:true,flash:false,sparks:true,graded:false})
  // Switched off: nothing.
  assert.deepEqual(gates(false,false,true,true),{hold:false,flash:false,sparks:false,graded:false})
})
test('heavy hits shake far more, light ones and the switch off as before, and less motion not at all',()=>{
  assert.equal(shakeScale(20,.5,false,false),1)
  assert.equal(shakeScale(10,0,true,false),1)
  assert.ok(shakeScale(topHit,1,true,false)>=2)
  assert.equal(shakeScale(topHit,1,true,true),0)
  assert.equal(shakeScale(10,0,true,true),0)
  assert.equal(shakeScale(topHit,1,false,true),0)
  assert.equal(shakeScale(10,0,false,true),0)
  const car={knock:30,knockTicks:30,toss:topHit,flat:'',air:0}
  assert.ok(chaseShake(car,true,false)>2*chaseShake(car,false,false)*.99)
  assert.equal(chaseShake({...car,knock:0},true,false),0)
  assert.equal(chaseShake(car,true,true),0)
  assert.equal(chaseShake(car,false,true),0)
})

const car=(over={})=>({knock:0,knockTicks:0,toss:0,flat:'',air:0,airTicks:0,chain:0,hitBy:-1,x:0,...over})
test('a hard knock is found once, the frame it begins, and a scrape never',()=>{
  const watch=hitWatcher(),race={tick:100,cars:[car(),car(),car()]}
  assert.deepEqual(watch(race),[])
  race.tick=102
  Object.assign(race.cars[0],{knock:40,knockTicks:40,toss:20,hitBy:1})
  Object.assign(race.cars[1],{knock:20,knockTicks:20,toss:9,hitBy:0})
  const hits=watch(race)
  assert.equal(hits.length,1)
  assert.equal(hits[0].id,0)
  assert.equal(hits[0].partner,1)
  assert.ok(hits[0].strength>0)
  race.tick=104
  race.cars[0].knock=38
  assert.deepEqual(watch(race),[])
  // A wall hit is thrown towards the wall.
  race.tick=106
  Object.assign(race.cars[2],{knock:40,knockTicks:40,toss:20,flat:'wall',x:-5.5,hitBy:0})
  assert.deepEqual(watch(race).map(h=>[h.id,h.wall,h.partner]),[[2,-1,-1]])
})
test('a blast counts in full, the bounces after it do not',()=>{
  const watch=hitWatcher(),race={tick:10,cars:[car(),car()]}
  watch(race)
  const blast=Math.round(flightRules.seconds*hz)
  race.tick=11
  Object.assign(race.cars[0],{air:blast,airTicks:blast})
  assert.deepEqual(watch(race).map(h=>[h.id,h.strength]),[[0,1]])
  race.tick=12
  const bounce=Math.round(flightRules.againSeconds*hz)
  Object.assign(race.cars[1],{air:bounce,airTicks:bounce,chain:1})
  race.cars[0].air--
  assert.deepEqual(watch(race),[])
})
test('a new race, going back or seeking far ahead sets nothing off',()=>{
  const watch=hitWatcher(),race={tick:10,cars:[car()]}
  watch(race)
  const hard={knock:40,knockTicks:40,toss:22}
  // Seeking ahead.
  Object.assign(race.cars[0],hard)
  race.tick=10+hz
  assert.deepEqual(watch(race),[])
  // A fresh race with a hit already under way.
  assert.deepEqual(watch({tick:race.tick+1,cars:[car(hard)]}),[])
  // Standing still, as when paused.
  const still={tick:50,cars:[car()]}
  watch(still)
  Object.assign(still.cars[0],hard)
  assert.deepEqual(watch(still),[])
})
test('sparks come from a fixed pool and die out within about half a second',()=>{
  const scene=new T.Scene(),pool=sparkPool(scene)
  const meshes=scene.children.length
  for(let i=0;i<20;i++)pool.burst(new T.Vector3(),1,i)
  assert.equal(scene.children.length,meshes)
  pool.draw(1/60,1)
  assert.ok(pool.alive>0 && pool.alive<=192)
  for(let t=0;t<.55;t+=1/60)pool.draw(1/60,1)
  assert.equal(pool.alive,0)
  // A light burst throws fewer than a heavy one.
  pool.burst(new T.Vector3(),0,1)
  pool.draw(0,1)
  const few=pool.alive
  pool.clear()
  pool.burst(new T.Vector3(),1,1)
  pool.draw(0,1)
  assert.ok(pool.alive>few)
})
test('the switch is on unless turned off',()=>{
  assert.equal(readImpactFx({getItem:()=>null}),true)
  assert.equal(readImpactFx({getItem:()=>'off'}),false)
  assert.equal(readImpactFx({getItem:()=>{throw Error('blocked')}}),true)
  assert.equal(readImpactFx(undefined),true)
})
