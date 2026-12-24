import test from 'node:test'
import assert from 'node:assert/strict'
import {nightMarket as c,bridges,bridgeLength,fairway} from '../src/game/nightMarket.ts'
import {nightMarketCourse as course} from '../rulesets/v26/nightMarketCourse.ts'
import {Race,solo,hz} from '../src/game/race.ts'
import {industrialLoop as a} from '../src/game/industrialLoop.ts'

const turn=(p,q)=>Math.atan2(Math.sin(q-p),Math.cos(q-p))
function connects(first,second){
  const p=first.sample(first.length),q=second.sample(0)
  assert.ok(Math.hypot(p.x-q.x,p.z-q.z)<1e-9)
  assert.ok(Math.abs(turn(p.yaw,q.yaw))<.05)
}
test('every C lap closes, crosses each bridge once and avoids closed links',()=>{
  for(const lap of c.laps){
    lap.forEach((road,i)=>connects(road,lap[(i+1)%lap.length]))
    for(const bridge of bridges)assert.equal(lap.filter(road=>road===bridge).length,1)
    assert.ok(lap.every(road=>!Object.values(c.closed).includes(road)))
  }
  const [ring,market,,jump]=c.laps.map(lap=>lap.reduce((l,road)=>l+road.length,0))
  assert.ok(Math.abs(ring-market)<ring*.03)
  assert.ok(jump<ring)
})
test('C shares the A–C bridge, its bends and the open links with district A',()=>{
  const p=c.roads.westBridge,q=a.roads.bridge
  for(const d of [0,50,q.length]){
    const s=q.sample(d),t=p.sample(p.length-d)
    assert.ok(Math.hypot(s.x-t.x,s.z-t.z)<1e-6)
  }
  for(const bridge of bridges)assert.ok(Math.abs(bridge.length-bridgeLength)<1e-6)
  connects(c.closed.fromA,c.roads.grid)
  connects(c.roads.shore,c.closed.toB)
  connects(c.closed.fromB,c.roads.ring)
  connects(c.roads.main,c.closed.toA)
})
test('C cars turn smoothly and bends stay as wide as in district A',()=>{
  const tight=new Set([c.roads.market,c.roads.pit])
  for(const [name,road] of Object.entries(c.roads)){
    let last
    for(let d=.3;d<road.length;d+=.3){
      const step=turn(road.sample(d-.3).yaw,road.sample(d).yaw)
      if(last!==undefined)assert.ok(Math.abs(step-last)<.02,`${name} at ${d}`)
      if(!tight.has(road))assert.ok(Math.abs(step)<.3/20,`${name} radius ${.3/Math.abs(step)} at ${d}`)
      last=step
    }
  }
})
test('the freight road meets the race track only under the viaduct',()=>{
  const {freight}=c.closed
  for(const [name,road] of Object.entries(c.roads)){
    if(road===c.roads.eastBridge)continue
    for(let d=0;d<=freight.length;d+=2)for(let e=0;e<=road.length;e+=2){
      const p=freight.sample(d),q=road.sample(e)
      assert.ok(Math.hypot(p.x-q.x,p.z-q.z)>(freight.width+road.width)/2+2,`${name} at ${e}`)
    }
  }
})
test('the feeder keeps to the middle of both opening spans',()=>{
  const near=(bridge)=>{
    const mid=bridge.sample(bridge.length/2)
    let best=Infinity
    for(let d=0;d<fairway.length;d++){
      const p=fairway.sample(d)
      best=Math.min(best,Math.hypot(p.x-mid.x,p.z-mid.z))
    }
    return best
  }
  assert.ok(near(c.roads.harbour)<1)
  assert.ok(near(c.roads.westBridge)<1)
  assert.ok(near(c.roads.eastBridge)>150)
})
test('the race follows the drawn roads without jumps, and starts at the line',()=>{
  const start=course.pose(0,0)
  assert.ok(Math.abs(start.z-c.finish)<1e-6&&Math.abs(start.x)<1e-6)
  for(const x of [3.2,-3.2]){
    let last=course.pose(0,x)
    for(let d=.5;d<=course.length;d+=.5){
      const p=course.pose(d,x)
      assert.ok(Math.hypot(p.x-last.x,p.z-last.z,p.height-last.height)<.7,`${x} at ${d}`)
      last=p
    }
  }
})
test('both branches of district C take about the same time',()=>{
  let fork=0
  while(!course.split(fork))fork++
  let merge=fork
  while(course.split(merge))merge++
  const [ring,market]=[3.2,-3.2].map(x=>{
    const race=new Race({...solo(3,0,1,3),track:'night-market-c'}),[car]=race.cars
    Object.assign(car,{startTick:0,d:race.trackLength+fork-1,x,aim:x,v:20,tire:100,temperature:80,pitNext:Infinity})
    const from=race.tick
    while(car.d<race.trackLength+merge+60)race.step()
    return (race.tick-from)/hz
  })
  assert.ok(Math.abs(ring-market)<1,`${ring} ${market}`)
})
