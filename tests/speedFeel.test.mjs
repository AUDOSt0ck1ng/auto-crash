import test from 'node:test'
import assert from 'node:assert/strict'
import {chaseFeel,surge} from '../src/rendering/speedFeel.ts'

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
