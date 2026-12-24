import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,writeFileSync} from 'node:fs'
import {Race,solo} from '../src/game/race.ts'
import {modelIds} from '../src/game/modelIds.ts'

// Racing results captured before chaos mode existed. Regenerate with UPDATE_BASELINE=1 only after a
// deliberate change to the v26 racing rules.
const fixture=new URL('./fixtures/race-v26.json',import.meta.url)
const skills=[undefined,'warp','dash']
function baselineConfigs(){
  const configs=[]
  for(const track of [undefined,'industrial-a'])for(let count=1;count<=4;count++)for(let seed=1;seed<=3;seed++){
    const n=configs.length,config=solo(seed,n%5,count,track?1:6)
    if(track)config.track=track
    config.cars.forEach((car,i)=>{
      car.model=modelIds[(n+i)%modelIds.length]
      const skill=skills[(n+i)%3]
      if(skill)car.skill=skill
    })
    configs.push(config)
  }
  return configs
}
function outcome(config){
  const race=new Race(config)
  while(!race.done)race.step()
  return race.cars.map(({id,time,hits,tire,pits,spins})=>({id,time,hits,tire,pits,spins}))
}
test('racing results are unchanged by chaos mode',()=>{
  const results=baselineConfigs().map(outcome)
  if(process.env.UPDATE_BASELINE)writeFileSync(fixture,JSON.stringify(results,null,1)+'\n')
  assert.deepEqual(results,JSON.parse(readFileSync(fixture,'utf8')))
})
