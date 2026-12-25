import test from 'node:test'
import assert from 'node:assert/strict'
import {Race,hz} from '../src/game/race.ts'
import {drawGrid} from '../src/garage/gridDraw.ts'
import {modelIds} from '../src/game/modelIds.ts'
import {createRecord,parseRecord,checkRecord} from '../src/history/history.ts'
import {chaosConfig,chaosTrack,chaosTracks,rollCount} from '../src/game/chaos.ts'
import {knock} from '../rulesets/v26/bumper.ts'
import {launch} from '../rulesets/v26/flight.ts'
import {dashTarget} from '../rulesets/v26/dash.ts'

const setup=(seed=1,laps=1,chaos)=>{
  const config=chaosConfig(seed,laps,{model:modelIds[seed%6],part:seed%5})
  return {...config,track:'industrial-a',grid:drawGrid(seed,8).grid,...chaos?{chaos}:{}}
}
// Everyone but car 0 is parked on the last straight.
function alone(d,x,seed=1){
  const race=new Race(setup(seed,3)),[c,...rest]=race.cars
  race.tick=3*hz
  race.pads=[]
  for(const o of race.cars)o.startTick=0
  rest.forEach((o,i)=>Object.assign(o,{d:1100+12*i,v:0}))
  Object.assign(c,{d,x,aim:x,v:30,temperature:80})
  return {race,c,rest}
}
// The road divides from 130 to 404 m.
const inner=c=>c.box.width/2-1e-6

test('the harbour is open to chaos races, the night market is not',()=>{
  assert.equal(chaosTrack('industrial-a'),'industrial-a')
  assert.equal(chaosTrack('night-market-c'),'forest')
  assert.equal(chaosTrack(undefined),'forest')
  assert.equal(new Race(setup()).course.id,'industrial-a')
  assert.ok(rollCount(chaosTracks['industrial-a'].laps,25,'industrial-a')>=3)
})
test('every pad lies on a lane of the lap, three for each one in the forest',()=>{
  assert.equal(new Race(setup()).pads.length,9)
  assert.equal(new Race(setup(1,1,{pads:0})).pads.length,0)
  const {pads,trackLength}=new Race(setup(1,1,{pads:8}))
  assert.equal(pads.length,24)
  pads.forEach((pad,i)=>{
    assert.ok(pad.d>=100 && pad.d<trackLength && [-4.8,-1.6,1.6,4.8].includes(pad.x))
    assert.ok(pads.every((other,j)=>i===j || other.x!==pad.x || Math.abs(other.d-pad.d)>=10),`${pad.d}/${pad.x}`)
  })
})
test('a thrown car bounces off the divider and stays on its branch',()=>{
  for(const side of [1,-1]){
    const {race,c}=alone(270,1.6*side)
    c.sideSpeed=-14*side
    knock(c,false,14)
    let back=false
    while(c.knock){
      race.step()
      assert.ok(c.x*side>=inner(c),`${c.x}`)
      back||=c.sideSpeed*side>0
    }
    assert.ok(back && c.walls>=1)
  }
})
test('a flight that starts or ends where the road divides keeps to its side',()=>{
  for(const d of [140,300,395,430])for(const side of [1,-1])for(let seed=1;seed<=10;seed++){
    const {race,c}=alone(d,1.6*side,seed)
    launch(c,race)
    assert.ok(c.airToX*side>0,`${d} ${side} ${seed}`)
    while(c.air){race.step();assert.ok(c.x*side>0)}
  }
})
test('a dash never locks on to a rival on the other branch',()=>{
  const {race,c}=alone(300,1.6),foe=race.cars[4]
  Object.assign(foe,{d:320,v:20,x:-1.6,aim:-1.6})
  assert.equal(dashTarget(c,race),undefined)
  Object.assign(foe,{x:1.6,aim:1.6})
  assert.equal(dashTarget(c,race),foe)
})
test('spikes and storms come up ahead of the field and leave a way through each branch',()=>{
  let split=0
  for(let seed=1;seed<=40;seed++)for(const id of ['spikes','springs']){
    const race=new Race(setup(seed,3,{dice:Array(8).fill(id),every:20}))
    // Puts the field anywhere on the lap, also just before the line.
    race.tick=20*hz
    race.cars.forEach((c,i)=>Object.assign(c,{startTick:0,d:40*seed+6*i,v:0}))
    while(!race.fate || (id==='spikes'?!race.fate.lanes.length:!race.fate.boards.length))race.step()
    const {fate,course,trackLength:length}=race
    const reach=d=>Math.min(...race.cars.map(c=>((d-c.d)%length+length)%length))
    if(id==='spikes'){
      assert.ok(reach(fate.at)<=320,`${seed}: ${reach(fate.at)}`)
      if(course.split(fate.at)){split++;assert.ok(fate.lanes[0]*fate.lanes[1]<0)}
    }else{
      for(const {d,x} of fate.boards){
        assert.ok(d>=70 && d<length)
        if(course.split(d))assert.equal(fate.boards.filter(b=>b.d===d && b.x*x>0).length,1)
      }
    }
  }
  assert.ok(split>0)
})
test('a car sent back loses at most a lap of the forest, and never a lap of the harbour',()=>{
  let far=0,near=0
  // Any further on, the cars would be on the last lap, where nothing is rolled.
  for(let seed=1;seed<=35;seed++){
    const race=new Race(setup(seed,3,{dice:Array(8).fill('back'),every:20}))
    race.tick=20*hz
    race.cars.forEach((c,i)=>Object.assign(c,{startTick:0,d:race.trackLength+40*seed+8*i,v:0}))
    while(!race.fate?.verdict){race.step();assert.ok(race.tick<30*hz,`${seed}`)}
    const c=race.cars[race.fate.carId]
    if(race.fate.verdict!=='denied')continue
    let before=c.d
    while(c.held){before=c.d;race.step()}
    const lap=race.trackLength,lost=before-c.d
    assert.equal(Math.floor(c.d/lap),Math.floor(before/lap),`${seed}`)
    if(before%lap>560){far++;assert.ok(lost>425 && lost<=491,`${seed}: ${lost}`)}
    else if(before%lap<480){near++;assert.ok(c.d%lap<62,`${seed}: ${c.d%lap}`)}
  }
  assert.ok(far && near,`${far} ${near}`)
})
test('harbour races finish with sane values and replay the same',async()=>{
  for(let seed=1;seed<=12;seed++){
    const config=setup(seed,2,seed%2?undefined:{pads:8,rush:2.5,speed:230,slide:1.5})
    const run=()=>{
      const race=new Race(structuredClone(config))
      while(!race.done){
        race.step()
        assert.ok(race.tick<400*hz,`seed ${seed} never ends`)
        if(race.tick%10)continue
        for(const c of race.cars){
          assert.ok([c.d,c.v,c.x,c.sideSpeed,c.tire].every(Number.isFinite),`seed ${seed}`)
          assert.ok(c.pit || Math.abs(c.x)<=c.edge+1e-6,`seed ${seed}: x ${c.x}`)
          assert.ok(c.pit || !race.course.split(c.d) || Math.abs(c.x)>=inner(c),`seed ${seed}: on the divider at ${c.d}`)
        }
      }
      return race
    }
    const race=run()
    if(seed>2)continue
    const record=createRecord(config,race),read=await checkRecord(parseRecord(JSON.parse(JSON.stringify(record))))
    assert.equal(read.config.track,'industrial-a')
    assert.deepEqual(createRecord(read.config,run()).results,record.results)
  }
})
