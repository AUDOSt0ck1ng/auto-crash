import test from 'node:test'
import assert from 'node:assert/strict'
import {Race,solo} from '../src/game/race.ts'
import {chaosConfig} from '../src/game/chaos.ts'
import {rollDriving,styleOf} from '../src/game/driving.ts'
import {shouldPit,pitRules} from '../rulesets/v26/pit.ts'
import {portCourse} from '../rulesets/v26/portCourse.ts'

function finish(config){
  const race=new Race(structuredClone(config))
  while(!race.done)race.step()
  return race.cars.map(({id,time,hits,tire,drifts,slips})=>({id,time,hits,tire,drifts,slips}))
}
const drivenBy=(config,driving)=>({...config,cars:config.cars.map((c,i)=>i?c:{...c,driving})})

test('leaving the strategy out is the standard one, and unknown names are refused',()=>{
  assert.deepEqual(styleOf(),{corner:0,drift:0,pass:0,pit:0})
  for(const name of ['aggressive','safe'])for(const value of Object.values(styleOf(name)))assert.ok(Math.abs(value)<=1)
  for(const bad of ['toString','standard','',null,5])assert.throws(()=>new Race(drivenBy(solo(1,0),bad)),RangeError,String(bad))
})
test('a race with strategies plays out the same every time, in both modes',()=>{
  for(const base of [solo(7,1,4,4),chaosConfig(7,3,{model:'agile',part:1})]){
    const config={...base,cars:base.cars.map((c,i)=>({...c,...i%3?{driving:i%3===1?'aggressive':'safe'}:{}}))}
    assert.deepEqual(finish(config),finish(config))
    assert.notDeepEqual(finish(config),finish(base))
  }
})
test('an aggressive driver drifts and slides more than a safe one',()=>{
  const count=driving=>{
    let n=0
    // The forest leaves little room to slide on purpose; the harbour does.
    for(let i=0;i<12;i++){
      const config={...solo((i>>2)*7919+1,i%5,4,3),track:'industrial-a'},slot=i%4
      config.cars[slot].driving=driving
      const car=finish(config)[slot]
      n+=car.drifts+car.slips
    }
    return n
  }
  const aggressive=count('aggressive'),safe=count('safe')
  assert.ok(aggressive>safe*1.3,`${aggressive} against ${safe}`)
})
test('a safe driver changes tires that an aggressive one keeps',()=>{
  // What is left at the next entry lies between what the two want to keep.
  const wear=.02,tire=pitRules.reserve+wear*portCourse.length
  const stops=style=>shouldPit(tire,wear,20*portCourse.length,portCourse,pitRules.seconds,1,style)
  assert.equal(stops(-.5),true)
  assert.equal(stops(.5),false)
  // Without another lap to go there is nothing to save tires for.
  assert.equal(shouldPit(60,wear,100,portCourse,pitRules.seconds,1,-1),false)
})
test('computer drivers draw a fixed strategy, each of the three about as often',()=>{
  const seen={}
  for(let seed=0;seed<3000;seed++){
    const name=rollDriving(seed,seed%8)
    assert.equal(rollDriving(seed,seed%8),name)
    seen[name]=(seen[name]??0)+1
  }
  assert.deepEqual(Object.keys(seen).sort(),['aggressive','safe','undefined'])
  for(const n of Object.values(seen))assert.ok(n>850 && n<1150,JSON.stringify(seen))
})
