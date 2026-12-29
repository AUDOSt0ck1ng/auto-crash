import test from 'node:test'
import assert from 'node:assert/strict'
import {carFits,fitRuleset,fitWords,gradesOf,partFit} from '../src/garage/trackFit.ts'
import {distances,grade,grades} from '../tools/track-fit.mjs'
import {modelIds} from '../src/game/modelIds.ts'
import {parts} from '../src/game/vehicles.ts'
import {solo} from '../src/game/race.ts'
import {trackIds} from '../rulesets/v26/courses.ts'

test('every car and part has a grade on every circuit, for the current rules',()=>{
  assert.equal(fitRuleset,solo(0,0).version,'new rules: run npm run fit')
  for(const track of ['forest',...trackIds])for(const laps of [1,3,6,15,30]){
    const place={track,laps}
    assert.deepEqual(carFits(place).map(c=>c.model),modelIds)
    for(const {model,grade} of carFits(place)){
      assert.ok(fitWords[grade-1],`${track} ${model}`)
      for(let part=0;part<parts.length;part++)assert.ok(fitWords[partFit(place,model,part)-1],`${track} ${model} ${part}`)
    }
  }
})
test('the grades come from the measured distance nearest to the race',()=>{
  for(const {track,distance,laps} of distances){
    const long=distances.find(d=>d.track===track && d.distance==='long').laps
    assert.equal(gradesOf({track,laps}),gradesOf({track,laps:distance==='short'?1:30}))
    assert.notEqual(gradesOf({track,laps:3}),gradesOf({track,laps:long}))
  }
  assert.equal(gradesOf({track:'forest',laps:9}),gradesOf({track:'forest',laps:3}))
  assert.equal(gradesOf({track:'forest',laps:10}),gradesOf({track:'forest',laps:15}))
})
test('grades rise with the share of wins, and each part counts the same for its car',()=>{
  assert.deepEqual([0,.15,.25,.3,.4,1].map(grade),[1,2,3,4,5,5])
  // One part always wins, however rarely it was dealt.
  const counts=modelIds.map(()=>parts.map((_,i)=>i?[0,1000]:[10,10]))
  assert.deepEqual(grades(counts)[modelIds[0]],{car:grade(1/parts.length),parts:parts.map((_,i)=>i?1:5)})
})
