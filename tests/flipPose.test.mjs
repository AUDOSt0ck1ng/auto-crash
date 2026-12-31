import test from 'node:test'
import assert from 'node:assert/strict'
import {demoClock,flipPose} from '../src/rendering/vehicles/flipPose.ts'

test('行駛展示先跑完原本八秒的動作，再翻一圈後重來',()=>{
  for(const time of [0,2,4,6,7.9])assert.deepEqual(demoClock(time),{drive:time,flip:0})
  const mid=demoClock(9.1)
  assert.equal(mid.drive,8)
  assert.ok(Math.abs(mid.flip-.5)<1e-9)
  const again=demoClock(10.2+2)
  assert.ok(Math.abs(again.drive-2)<1e-9)
  assert.equal(again.flip,0)
})

test('翻轉時車身不穿過地面，起訖都回到原位',()=>{
  for(const [width,height] of [[3,1.5],[2.6,2.5],[4.5,4.8],[1,2]])for(const side of [-1,1]){
    for(let i=0;i<=100;i++){
      const {x,y,roll}=flipPose(i/100,side,width,height)
      for(const cx of [-width/2,width/2])for(const cy of [0,height]){
        assert.ok(y+cx*Math.sin(roll)+cy*Math.cos(roll)>-.02,`${width}x${height} 在 ${i}%`)
      }
      // The middle of the body stays over the turntable.
      assert.ok(Math.abs(x-height/2*Math.sin(roll))<1e-9)
    }
    const end=flipPose(1,side,width,height)
    assert.ok(Math.abs(end.x)+Math.abs(end.y)<1e-9)
  }
})
