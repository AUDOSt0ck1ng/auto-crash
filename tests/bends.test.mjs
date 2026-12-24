import test from 'node:test'
import assert from 'node:assert/strict'
import {Race,solo,hz} from '../src/game/race.ts'
import {forestCourse} from '../rulesets/v26/course.ts'
import {portCourse} from '../rulesets/v26/portCourse.ts'
import {nightMarketCourse} from '../rulesets/v26/nightMarketCourse.ts'
import {parts,rollPart,partFits,models,turbo} from '../rulesets/v26/vehicles.ts'

function portBends(){
  const found=new Map()
  for(let d=0;d<portCourse.length;d++){const b=portCourse.bend(d,1);found.set(b.start,b)}
  return [...found.values()]
}
// One car a few metres before a bend, warm and up to speed.
function entering(bend,{model='standard',x=0,back=1,v=25,part=0}={}){
  const config={...solo(3,part,1,5),track:'industrial-a'}
  config.cars[0].model=model
  const race=new Race(config),[c]=race.cars
  Object.assign(c,{startTick:0,d:race.trackLength+bend.start-back,pitNext:Infinity,v,tire:100,temperature:80,x,aim:x})
  return {race,c}
}
test('each course reports the bend a car is in, or else the next one',()=>{
  for(const course of [forestCourse,portCourse,nightMarketCourse])for(let d=0;d<course.length;d+=.5){
    const bend=course.bend(d,1),runway=course.runway(d,1)
    assert.ok(bend.metres>0&&bend.angle>0&&Math.abs(bend.outward)===1)
    if(runway<=0){
      assert.ok(d>=bend.start-1&&d<=bend.start+bend.metres+1,`${course.id} ${d}`)
    }
  }
  assert.deepEqual(forestCourse.bend(0,0).angle,Math.PI)
  const directions=new Set(portBends().map(b=>b.outward))
  assert.equal(directions.size,2)
})
test('cars drift through wide harbor bends towards the outside, but not where the road divides',()=>{
  const wide=portBends().filter(b=>!b.split&&b.angle>1.5)
  assert.ok(wide.length>=3)
  for(const bend of wide){
    const x=-4.8*bend.outward,{race,c}=entering(bend,{x})
    while(c.d<race.trackLength+bend.start+bend.metres*.6)race.step()
    assert.equal(c.drifts,1,`bend at ${bend.start}`)
    assert.ok((c.x-x)*bend.outward>.5)
    while(c.curve)race.step()
    assert.equal(c.drifting,false)
    assert.equal(c.spins+c.walls,0)
  }
  for(const bend of portBends().filter(b=>b.split)){
    const {race,c}=entering(bend,{x:3.2})
    while(c.d<race.trackLength+bend.start+bend.metres)race.step()
    assert.equal(c.drifts,0)
  }
})
test('drivers head for the inside of the bend ahead, whichever way it turns',()=>{
  const bends=portBends().filter(b=>!b.split&&portCourse.runway(b.start-45,1)>40)
  for(const outward of [-1,1]){
    const bend=bends.filter(b=>b.outward===outward).sort((a,b)=>b.angle-a.angle)[0]
    const {race,c}=entering(bend,{back:45})
    // Compare with the mirrored bend, so only the direction differs.
    const {race:other,c:mirrored}=entering(bend,{back:45})
    const flipped={...portCourse,bend:(d,x)=>({...portCourse.bend(d,x),angle:Math.PI,outward:-outward})}
    Object.defineProperty(race,'course',{value:{...portCourse,bend:(d,x)=>({...portCourse.bend(d,x),angle:Math.PI})}})
    Object.defineProperty(other,'course',{value:flipped})
    for(let i=0;i<hz/2;i++){race.step();other.step()}
    assert.ok(c.aim*outward<0,`${outward} ${c.aim}`)
    assert.ok(mirrored.aim*outward>0)
  }
})
test('turbo top speed counts outside bends only',()=>{
  const bend=portBends().find(b=>!b.split&&b.angle>2)
  const run=boostLeft=>{
    const {race,c}=entering(bend,{model:'jeep',part:4,x:1.6})
    while(!c.curve)race.step()
    Object.assign(c,{boostLeft,v:22,temperature:80,tire:100})
    race.step()
    return c
  }
  const on=run(turbo.seconds*hz),off=run(0)
  assert.ok(on.boost&&!off.boost&&on.curve)
  assert.equal(on.target,off.target)
})
test('parts are fitted to the car that carries them',()=>{
  assert.deepEqual(Object.keys(partFits).sort(),Object.keys(models).sort())
  for(const model of Object.keys(models))for(let index=0;index<parts.length;index++)for(let seed=0;seed<50;seed++){
    const plain=rollPart(index,seed),p=rollPart(index,seed,model),fit=partFits[model]
    assert.equal(p.bonus,Math.round(plain.bonus*(fit.bonus?.[index]??1)))
    assert.equal(p.penalty,Math.round(plain.penalty*(fit.penalty??1)))
    assert.equal(p.grade,plain.grade)
    assert.ok(p.effect.includes('+'+p.bonus+'%'))
  }
})
