import test from 'node:test'
import assert from 'node:assert/strict'
import * as sim from '../rulesets/v26/rules.ts'
import {simulator} from '../rulesets/index.ts'
import {IncidentDetector,detect,causesOf} from '../src/game/incidents.ts'
import {report,reportFor,stamp,choose} from '../src/game/incidentReport.ts'
import {chaosConfig} from '../src/game/chaos.ts'

const {Race,solo,straight,hz}=sim
const names=['赤焰','阿肥','芒果','葡萄']
// Runs a race of one car on a config, after set has placed it, and lists what the detector saw.
function forced(config,set,ticks){
  const race=new Race(structuredClone(config)),car=race.cars[0]
  const detector=new IncidentDetector().attach(race,hz,config)
  set(race,car)
  for(let i=0;i<ticks && !race.done;i++){
    race.step()
    detector.sample()
  }
  return detector.incidents
}

test('a banana-peel car on worn tires that takes a bend too fast spins, and the peel is a suspect',()=>{
  const config=solo(42,3,1,1)
  const incidents=forced(config,(race,c)=>Object.assign(c,{d:straight+.1,x:0,aim:0,v:45,tire:0}),2*hz)
  const spin=incidents.find(i=>i.kind==='spin')
  assert.ok(spin,'spins')
  assert.equal(spin.carId,0)
  assert.ok(spin.causes.includes('banana'))
  assert.ok(spin.causes.includes('worn'))
  assert.ok(spin.causes.length>=1 && spin.causes.length<=2)
  assert.ok(spin.t>0 && Math.abs(spin.t-spin.tick/hz)<.006)
})

test('a skid with zero grip points and nothing else to blame names the grip',()=>{
  const scene={kind:'slip',car:{demand:30,capacity:20,tire:90,spec:{equipment:{penalty:0}}},
    prev:{slips:0,spins:0,walls:0,drifts:0,boostLeft:0,drifting:false,braking:false,impact:0},config:{tuning:{}}}
  assert.deepEqual(causesOf(scene),['overload','noGrip'])
  assert.deepEqual(causesOf({...scene,config:{tuning:{grip:2}}}),['overload'])
  assert.deepEqual(causesOf({...scene,car:{tire:90}}),['noGrip'])
})

test('a car sliding into the wall counts one wall hit, with a grip cause',()=>{
  const config=solo(42,0,1)
  const incidents=forced(config,(race,c)=>{
    race.tick=1
    Object.assign(c,{x:5.64,aim:5.64,sideSpeed:5,v:20,tire:25})
  },2)
  const walls=incidents.filter(i=>i.kind==='wall')
  assert.equal(walls.length,1)
  assert.ok(walls[0].causes.some(c=>['noGrip','worn','noHandling'].includes(c)))
})

test('being rear-ended is found, who did it, and that the car had no protection points',()=>{
  const config=solo(5,3)
  const found=detect(sim,config)
  const hit=found.incidents.find(i=>i.carId===0 && i.kind==='rearEnded')
  assert.ok(hit)
  assert.ok(hit.otherId>0)
  assert.ok(found.incidents.some(i=>i.kind==='rearHit' && i.carId===hit.otherId && i.otherId===0 && i.tick===hit.tick))
  assert.ok(hit.causes.includes('noProtection'))
  assert.deepEqual(found.parts[0],{name:'香蕉皮輪胎',penalty:found.parts[0].penalty})
  assert.ok(found.parts[0].penalty>0)
})

test('the same record finds the same incidents and reads the same report, offline',()=>{
  const config=solo(1,3)
  const fetch=globalThis.fetch
  let calls=0
  globalThis.fetch=()=>{calls++;throw new Error('no network')}
  try{
    const first=detect(sim,config),second=detect(sim,config)
    assert.deepEqual(second,first)
    assert.ok(first.incidents.length>0)
    const a=reportFor(sim,config,names,0),b=reportFor(sim,config,names,0)
    assert.deepEqual(b,a)
    assert.equal(a.carId,0)
    assert.ok(a.entries.length>=3 && a.entries.length<=5)
    assert.ok(a.entries.every((e,i,all)=>e.stamp===stamp(e.t) && /^\d+:\d\d$/.test(e.stamp) && (!i || e.t>=all[i-1].t)))
    assert.ok(a.entries.every(e=>e.text.length>4 && !/\{|undefined/.test(e.text)))
    assert.match(a.tip,/^下次試試：/)
  }finally{
    globalThis.fetch=fetch
  }
  assert.equal(calls,0)
})

test('a spectator reads about the winner',()=>{
  const config=solo(2,3)
  const found=detect(sim,config)
  assert.equal(report({detected:found,config,names,me:-1}).carId,found.order[0])
})

test('a quiet race reads as a clean one',()=>{
  const config=solo(2,0)
  const quiet={incidents:[],order:[0,1,2,3],duration:40,parts:[]}
  const r=report({detected:quiet,config,names,me:0})
  assert.deepEqual(r.entries,[])
  assert.ok(r.clean)
  assert.match(r.tip,/^下次試試：/)
})

test('repeated contact is one entry, and a skid that ends in a spin is told as the spin',()=>{
  const i=(t,kind,otherId,causes=['luck'])=>({t,tick:t*hz,carId:0,kind,otherId,causes})
  const list=choose([i(10,'rearEnded',1),i(10.5,'rearEnded',1),i(11,'rearEnded',1),i(20,'slip'),i(20.5,'spin'),i(30,'wall'),
    i(31,'drift'),i(2,'passed',3)],0)
  assert.deepEqual(list.map(e=>[e.t,e.kind]),[[10,'rearEnded'],[20.5,'spin'],[30,'wall']])
})

test('an older ruleset is reported too',async()=>{
  const v25=await simulator(25)
  const config=v25.solo(4,3)
  assert.equal(config.version,25)
  const r=reportFor(v25,config,names,0)
  assert.deepEqual(reportFor(v25,config,names,0),r)
  assert.ok(r.entries.length || r.clean)
})

test('a chaos race finds its flights and landings',()=>{
  const eight=['赤焰','海浪','芒果','葡萄','薄荷','櫻花','墨魚','薯條']
  const config=chaosConfig(3,3,{model:'standard',part:0})
  const found=detect(sim,config)
  assert.ok(found.incidents.some(i=>i.kind==='launch' || i.kind==='land'))
  assert.ok(report({detected:found,config,names:eight,me:0}).entries.length>0)
})

test('the detector reports live and starts over on a new race',()=>{
  const config=solo(5,3)
  const heard=[]
  const detector=new IncidentDetector()
  detector.onIncident=i=>heard.push(i)
  let race=new Race(structuredClone(config))
  detector.attach(race,hz,config)
  while(!race.done && race.tick<15*hz){
    race.step()
    detector.sample()
  }
  assert.ok(heard.length>0)
  assert.deepEqual(heard,detector.incidents)
  race=new Race(structuredClone(config))
  detector.attach(race,hz,config)
  assert.deepEqual(detector.incidents,[])
  while(!race.done){
    race.step()
    detector.sample()
  }
  assert.deepEqual(detector.incidents,detect(sim,config).incidents)
})
