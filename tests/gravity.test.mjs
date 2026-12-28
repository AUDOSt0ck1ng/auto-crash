import test from 'node:test'
import assert from 'node:assert/strict'
import {Race,solo,hz} from '../src/game/race.ts'
import {gravity} from '../rulesets/v26/gravity.ts'
import {forestCourse} from '../rulesets/v26/course.ts'
import {portCourse} from '../rulesets/v26/portCourse.ts'
import {nightMarketCourse} from '../rulesets/v26/nightMarketCourse.ts'
import {courseOf} from '../rulesets/v26/courses.ts'

// A straight road with one constant slope, to show that any course gets the same physics.
function ramp(grade,{bendAt=Infinity}={}){
  const pitch=Math.atan(grade)
  return {...forestCourse,id:'ramp',drift:false,
    runway:d=>bendAt-d,
    progress:()=>1,
    entryRadius:()=>8,
    pitch:()=>pitch,
    drop:d=>Number.isFinite(bendAt)?-(bendAt-d)*Math.sin(pitch):0
  }
}
function drive(course,{model='standard',seconds=12,v=0}={}){
  const config=solo(1,0,1,30)
  config.cars[0].model=model
  const race=new Race(config),car=race.cars[0]
  Object.defineProperty(race,'course',{value:course})
  car.v=v
  let braked=Infinity,hard=0
  for(let i=0;i<seconds*hz;i++){
    race.step()
    if(car.earlyBrake)braked=Math.min(braked,car.d)
    if(car.braking)hard++
  }
  return {car,braked,hard}
}
test('slopes change acceleration and top speed on any course',()=>{
  const [down,flat,up]=[-.2,0,.2].map(grade=>drive(ramp(grade),{seconds:2}).car.v)
  assert.ok(down>flat&&flat>up)
  const pull=gravity.g*gravity.strength*Math.sin(Math.atan(.2))
  assert.ok(Math.abs((flat-up)/2-pull)<.05)
  const [fast,level,slow]=[-.2,0,.2].map(grade=>drive(ramp(grade)).car.v)
  assert.ok(fast>level*1.02&&slow<level*.98)
})
test('low power for the weight loses a larger share of its top speed uphill',()=>{
  const share=model=>drive(ramp(.2),{model}).car.v/drive(ramp(0),{model}).car.v
  assert.ok(share('jeep')<share('motorcycle'))
})
test('drivers brake earlier downhill and later uphill',()=>{
  const [down,flat,up]=[-.25,0,.25].map(grade=>drive(ramp(grade,{bendAt:400}),{v:39}).braked)
  assert.ok(down<flat&&flat<up,[down,flat,up].join())
})
test('leaving a descent coasts back to flat top speed without hard braking',()=>{
  const slope=ramp(-.25),level=ramp(0)
  const course={...level,pitch:d=>d<300?slope.pitch():0}
  const {car,hard}=drive(course,{seconds:15})
  assert.equal(hard,0)
  assert.ok(Math.abs(car.v-car.spec.top)<car.spec.top*.05)
})
test('the forest is flat and city lookups follow their roads',()=>{
  assert.equal(courseOf(),forestCourse)
  assert.throws(()=>courseOf('toString'),/Invalid circuit/)
  for(const c of [portCourse,nightMarketCourse])for(const x of [-3.2,3.2]){
    let climbed=0
    for(let d=0;d<c.length;d++){
      const {height,pitch}=c.pose(d,x)
      assert.ok(Math.abs(c.pitch(d,x)-pitch)<1e-9)
      climbed+=Math.tan(pitch)/c.progress(d,x)
      assert.ok(Number.isFinite(c.drop(d,x))&&height>=0)
      if(c.runway(d,x)===0)assert.equal(c.drop(d,x),0)
    }
    // One lap returns to the starting height.
    assert.ok(Math.abs(climbed)<.5,String(climbed))
  }
  for(let d=0;d<forestCourse.length;d+=10)assert.equal(forestCourse.pose(d,0).height,0)
})
test('city races with gravity finish and replay identically',()=>{
  const run=(seed,track)=>{
    const race=new Race({...solo(seed,0),laps:2,track})
    while(!race.done&&race.tick<300*hz)race.step()
    assert.ok(race.done)
    return race.cars.map(c=>[c.time,c.tire,c.hits])
  }
  for(const track of ['industrial-a','coast-b','night-market-c'])for(const seed of [1,2,3])assert.deepEqual(run(seed,track),run(seed,track))
})
