import test from 'node:test'
import assert from 'node:assert/strict'
import {Race,solo,hz} from '../src/game/race.ts'
import {forestCourse} from '../rulesets/v26/course.ts'
import {portCourse} from '../rulesets/v26/portCourse.ts'
import {nightMarketCourse} from '../rulesets/v26/nightMarketCourse.ts'
import {pitRules,shouldPit,pitLine} from '../rulesets/v26/pit.ts'
import {drawPart,fitPart,gearLimits,gearFloor} from '../rulesets/v26/pitParts.ts'
import {controlFactor} from '../rulesets/v26/race.ts'
import {parts,rollPart} from '../rulesets/v26/vehicles.ts'

// One lap in, just before the lane, with the given tire.
function approach({track,tire=10,laps=20,count=1}={}){
  const race=new Race({...solo(3,0,count,laps),...track?{track}:{}})
  race.cars.forEach((c,i)=>{
    const next=race.course.pit.entry+(track?3:8)*race.trackLength
    Object.assign(c,{startTick:0,d:next-100-9*i,pitNext:next,v:20,tire,temperature:80,x:4.8,aim:4.8})
  })
  return race
}
test('every circuit has a continuous lane with a box for every car',()=>{
  for(const c of [forestCourse,portCourse,nightMarketCourse]){
    const {pit}=c
    assert.ok(pit.exit>pit.entry&&pit.boxes.length===4)
    for(const [d,x] of [[pit.entry,pit.lane],[pit.exit-1e-6,pit.lane]]){
      const road=c.pose(d,x),lane=c.pose(d,x-pit.join,true)
      assert.ok(Math.hypot(road.x-lane.x,road.z-lane.z)<.15,c.id)
    }
    for(const box of pit.boxes){
      assert.ok(box>pitRules.blend&&box<pit.metres-pitRules.blend)
      assert.ok(Math.abs(pitLine(box,box,0,pit)-pit.box)<1e-9)
      for(const other of pit.boxes)if(other!==box)assert.ok(Math.abs(other-box)>=7)
    }
  }
})
test('a worn car stops for exactly three seconds and leaves on new cold tires',()=>{
  for(const track of [undefined,'industrial-a','coast-b','night-market-c']){
    const race=approach({track}),[c]=race.cars
    const log=[]
    race.events.on('OnPitEnter',()=>log.push('in'))
    race.events.on('OnPitExit',()=>log.push('out'))
    let still=0,fresh=0,last=c.d
    for(let i=0;i<40*hz&&!log.includes('out');i++){
      race.step()
      if(c.pit==='stop')still++
      if(c.pits&&!fresh)fresh=c.tire
      assert.ok(c.d>=last)
      last=c.d
    }
    assert.deepEqual(log,['in','out'])
    assert.ok(Math.abs(still/hz-pitRules.seconds)<.05,String(still))
    assert.ok(fresh>99.9)
    assert.ok(c.temperature<80)
    assert.equal(c.pits,1)
    assert.ok(c.d<c.pitNext&&c.pit==='')
  }
})
test('worn cars take the ring in district C, on the side of the pit lane',()=>{
  const c=nightMarketCourse
  let fork=0
  while(!c.split(fork))fork++
  for(const x of [-4.8,-1.6,1.6,4.8]){
    const race=approach({track:'night-market-c'}),[car]=race.cars
    const next=car.pitNext
    Object.assign(car,{d:next-c.pit.decide-20,x,aim:x})
    while(!car.pit&&car.d<next+5){
      race.step()
      if(c.split(car.d))assert.ok(car.x>0,`from ${x} at ${car.d}`)
    }
    assert.equal(car.pit,'in')
    assert.ok(car.pitFrom>3,String(car.pitFrom))
  }
})
test('drivers skip a stop they do not need or cannot repay',()=>{
  const wear=27/portCourse.length
  assert.equal(shouldPit(80,wear,8*portCourse.length,portCourse),false)
  assert.equal(shouldPit(30,wear,6*portCourse.length,portCourse),true)
  assert.equal(shouldPit(5,wear,100,portCourse),false)
  assert.equal(shouldPit(5,wear,1e4,{...portCourse,pit:undefined}),false)
})
test('a full field pits together without contact and comes out in one piece',()=>{
  const race=approach({track:'industrial-a',count:4})
  const boxed=new Set()
  for(let i=0;i<40*hz&&race.cars.some(c=>!c.pits||c.pit);i++){
    race.step()
    const inside=race.cars.filter(c=>c.pit)
    for(const c of inside)if(c.pit==='stop')boxed.add(c.id)
    for(const a of inside)for(const b of inside)if(a.id<b.id){
      const metres=Math.abs(race.gap(a.d-b.d))
      assert.ok(metres>3||Math.abs(a.x-b.x)>2,`${a.id} and ${b.id} overlap`)
    }
  }
  assert.equal(boxed.size,4)
  assert.ok(race.cars.every(c=>c.pits===1&&!c.pit))
})
test('a leaking duck is pumped up and its leak count starts over',()=>{
  const config=solo(3,0,4,10)
  config.cars[0].model='duck'
  const race=new Race(config),[c,...others]=race.cars
  const next=race.course.pit.entry+race.trackLength
  others.forEach(o=>{o.startTick=1e9})
  Object.assign(c,{startTick:0,d:next-100,pitNext:next,v:20,tire:10,x:4.8,aim:4.8,size:.4,hits:14})
  const sizes=new Set()
  let still=0
  while(c.pits===0||c.pit){race.step();sizes.add(c.size);still+=Number(c.pit==='stop')}
  assert.ok(Math.abs(still/hz-pitRules.duckSeconds)<.05,String(still))
  assert.deepEqual([...sizes],[.4,.55,.7,.85,1])
  assert.equal(c.hits,14)
  assert.equal(c.airHits,14)
})

