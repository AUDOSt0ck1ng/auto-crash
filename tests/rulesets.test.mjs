import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {checksums,frozen} from '../rulesets/freeze.mjs'
import {simulator,supported,latest,development,isSupported} from '../rulesets/index.ts'
import {Race,solo,hz,ruleset} from '../src/game/race.ts'

const finish=(Simulated,config)=>{
  const race=new Simulated(structuredClone(config))
  while(!race.done && race.tick<200*hz)race.step()
  return race.order.map(({id,time,hits})=>({id,time,hits}))
}

test('the root modules are the newest ruleset',()=>{
  if(development!==undefined)assert.equal(development,latest)
  assert.equal(ruleset,latest)
  assert.equal(Math.max(...supported),latest)
})

test('every supported ruleset loads a simulator for its own version',async()=>{
  for(const version of supported){
    const sim=await simulator(version)
    assert.equal(typeof sim.Race,'function')
    assert.ok(new sim.Race({...solo(9,0),version}))
  }
  for(const version of [12,latest+1,'23',undefined])assert.equal(isSupported(version),false)
  await assert.rejects(simulator(12),RangeError)
})

test('a race replays identically through the loader',async()=>{
  const config=solo(77,2,4,2)
  const sim=await simulator(config.version)
  assert.deepEqual(finish(sim.Race,config),finish(Race,config))
})

test('every ruleset folder is its own version and exports what the game reads',async()=>{
  const newest=Object.keys(await simulator(latest)).sort()
  for(const version of supported){
    const sim=await simulator(version)
    assert.equal(sim.ruleset,version)
    assert.deepEqual(Object.keys(sim).sort(),newest,`v${version} exports`)
    if(version!==latest)assert.throws(()=>new sim.Race({...solo(3,0),version:version+1}),RangeError)
  }
})

// Each ruleset's standard races were checked against the code of the commit that shipped it.
test('every ruleset replays its standard races exactly',async()=>{
  for(const version of supported){
    if(version===development && !frozen()[version])continue
    const records=JSON.parse(readFileSync(new URL(`../rulesets/golden/v${version}.json`,import.meta.url),'utf8'))
    assert.ok(records.length>=4)
    const sim=await simulator(version)
    for(const record of records){
      assert.equal(record.config.version,version)
      assert.deepEqual(finish(sim.Race,record.config),record.results,`v${version} seed ${record.config.seed}`)
    }
  }
})

test('frozen rulesets are unchanged',()=>{
  const list=frozen()
  for(const version of supported){
    if(version===development && !list[version])continue
    assert.ok(list[version],`v${version} 尚未凍結：npm run freeze -- ${version}`)
    assert.deepEqual(checksums(version),list[version],`v${version} 已凍結，不可修改；要改規則請開新版本`)
  }
})
