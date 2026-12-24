import test from 'node:test'
import assert from 'node:assert/strict'
import {Race,solo,hz} from '../src/game/race.ts'
import {drawGrid} from '../src/garage/gridDraw.ts'
import {modelIds} from '../src/game/modelIds.ts'
import {loadTuning} from '../src/garage/chaosSettings.ts'
import {createRecord,parseRecord,checkRecord} from '../src/history/history.ts'
import {chaosConfig,chaosLimits,chaosDefaults,changedTuning,leastInterval,outcome,finishers,teamOf} from '../src/game/chaos.ts'

const setup=(chaos,seed=1,laps=2)=>({...chaosConfig(seed,laps,{model:'standard',part:0}),...chaos?{chaos}:{}})
const finish=(config,limit=600)=>{
  const race=new Race(structuredClone(config))
  while(!race.done && race.tick<limit*hz)race.step()
  return race
}
const state=race=>race.cars.map(c=>[c.id,c.time,c.hits,c.spins,c.walls])

test('leaving the settings out or spelling out the defaults gives the same race',()=>{
  assert.deepEqual(state(finish(setup(chaosDefaults))),state(finish(setup())))
})
test('only changed settings are kept',()=>{
  assert.equal(changedTuning(chaosDefaults),undefined)
  assert.deepEqual(changedTuning({...chaosDefaults,calm:5}),{calm:5})
  assert.deepEqual(changedTuning({...chaosDefaults,points:[1,1,1,1,1,1,1,1]}),{points:[1,1,1,1,1,1,1,1]})
})
test('bad settings are refused before the race starts',()=>{
  for(const chaos of [{calm:-1},{calm:11},{calm:'3'},{calm:NaN},{pads:1.5},{other:1},{blastMates:1},
    {points:[1,2]},{points:[10,8,6,5,4,3,2,21]},{points:[1.5,1,1,1,1,1,1,1]},[],null])
    assert.throws(()=>new Race({...setup(),chaos}),RangeError,JSON.stringify(chaos))
  assert.throws(()=>new Race({...solo(1,0),chaos:{calm:3}}),RangeError)
})
test('saved settings are restored, and damaged ones dropped',()=>{
  const load=text=>loadTuning({getItem:()=>text})
  assert.deepEqual(load(null),chaosDefaults)
  assert.deepEqual(load('{'),chaosDefaults)
  assert.deepEqual(load('[1]'),chaosDefaults)
  // An interval too short for the saved die is stretched, not lost.
  const slow=load('{"every":5}')
  assert.deepEqual([slow.every,slow.dice],[20,chaosDefaults.dice])
  assert.equal(load('{"every":8,"dice":["swap","swap","swap","swap","swap","swap","swap","swap"]}').every,8)
  assert.deepEqual(load('{"calm":5,"force":99,"old":1,"points":[1]}'),{...chaosDefaults,calm:5})
})
test('a record keeps its settings through export and import',async()=>{
  const config=setup({window:5,points:[3,0,0,0,0,0,0,0],force:1.5}),record=createRecord(config,finish(config))
  const copy=await checkRecord(parseRecord(JSON.parse(JSON.stringify(record))))
  assert.deepEqual(copy.config.chaos,config.chaos)
  const {score}=outcome(copy.results,copy.config)
  assert.equal(score[0]+score[1],3)
  assert.ok(finishers(copy.results,5).length<=finishers(copy.results,30).length)
})
test('each setting reaches the race',()=>{
  const count=(chaos,event,seeds=6)=>{
    let n=0
    for(let seed=1;seed<=seeds;seed++){
      const race=new Race(setup(chaos,seed,3))
      race.events.on(event,()=>n++)
      while(!race.done)race.step()
    }
    return n
  }
  assert.equal(count({pads:0},'OnRush'),0)
  assert.ok(count({pads:1},'OnRush')<count({},'OnRush'))
  assert.ok(count({want:0},'OnRush')<count({want:2},'OnRush'))
  const calm=new Race(setup({calm:10}))
  while(calm.tick<10*hz)calm.step()
  assert.ok(calm.cars.every(c=>!c.hits))
  let mates=0,far=0
  for(let seed=1;seed<=12;seed++){
    const race=new Race(setup({blastMates:true,flight:15,chain:0},seed,4))
    race.events.on('OnLaunch',e=>{
      const c=race.cars[e.carId]
      far=Math.max(far,c.airFromD-c.airToD)
      if(teamOf(e.byId)===teamOf(e.carId))mates++
    })
    while(!race.done){race.step();assert.ok(race.cars.every(c=>!c.chain))}
  }
  assert.ok(mates>0 && far>9 && far<=15)
})
test('up to eight pads, spread out and clear of the line',()=>{
  assert.equal(chaosLimits.pads.max,8)
  assert.equal(new Race(setup()).pads.length,3)
  const {pads,trackLength}=new Race(setup({pads:8}))
  assert.equal(pads.length,8)
  // A blast of 60 m and three bounces of 12 m must not carry a car back over the line.
  for(const pad of pads)assert.ok(pad.d-3>=60+3*12 && pad.d<trackLength,`${pad.d}`)
  // Never two in a row across the road: there is always a way past.
  pads.forEach((a,i)=>pads.slice(i+1).forEach(b=>assert.ok(Math.abs(a.d-b.d)>=8,`${a.d} ${b.d}`)))
  assert.throws(()=>new Race(setup({pads:9})),RangeError)
})
test('races end with sane values at both ends of every setting',()=>{
  const numbers=Object.entries(chaosLimits)
  const edge=(pick)=>Object.fromEntries(numbers.map(([key,{min,max}],i)=>[key,pick(i)?max:min]))
  const mixes=[edge(()=>0),edge(()=>1),...Array.from({length:10},(_,n)=>edge(i=>(Math.imul(n*31+i*17+7,0x9e3779b9)>>>28)&1))]
  mixes.forEach((chaos,n)=>{
    chaos.every=Math.max(chaos.every,leastInterval(chaosDefaults.dice))
    const config=setup({...chaos,blastMates:n%2===1},n+1,3)
    config.cars.forEach((c,i)=>{c.model=modelIds[(n+i)%modelIds.length]})
    config.grid=drawGrid(config.seed,8).grid
    const race=new Race(config)
    while(!race.done){
      race.step()
      assert.ok(race.tick<400*hz,`mix ${n} never ends`)
      if(race.tick%30===0)for(const c of race.cars)
        assert.ok([c.d,c.v,c.x,c.sideSpeed].every(Number.isFinite) && c.v<90 && (c.pit||Math.abs(c.x)<=c.edge+1e-6),`mix ${n}`)
    }
  })
})