test('a stop refills the skill without using up the regular jumps',()=>{
  for(const skill of ['dash','warp']){
    const config=solo(3,0,2,20)
    config.cars[0].skill=skill
    const race=new Race(config),[c,leader]=race.cars
    const lap=race.trackLength,next=race.course.pit.entry+8*lap
    Object.assign(leader,{startTick:0,d:next+900,pitNext:next+2*lap})
    // The regular jump is not due again until lap 11.
    Object.assign(c,{startTick:0,d:next-100,pitNext:next,v:20,tire:10,x:4.8,aim:4.8,energy:0,nextWarpLap:11})
    while(!c.pits)race.step()
    if(skill==='dash'){
      assert.equal(c.energy,100)
      continue
    }
    assert.equal(c.warpBonus,1)
    while(c.pit)race.step()
    for(let i=0;i<5*hz&&!c.jumpCount;i++)race.step()
    assert.equal(c.warpUses,1)
    assert.equal(c.jumpCount,1)
    assert.equal(c.warpBonus,0)
    assert.equal(c.nextWarpLap,11)
  }
})
test('a leaking duck stops for air once the lost speed costs more than the stop',()=>{
  const lap=portCourse.length,wear=20/lap,stop=pitRules.duckSeconds
  const flat=controlFactor(.4)
  assert.equal(shouldPit(95,wear,6*lap,portCourse,stop),false)
  assert.equal(shouldPit(95,wear,6*lap,portCourse,stop,controlFactor(1)),false)
  assert.equal(shouldPit(95,wear,6*lap,portCourse,stop,flat),true)
  assert.equal(shouldPit(95,wear,100,portCourse,stop,flat),false)
  // The same healthy tires: only the leaking duck turns in.
  for(const [model,size,stops] of [['duck',.4,1],['duck',1,0],['standard',1,0]]){
    const config=solo(3,0,1,20)
    config.cars[0].model=model
    const race=new Race(config),[c]=race.cars,next=race.course.pit.entry+race.trackLength
    Object.assign(c,{startTick:0,d:next-100,pitNext:next,serviceD:next-1000,v:20,tire:98,x:4.8,aim:4.8,size,hits:size<1?14:0})
    while(c.d<next+race.trackLength/2)race.step()
    assert.equal(c.pits,stops,model+' '+size)
  }
})
test('every stop fits one random part at half strength, the same one on each replay',()=>{
  const run=()=>{
    const race=approach({track:'industrial-a'}),[c]=race.cars,before=c.spec,drawn=[]
    race.events.on('OnPitPart',e=>drawn.push(e))
    while(!c.pits)race.step()
    return {c,before,drawn}
  }
  const a=run(),b=run()
  assert.equal(a.drawn.length,1)
  assert.deepEqual(a.drawn,b.drawn)
  assert.deepEqual(a.c.pitParts,b.c.pitParts)
  const {index,part}=drawPart(3,0,0)
  assert.equal(a.drawn[0].part,part.name)
  assert.equal(a.c.pitParts[0].name,part.name)
  const stat=parts[index].stat,key={accel:'power'}[stat]??stat
  assert.ok(a.c.spec[key]>a.before[key])
  // The part chosen in the garage stays on the car.
  assert.equal(a.c.spec.equipment.name,a.before.equipment.name)
})
test('parts are drawn evenly and stack up to a limit, side effects included',()=>{
  const count=parts.map(()=>0)
  for(let seed=0;seed<4000;seed++)count[drawPart(seed,seed%4,seed%3).index]++
  for(const n of count)assert.ok(Math.abs(n/4000-.2)<.03,String(count))
  for(const [index,p] of parts.entries()){
    const config=solo(3,index,1,20)
    const race=new Race(config),[c]=race.cars
    const best=rollPart(index,1)
    // The motor's small top speed bonus is the slowest to fill up.
    for(let i=0;i<40;i++)fitPart(c,index,{...best,bonus:p.max})
    assert.equal(c.gear[p.stat],gearLimits[p.stat])
    for(const key of Object.keys(gearLimits))assert.ok(c.gear[key]<=gearLimits[key]&&c.gear[key]>=gearFloor.wear,key)
    assert.equal(c.pitParts.at(-1).effect,'已達上限')
    // A limit below the best single part would cut parts chosen in the garage.
    assert.ok(gearLimits[p.stat]>=p.max)
  }
})
test('a growing car keeps its extra parts through later stages',()=>{
  const config=solo(3,0,1,10)
  config.cars[0].model='growth'
  const race=new Race(config),[c]=race.cars,last=c.stages.at(-1).spec.top
  fitPart(c,0,{...rollPart(0,1),bonus:10})
  assert.ok(c.stages.at(-1).spec.top>last)
  assert.equal(c.spec,c.stages[0].spec)
})
