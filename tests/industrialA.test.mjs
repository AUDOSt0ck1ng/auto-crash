import test from 'node:test'
import assert from 'node:assert/strict'
import {industrialA as a} from '../src/game/industrialA.ts'

import {bridgeProfile,bridgeRise,rampLength,industrialLoop} from '../src/game/industrialLoop.ts'

const r=a.roads
function connects(first,second){
  const p=first.sample(first.length),q=second.sample(0)
  assert.deepEqual([p.x,p.z],[q.x,q.z])
  assert.ok(Math.cos(p.yaw-q.yaw)>Math.cos(.05))
}
test('A branches join the same open entry and exit, including the jump',()=>{
  for(const path of [...Object.values(a.branches).map(branch=>[branch]),a.shortcut]){
    const chain=[r.entry,...path,r.approach]
    for(let i=1;i<chain.length;i++)connects(chain[i-1],chain[i])
  }
  for(const road of [r.pit,r.main]){
    connects(r.approach,road)
    connects(road,r.departure)
  }
  assert.equal(a.exit.z,510)
  assert.equal(a.jump.length,50)
  assert.ok(a.shortcut.reduce((l,s)=>l+s.length,0)<r.middle.length)
})
test('A sample stays on the module and uses the forest lateral convention',()=>{
  assert.deepEqual(r.entry.sample(-1,3),{x:3,z:0,yaw:0})
  assert.deepEqual(r.departure.sample(999),a.exit)
  for(const road of Object.values(r)){
    for(let i=0;i<road.length;i++){
      const p=road.sample(i),q=road.sample(i,7)
      assert.ok(Math.abs(Math.hypot(p.x-q.x,p.z-q.z)-7)<1e-8)
    }
  }
})

test('cars turn smoothly through every bend instead of in steps',()=>{
  // 0.3 m is one frame at the garage's cruising speed. Entering a tight bend may add about one degree.
  for(const road of Object.values(industrialLoop.roads)){
    let last,before
    for(let d=0;d<=road.length;d+=.3){
      const {yaw}=road.sample(d)
      const turn=last===undefined?undefined:Math.atan2(Math.sin(yaw-last),Math.cos(yaw-last))
      if(before!==undefined)assert.ok(Math.abs(turn-before)<.02,`${d}: ${before} to ${turn}`)
      last=yaw
      before=turn
    }
  }
})

test('A laps cross the bridge once, bypass closed links and return to the grid',()=>{
  const {roads,closed,laps}=industrialLoop
  for(const lap of laps){
    assert.equal(lap.filter(s=>s===roads.bridge).length,1)
    assert.ok(lap.every(s=>!Object.values(closed).includes(s)))
    for(let i=0;i<lap.length;i++)connects(lap[i],lap[(i+1)%lap.length])
    assert.equal(lap.filter(s=>s===roads.entry).length,1)
  }
  connects(roads.approach,closed.toB)
  connects(closed.departureB,closed.beyondB)
})

test('bridge deck meets level banks and vehicle pitch follows the slope',()=>{
  const {length}=industrialLoop.roads.bridge
  for(const d of [0,length])assert.deepEqual(bridgeProfile(d),{height:0,pitch:0})
  assert.equal(bridgeProfile(length/2).height,bridgeRise)
  for(let d=1;d<length;d++){
    const {height,pitch}=bridgeProfile(d)
    const grade=(bridgeProfile(d+.01).height-bridgeProfile(d-.01).height)/.02
    assert.ok(Math.abs(Math.tan(pitch)-grade)<.0002)
    if(d>=rampLength&&d<=length-rampLength)assert.deepEqual({height,pitch},{height:bridgeRise,pitch:0})
    assert.ok(Math.abs(bridgeProfile(length-d).height-height)<1e-9)
    assert.ok(height>0&&height<=bridgeRise)
  }
})

import {plateauHeight,plateauProfile} from '../src/rendering/maps/industrialTerrain.ts'

test('the full width of each branch and the jump are on the plateau',()=>{
  for(const road of [...Object.values(a.branches),a.jump]){
    for(let i=0;i<=Math.ceil(road.length);i++){
      for(const offset of [-7.5,0,7.5]){
        const p=road.sample(i,offset)
        assert.ok(Math.abs(plateauHeight(p.z,p.x)-13)<.01)
      }
    }
  }
  assert.ok(plateauProfile(110,0,0).pitch>0)
  assert.ok(plateauProfile(390,0,0).pitch<0)
  assert.equal(plateauHeight(30,0),0)
  assert.equal(plateauHeight(449,-112),0)
})

import {roadLamps} from '../src/rendering/maps/industrialLights.ts'
import {portCourse} from '../rulesets/v26/portCourse.ts'

test('street lamps line the whole circuit and reach over the road',()=>{
  const lamps=roadLamps([],()=>false)
  const lit=[]
  for(let d=0;d<portCourse.length;d+=2)for(const x of [3.2,-3.2]){
    const p=portCourse.pose(d,x)
    lit.push(Math.min(...lamps.map(l=>Math.hypot(l.x-p.x,l.z-p.z))))
  }
  assert.ok(Math.max(...lit)<42,String(Math.max(...lit)))
  for(const {x,z,yaw} of lamps){
    // The arm extends along the model's forward axis. Its tip must be nearer to the road than its post.
    const near=(px,pz)=>{
      let best=Infinity
      for(let d=0;d<portCourse.length;d+=1)for(const side of [3.2,-3.2]){
        const p=portCourse.pose(d,side)
        best=Math.min(best,Math.hypot(p.x-px,p.z-pz))
      }
      return best
    }
    assert.ok(near(x+3*Math.sin(yaw),z+3*Math.cos(yaw))<near(x,z)-1.5,`lamp at ${x}, ${z}`)
  }
})
test('a blocked spot gets no lamp',()=>{
  assert.ok(roadLamps([],(x,z)=>x>0&&z<150).every(l=>l.height!==undefined||l.x<=0||l.z>=150))
})
