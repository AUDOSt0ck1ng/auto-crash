import test from 'node:test'
import assert from 'node:assert/strict'
import {sample,straight,length,half,gridPosition,validateOval,runway,progressScale} from '../src/game/track.ts'
import definition from '../rulesets/v26/tracks/forest-circuit.json' with {type:'json'}
import {record} from '../forest-review/replay.mjs'
import original from '../forest-review/replay.json' with {type:'json'}

test('ruleset 13 seed 42 keeps exact rankings, finish times, impacts and skill events',()=>{
  assert.deepEqual(record,original)
})
test('straight, bend and next straight meet at both curbs and timing line',()=>{
  for(const d of [0,straight,half,half+straight,length]){
    for(const x of [-7.5,0,7.5]){
      const a=sample(d-1e-6,x),b=sample(d+1e-6,x)
      assert.ok(Math.hypot(a.x-b.x,a.z-b.z)<3e-6)
      assert.ok(Math.hypot(a.tx-b.tx,a.tz-b.tz)<1e-6)
    }
  }
  assert.deepEqual(sample(0),sample(length))
  assert.deepEqual(sample(-5),sample(length-5))
  assert.equal(gridPosition(0),-2.4)
  assert.equal(gridPosition(length),length)
  assert.equal(runway(half+52),80)
  assert.ok(progressScale(-4.8)>1 && progressScale(4.8)<1)
})
test('the original replay version rejects incompatible geometry',()=>{
  for(const bad of [null,{}, {...definition,version:2},{...definition,segments:[]},
    {...definition,segments:definition.segments.map(s=>({...s,radius:32}))}]){
    assert.throws(()=>validateOval(bad))
  }
})