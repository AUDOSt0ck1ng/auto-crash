import test from 'node:test'
import assert from 'node:assert/strict'
import {Race,solo,hz} from '../src/game/race.ts'
import {pitSigns,stampSeconds} from '../src/game/pitSign.ts'

// Every sign of every car over a whole race, without repeats.
function watch(race,free=false){
  const signOf=pitSigns(),seen=race.cars.map(()=>[])
  if(free)for(const c of race.cars)c.freeStop=true
  while(!race.done){
    race.step()
    for(const c of race.cars){
      const sign=signOf(race,c),list=seen[c.id]
      if(sign && list.at(-1)?.text===sign.text)list.at(-1).ticks++
      else if(sign)list.push({...sign,ticks:1})
    }
  }
  return seen
}
const long=()=>{
  const config=solo(1,1,4,20)
  config.cars[1].model='duck'
  return new Race(config)
}
test('a stop shows coming in, the time left and the part',()=>{
  const race=long(),seen=watch(race)
  assert.ok(race.cars.some(c=>c.pits))
  for(const c of race.cars.filter(c=>c.pits)){
    const signs=seen[c.id],stop=signs.filter(s=>s.kind==='stop'),done=signs.filter(s=>s.kind==='done')
    assert.equal(signs[0].text,'進站！')
    const seconds=c.model==='duck'?5:3
    assert.equal(stop[0].text,`${c.model==='duck'?'補氣中':'補給中'} ${seconds.toFixed(1)}`)
    assert.equal(stop[0].share,0)
    assert.ok(stop.every(s=>s.share>=0 && s.share<=1))
    assert.deepEqual(done.map(s=>s.text),c.pitParts.map(p=>`抽到 ${p.name}！`))
    assert.equal(done[0].ticks,stampSeconds*hz)
  }
})
test('a free stop skips the wait',()=>{
  const race=long(),seen=watch(race,true),c=race.cars.find(c=>c.pits)
  assert.deepEqual(seen[c.id].slice(0,2).map(s=>s.text),['綠色通道 免等！',`秒補！抽到 ${c.pitParts[0].name}`])
})
test('jumping into the way out, or to another race, shows no stamp',()=>{
  const race=long()
  while(!race.done && !race.cars.some(c=>c.pit==='out'))race.step()
  assert.ok(!race.done)
  const c=race.cars.find(c=>c.pit==='out'),signOf=pitSigns()
  assert.equal(signOf(race,c),undefined)
  c.pit='stop'
  signOf(race,c)
  c.pit='out'
  assert.equal(signOf(race,c).kind,'done')
  assert.equal(signOf(long(),c),undefined)
})
