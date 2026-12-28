import test from 'node:test'
import assert from 'node:assert/strict'
import {coastCourse as course} from '../rulesets/v26/coastCourse.ts'
import {Race,hz,solo} from '../src/game/race.ts'
import {coastLoop as b} from '../src/game/coast.ts'
import {nightMarket as c,bridgeLength,eastBlocks} from '../src/game/nightMarket.ts'

const turn=(p,q)=>Math.atan2(Math.sin(q-p),Math.cos(q-p))
const apart=(p,q)=>Math.hypot(p.x-q.x,p.z-q.z)
const metres=lap=>lap.reduce((sum,road)=>sum+road.length,0)
test('every B lap closes smoothly and both branches are about as long',()=>{
  for(const lap of b.laps)lap.forEach((road,i)=>{
    const p=road.sample(road.length),q=lap[(i+1)%lap.length].sample(0)
    assert.ok(apart(p,q)<1e-9)
    assert.ok(Math.abs(turn(p.yaw,q.yaw))<.05)
  })
  const [coast,,village,jump]=b.laps.map(metres)
  assert.ok(Math.abs(coast-village)<coast*.03,`${coast} ${village}`)
  assert.ok(jump<coast)
})
test('B crosses the B–C viaduct against C and lies on the links that C left open',()=>{
  const p=b.roads.viaduct,q=c.roads.eastBridge
  for(const d of [0,50,q.length])assert.ok(apart(p.sample(p.length-d),q.sample(d))<1e-6)
  assert.ok(Math.abs(b.roads.cliff.length-bridgeLength)<1e-6)
  const toB=c.closed.toB.sample(c.closed.toB.length),fromB=c.closed.fromB.sample(0)
  assert.ok(Math.abs(toB.x-b.roads.grid.sample(20).x)<1e-6)
  assert.ok(Math.abs(fromB.x-b.roads.foot.sample(0).x)<1e-6)
})
// The service lane has the same bends as district C's.
test('B bends are wide enough to drive',()=>{
  const narrow=new Set([b.roads.coast,b.roads.village])
  for(const [name,road] of Object.entries(b.roads))for(let d=.5;d<road.length;d+=.5){
    const radius=.5/Math.abs(turn(road.sample(d-.5).yaw,road.sample(d).yaw))
    assert.ok(radius>(road===b.roads.pit?10:narrow.has(road)?12:20),`${name} radius ${radius} at ${d}`)
  }
})
test('the two branches keep apart between the fork and the merge',()=>{
  const {coast,village}=b.roads
  for(let d=60;d<coast.length-60;d+=2)for(let e=60;e<village.length-60;e+=2)
    assert.ok(apart(coast.sample(d),village.sample(e))>16,`${d} ${e}`)
})
test('the road heads the same way at the fork and the merge, as the race course needs',()=>{
  for(const road of [b.roads.coast,b.roads.village])
    assert.ok(Math.abs(turn(road.sample(0).yaw,road.sample(road.length).yaw))<.01)
})
test('B passes outside the city blocks that it shares with C',()=>{
  for(const [name,road] of Object.entries(b.roads))for(let d=0;d<=road.length;d++){
    const p=road.sample(d),y=-p.x
    for(const [block,[west,north,east,south]] of Object.entries(eastBlocks)){
      const gap=Math.hypot(Math.max(west-p.z,0,p.z-east),Math.max(north-y,0,y-south))-road.width/2
      assert.ok(gap>2,`${name} at ${d} is ${gap} m from ${block}`)
    }
  }
})
test('the B race course is continuous on every lane and as long as the coast lap',()=>{
  assert.ok(Math.abs(course.length-metres(b.laps[0]))<1e-6)
  for(const x of [-4.8,-1.6,1.6,4.8])for(let d=1;d<=course.length+2;d++){
    const p=course.pose(d-1,x),q=course.pose(d,x)
    assert.ok(Math.hypot(p.x-q.x,p.height-q.height,p.z-q.z)<1.5,`${x} at ${d}`)
  }
})
test('both branches of district B take about the same time',()=>{
  let fork=0
  while(!course.split(fork))fork++
  let merge=fork
  while(course.split(merge))merge++
  const [coast,village]=[3.2,-3.2].map(x=>{
    const race=new Race({...solo(3,0,1,3),track:'coast-b'}),[car]=race.cars
    Object.assign(car,{startTick:0,d:race.trackLength+fork-1,x,aim:x,v:20,tire:100,temperature:80,pitNext:Infinity})
    const from=race.tick
    while(car.d<race.trackLength+merge+60)race.step()
    return (race.tick-from)/hz
  })
  assert.ok(Math.abs(coast-village)<1,`${coast} ${village}`)
})
