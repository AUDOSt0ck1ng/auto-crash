import test from 'node:test'
import assert from 'node:assert/strict'
import {Race,solo,hz} from '../src/game/race.ts'

// Two cars nose to tail on the forest straight, the rear one closing in.
function ram({dash=true,rear='standard',front='standard',x=0,warm=true,frontState={}}={}){
  const config=solo(1,1,3,6)
  config.cars[0].model=rear
  config.cars[1].model=front
  config.cars[0].skill='dash'
  const race=new Race(config),[a,b,leader]=race.cars
  for(const c of race.cars)Object.assign(c,{startTick:0,...warm?{temperature:80}:{}})
  // Leaders cannot open a portal, so keep one car far ahead.
  leader.d=230
  Object.assign(b,{d:30,v:28,x,aim:x,...frontState})
  Object.assign(a,{d:30-(a.box.length+b.box.length)/2-.05,v:42,x,aim:x,dashLeft:dash?2*hz:0})
  return {race,a,b}
}
function run({race},ticks){for(let i=0;i<ticks;i++)race.step()}

test('a dash knocks the car ahead aside and squeezes past as one contact',()=>{
  const state=ram(),{a,b}=state
  run(state,1)
  assert.equal(a.hits,1)
  assert.equal(b.hits,1)
  assert.ok(a.v<42&&b.v<28)
  assert.ok(a.tire<99.1&&b.tire<99.1)
  assert.notEqual(Math.sign(b.sideSpeed),0)
  assert.equal(Math.sign(a.sideSpeed),-Math.sign(b.sideSpeed))
  run(state,hz)
  assert.ok(a.d>b.d+(a.box.length+b.box.length)/2)
  assert.equal(a.hits,1)
  assert.equal(b.hits,1)
})
test('without a dash the rear car still stays behind',()=>{
  const state=ram({dash:false}),{a,b}=state
  run(state,1)
  assert.ok(a.d<b.d)
  assert.ok(a.v<=b.v)
  assert.equal(b.sideSpeed,0)
})
test('a heavier car throws a lighter one further and loses less speed',()=>{
  const hit=(rear,front)=>{const s=ram({rear,front});run(s,1);return {push:Math.abs(s.b.sideSpeed),lost:42-s.a.v}}
  const heavy=hit('jeep','motorcycle'),even=hit('jeep','jeep')
  assert.ok(heavy.push>even.push)
  assert.ok(heavy.lost<even.lost)
})
test('a car against the wall is thrown back across the track',()=>{
  for(const side of [-1,1]){
    const state=ram({x:side*4.8})
    run(state,1)
    assert.equal(Math.sign(state.b.sideSpeed),-side)
  }
})
test('ramming a portal windup keeps the old pass through',()=>{
  const state=ram({frontState:{warp:true,charge:hz,nextWarpLap:9}}),{b}=state
  run(state,1)
  assert.equal(b.warpHits,2)
  assert.equal(b.charge,0)
  assert.equal(b.sideSpeed,0)
})
