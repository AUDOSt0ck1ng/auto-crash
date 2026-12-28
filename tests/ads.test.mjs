import test from 'node:test'
import assert from 'node:assert/strict'
import {ads,adSeconds,shotAt,adPaint} from '../src/commentary/ads.ts'
import {modelIds} from '../src/game/modelIds.ts'
import {isBuiltIn} from '../src/garage/riders.ts'

test('every car has an ad of 8 to 12 s that can be put on screen',()=>{
  assert.deepEqual(ads.map(a=>a.model).sort(),[...modelIds].sort())
  for(const ad of ads){
    const seconds=adSeconds(ad)
    assert.ok(seconds>=8 && seconds<=12,`${ad.model} ${seconds}`)
    assert.ok(ad.shots.every(s=>s.text && s.seconds>0))
    assert.ok(isBuiltIn(ad.rider))
    assert.equal(adPaint(ad).model,ad.model)
  }
})
test('the shots of an ad follow one another, then it is over',()=>{
  const ad={model:'duck',rider:'cat',shots:[{seconds:2,text:'a',move:'still'},{seconds:4,text:'b',move:'drive'}]}
  assert.deepEqual(shotAt(ad,0),{shot:ad.shots[0],at:0})
  assert.deepEqual(shotAt(ad,1.5),{shot:ad.shots[0],at:1.5})
  assert.deepEqual(shotAt(ad,3),{shot:ad.shots[1],at:1})
  assert.equal(shotAt(ad,6),undefined)
})
