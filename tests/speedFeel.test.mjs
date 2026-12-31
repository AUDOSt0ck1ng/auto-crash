import test from 'node:test'
import assert from 'node:assert/strict'
import {chaseFeel,surge,clearRadius,dashClearRadius} from '../src/rendering/effects/speedFeel.ts'

test('the faster the car, the wider and lower the view, and standing still shows nothing',()=>{
  const still=chaseFeel(0,0)
  assert.deepEqual([still.edge,still.wind,still.tremble,still.height],[0,0,0,1])
  let last=still
  for(let v=1;v<=60;v++){
    const now=chaseFeel(v,0)
    assert.ok(now.fov>=last.fov&&now.height<=last.height&&now.wind>=last.wind&&now.edge>=last.edge)
    last=now
  }
  assert.ok(last.edge<.5&&chaseFeel(39,1).edge===1)
  assert.ok(chaseFeel(60,1).fov<90)
})
test('less motion keeps the view still at any speed',()=>{
  assert.deepEqual(chaseFeel(0,0,true),chaseFeel(55,1,true))
})
test('the camera falls back on a surge and closes up under braking, within limits',()=>{
  assert.equal(surge(30,30),0)
  assert.ok(surge(35,25)>0&&surge(20,30)<0)
  assert.ok(surge(60,0)<=1.7&&surge(0,60)>=-1)
})
test('edge blur: none standing still, never less with more speed, clear at top speed, full in a dash',()=>{
  assert.equal(chaseFeel(0,0).blur,0)
  assert.equal(chaseFeel(10,0).blur,0)
  let last=0
  for(let v=0;v<=60;v++){
    const {blur,vignette}=chaseFeel(v,0)
    assert.ok(blur>=last&&blur<=1&&vignette<=blur)
    last=blur
  }
  assert.ok(chaseFeel(39,0).blur>=.5)
  assert.equal(chaseFeel(39,1).blur,1)
  assert.equal(chaseFeel(25,1).blur,1)
  assert.ok(chaseFeel(39,1).vignette<.5)
})
test('less motion never blurs or darkens the view',()=>{
  for(const v of [0,20,39,60])for(const dash of [0,.5,1]){
    const {blur,vignette}=chaseFeel(v,dash,true)
    assert.deepEqual([blur,vignette],[0,0])
  }
})
test('sharp centre: as wide as ever without a dash, narrower the stronger the dash',()=>{
  assert.deepEqual([clearRadius,dashClearRadius],[.3,.15])
  for(let v=0;v<=60;v+=5)assert.equal(chaseFeel(v,0).clear,.3)
  assert.equal(chaseFeel(39,1).clear,.15)
  assert.ok(chaseFeel(39,.5).clear<.3)
  for(const v of [0,25,39,60]){
    let last=Infinity
    for(let dash=0;dash<=1;dash+=.05){
      const {clear}=chaseFeel(v,dash)
      assert.ok(clear<=last&&clear>=.15)
      last=clear
    }
  }
  for(const dash of [0,.5,1])assert.equal(chaseFeel(39,dash,true).clear,.3)
})
