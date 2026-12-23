import test from 'node:test'
import assert from 'node:assert/strict'
import {Race,solo,length} from '../src/game/race.ts'
import {plainFactor,plainRules} from '../rulesets/v26/skillBalance.ts'

test('the bonus without a skill grows as the race gets shorter',()=>{
  assert.equal(plainFactor(plainRules.short),plainRules.factor)
  assert.equal(plainFactor(plainRules.long),1)
  assert.equal(plainFactor(plainRules.long*3),1)
  let last=Infinity
  for(const laps of [1,3,5,7,10]){
    const factor=plainFactor(length*laps)
    assert.ok(factor<last)
    last=factor
  }
})

test('only cars without a skill get the bonus',()=>{
  const specs=[undefined,'warp','dash'].map(skill=>{
    const config=solo(5,0,2,3)
    if(skill)config.cars[0].skill=skill
    else delete config.cars[0].skill
    return new Race(config).cars[0].spec
  })
  const [plain,warp,dash]=specs,k=plainFactor(length*3)/100
  assert.deepEqual(warp,dash)
  for(const stat of ['top','power','turn'])assert.ok(Math.abs(plain[stat]/warp[stat]-1-plainRules[stat]*k)<1e-9)
  assert.ok(Math.abs(plain.equipment.wearRate/warp.equipment.wearRate-(1-plainRules.wear/100))<1e-9)
})
