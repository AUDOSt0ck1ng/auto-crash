import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,readdirSync} from 'node:fs'
import {Race,solo,hz} from '../src/game/race.ts'
import {chaosConfig} from '../src/game/chaos.ts'
import {smooth,countdown,exact,fixed,eventNames} from '../src/recording/fields.ts'
import {record} from '../src/recording/record.ts'
import {playback} from '../src/recording/playback.ts'

const mixed=(seed,track,laps=3)=>{
  const config=solo(seed,1,4,laps)
  const picks=[['growth','warp'],['duck','dash'],['standard','warp'],['agile','dash']]
  config.cars=config.cars.map((car,i)=>({...car,model:picks[i][0],skill:picks[i][1]}))
  return track?{...config,track}:config
}
const races={
  chaos:chaosConfig(5,10,{model:'duck',part:0}),
  chaosGrowth:chaosConfig(11,6,{model:'growth',part:0}),
  forest:mixed(3),
  forestLong:mixed(8,undefined,10),
  industrial:mixed(4,'industrial-a'),
  market:mixed(6,'night-market-c')
}
const recordings=Object.fromEntries(Object.entries(races).map(([name,config])=>[name,record(structuredClone(config))]))
const listen=race=>{
  const heard=[]
  for(const name of eventNames)race.events.on(name,e=>heard.push({...e}))
  return heard
}
const shown=[...Object.keys(smooth),...countdown,...exact]
const state=race=>JSON.stringify([race.tick,race.fate??null,race.cars.map(c=>shown.map(key=>String(JSON.stringify(c[key])??c[key])))])

for(const [name,config] of Object.entries(races)){
  test(`every tick of a playback matches the race: ${name}`,()=>{
    const live=new Race(structuredClone(config)),played=playback(recordings[name])
    const heard=listen(live),repeated=listen(played)
    let teleports=0
    while(!live.done){
      const before=live.cars.map(c=>c.d),shownBefore=played.cars.map(c=>c.d)
      live.step()
      played.step()
      live.cars.forEach((c,i)=>{
        const p=played.cars[i],at=`tick ${live.tick} car ${i}`
        for(const [key,error] of Object.entries(smooth))if(!(Math.abs(c[key]-p[key])<=error+1e-9))assert.fail(`${at} ${key}: ${c[key]} played as ${p[key]}`)
        for(const key of [...countdown,...exact])if(!Object.is(c[key],p[key]))assert.deepEqual(p[key],c[key],`${at} ${key}`)
        if(Math.abs(c.d-before[i])>5){
          teleports++
          assert.ok(Math.abs((c.d-before[i])-(p.d-shownBefore[i]))<=2*smooth.d+1e-9,`${at} slid instead of jumping`)
        }
      })
      if(live.fate||played.fate)assert.deepEqual(played.fate,live.fate)
      assert.equal(played.done,live.done)
    }
    if(name==='chaos'||name==='forestLong')assert.ok(teleports>0,'this race should have a teleport')
    const results=race=>race.order.map(({id,time,hits})=>({id,time,hits}))
    assert.deepEqual(results(played),results(live))
    assert.deepEqual(repeated,heard)
    assert.ok(heard.length>10)
  })
}
test('catching up equals watching',()=>{
  const watched=playback(recordings.chaos),late=playback(recordings.chaos)
  let seen
  while(!watched.done && watched.tick<40*hz){
    watched.step()
    seen=state(watched)
  }
  while(late.tick<40*hz)late.step()
  assert.equal(state(late),seen)
})
test('playing a recording leaves it unchanged',()=>{
  const before=JSON.stringify(recordings.chaos),first=playback(recordings.chaos)
  while(!first.done)first.step()
  assert.equal(JSON.stringify(recordings.chaos),before)
  const end=state(first)
  first.step()
  assert.equal(state(first),end)
})
// Simulation-only state. A field the screens start to read must move to src/recording/fields.ts.
const hidden=['drifts','slideStart','slideFrom','slips','slipTicks','spins','emptyLap','kick','dashTicks','hitCooldown','pitDecided','pitNext',
  'pitFrom','pitBox','serviceD','ready','padPass','steady','spinNext','grace','airFromD','airToD','airFromX','airToX','flights','accused','protests',
  'torn','spiked','freeStop','springTick','branch','climb','aim','oldD','oldV','hold','inWake']
test('every car field is classified, and none the screens read is left out',()=>{
  const known=new Set([...shown,...fixed,...hidden])
  for(const config of Object.values(races))for(const car of new Race(structuredClone(config)).cars)
    assert.deepEqual(Object.keys(car).filter(key=>!known.has(key)),[])
  for(const folder of ['rendering','audio','game'])for(const file of readdirSync(`src/${folder}`).filter(f=>f.endsWith('.ts'))){
    const text=readFileSync(`src/${folder}/${file}`,'utf8')
    for(const key of hidden)assert.doesNotMatch(text,new RegExp(`\\b(c|car|old|front|o|followed|cars\\[\\w+\\])\\.${key}\\b`),`${file} reads ${key}`)
  }
})
