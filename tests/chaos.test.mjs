import test from 'node:test'
import assert from 'node:assert/strict'
import {Race,solo,hz} from '../src/game/race.ts'
import {bumperRules,bumpSpeeds,knock} from '../rulesets/v26/bumper.ts'
import {launch} from '../rulesets/v26/springs.ts'
import {lanes} from '../rulesets/v26/track.ts'
import {drawGrid} from '../src/garage/gridDraw.ts'
import {modelIds} from '../src/game/modelIds.ts'
import {createRecord,parseRecord,checkRecord} from '../src/history/history.ts'
import {chaosPoints,chaosConfig,teamOf,teamScore,finishers,winningTeam,finishWindow} from '../src/game/chaos.ts'

const setup=(seed=1,laps=2)=>chaosConfig(seed,laps,{model:'duck',part:2})

test('a chaos race has two teams of four and keeps the player car',()=>{
  const config=setup()
  assert.equal(config.mode,'chaos')
  assert.equal(config.cars.length,8)
  assert.deepEqual([config.cars[0].model,config.cars[0].part],['duck',2])
  assert.ok(config.cars.every(c=>c.skill===undefined))
  assert.deepEqual([0,3,4,7].map(teamOf),[0,0,1,1])
  assert.deepEqual(setup(),config)
  assert.notDeepEqual(setup(2).cars.slice(1),config.cars.slice(1))
})
test('only cars inside the countdown score, and the first finisher breaks a tie',()=>{
  assert.deepEqual(teamScore([0,1,2,3,4,5,6,7]),[29,10])
  assert.deepEqual(teamScore([4,0,5,1,6,2,7,3]),[17,22])
  const times=[100,100+finishWindow,100.01+finishWindow,Infinity,105]
  assert.deepEqual(finishers(times.map((time,id)=>({id,time}))),[0,4,1])
  assert.deepEqual(finishers([{id:0,time:Infinity}]),[])
  assert.deepEqual(teamScore([4,0,1,5,2,6]),[18,18])
  assert.equal(winningTeam([4,0,1,5,2,6]),1)
  assert.equal(winningTeam([0,4,5,1,6]),1)
})
test('the grid has two rows that do not overlap',()=>{
  const race=new Race(setup())
  assert.equal(new Set(race.cars.map(c=>`${c.d}/${c.x}`)).size,8)
  assert.deepEqual([...new Set(race.cars.map(c=>c.d))].sort((a,b)=>a-b),[0,12])
})
test('the back row sets off one second after the front row',()=>{
  const {cars}=new Race(setup())
  for(let i=0;i<4;i++)assert.equal(cars[i+4].startTick-cars[i].startTick,hz)
})
test('nobody is hit in the first three seconds, then the bumping starts',()=>{
  let later=0
  for(let seed=1;seed<=30;seed++){
    const config=chaosConfig(seed*7919,2,{model:modelIds[seed%6],part:seed%5})
    config.grid=drawGrid(config.seed,8).grid
    const race=new Race(config)
    while(race.tick<3*hz){
      race.step()
      assert.ok(race.cars.every(c=>!c.hits && !c.knock),`seed ${seed} at ${race.tick/hz}`)
    }
    while(race.tick<10*hz)race.step()
    later+=race.cars.reduce((sum,c)=>sum+c.hits,0)
  }
  assert.ok(later>30)
})
test('invalid chaos settings are refused',()=>{
  const bad=change=>{const c=setup();change(c);return ()=>new Race(c)}
  assert.throws(bad(c=>{c.cars.length=4;c.grid=[0,1,2,3]}),RangeError)
  assert.throws(bad(c=>{c.track='industrial-a'}),RangeError)
  assert.throws(bad(c=>{c.cars[5].skill='dash'}),RangeError)
  assert.throws(bad(c=>{c.mode='other'}),RangeError)
  assert.throws(()=>new Race({...setup(),mode:undefined}),RangeError)
})
test('a full pit lane is skipped until the next lap',()=>{
  const race=new Race(setup(1,6)),[a,...rest]=race.cars
  for(const c of race.cars)c.startTick=0
  rest.forEach((c,i)=>Object.assign(c,{d:250+20*i}))
  Object.assign(rest[0],{pit:'stop',pitBox:0,pitLeft:1e6})
  const entry=race.course.pit.entry+race.trackLength
  Object.assign(a,{d:entry-.1,v:15,x:4.8,aim:4.8,pitNext:entry,pitting:true,pitDecided:true})
  race.step()
  assert.equal(a.pit,'')
  assert.equal(a.pitNext,entry+race.trackLength)
})

// Car 0 right behind car 4 on the first straight. The other six are parked far down the road.
function pair({rear='standard',front='standard',rearState={},frontState={}}={}){
  const config=setup(1,6)
  for(const car of config.cars)car.model='standard'
  config.cars[0].model=rear
  config.cars[4].model=front
  const race=new Race(config),[a]=race.cars,b=race.cars[4]
  // Bumps only: past the calm start, and no spring may launch a car mid-test.
  race.tick=3*hz
  race.springs=[]
  race.cars.forEach((c,i)=>Object.assign(c,{startTick:0,temperature:80,d:260+12*i,v:0}))
  Object.assign(b,{d:44.05,v:25,x:-1.6,aim:-1.6,...frontState})
  Object.assign(a,{d:44.05-(a.box.length+b.box.length)/2-.05,v:35,x:-1.6,aim:-1.6,...rearState})
  return {race,a,b}
}
test('bump speeds follow mass and never exceed the cap',()=>{
  const [a,b]=bumpSpeeds(10,8,1,1)
  assert.equal(a,b)
  assert.ok(a>8)
  assert.deepEqual(bumpSpeeds(0,8,1,1),bumpSpeeds(8,8,1,1))
  // A jeep against a motorcycle: the light one takes at least four times as much.
  const [heavy,light]=bumpSpeeds(10,8,1.5,.7)
  assert.ok(light>4*heavy)
  assert.ok(bumpSpeeds(90,8,1,1).every(v=>v===bumperRules.cap))
})
test('a rear hit throws the front car forward, then spins it',()=>{
  const {race,a,b}=pair()
  race.step()
  assert.ok(a.v<30 && b.v>30)
  assert.equal(a.hits,1)
  assert.equal(b.hits,1)
  assert.ok(b.knock>0 && a.knock>0)
  let spun=false
  for(let i=0;i<hz;i++){
    race.step()
    spun||=b.spin>0
    assert.equal(a.spin,0)
  }
  assert.ok(spun)
})
test('cars already thrown lose speed with every further side hit',()=>{
  const {race,a,b}=pair({rearState:{d:44.05,v:0,x:-1.1,sideSpeed:12,knock:60},frontState:{v:0,x:.7,sideSpeed:-12,knock:60}})
  race.step()
  assert.equal(a.hits,1)
  assert.ok(a.sideSpeed<0 && b.sideSpeed>0)
  assert.ok(b.sideSpeed-a.sideSpeed<24,`${b.sideSpeed-a.sideSpeed}`)
})
test('the lighter car is thrown farther and for longer',()=>{
  const run=(left,right)=>{
    const {race,a,b}=pair({rear:left,front:right,rearState:{d:44.05,v:25,x:-1.1,aim:1.6},frontState:{x:.7,aim:-1.6}})
    race.step()
    assert.equal(a.hits,1)
    const ticks=[a.knock,b.knock],toss=[a.toss,b.toss]
    let far=[0,0]
    for(let i=0;i<30;i++){race.step();far=[Math.max(far[0],-1.1-a.x),Math.max(far[1],b.x-.7)]}
    return {ticks,toss,far}
  }
  const {ticks,toss,far}=run('jeep','motorcycle')
  assert.ok(ticks[1]>ticks[0] && toss[1]>toss[0] && far[1]>2*far[0],JSON.stringify({ticks,toss,far}))
  const other=run('motorcycle','jeep')
  assert.ok(other.far[0]>2*other.far[1])
})
test('a side hit moves both cars about one lane apart',()=>{
  const {race,a,b}=pair({rearState:{d:44.05,v:25,x:-1.4,aim:1.6},frontState:{x:1.1,aim:-1.6}})
  race.step()
  assert.equal(a.hits,1)
  for(let i=0;i<60;i++)race.step()
  assert.ok(b.x-1.1>2 && -1.4-a.x>2)
})
test('a thrown car can hit a third car within half a second',()=>{
  const {race,b}=pair(),third=race.cars[5]
  Object.assign(third,{d:b.d+6,v:25,x:-1.6,aim:-1.6})
  for(let i=0;i<60 && !third.hits;i++)race.step()
  assert.ok(third.hits>=1 && third.knock>0)
})
test('grace prevents a second spin but not the bounce',()=>{
  const {race,b}=pair({frontState:{grace:hz}})
  race.step()
  assert.ok(b.knock>0)
  assert.equal(b.spinNext,false)
})
test('a thrown car bounces off the wall and stays on the road',()=>{
  const {race,b}=pair({frontState:{x:5,aim:4.8,sideSpeed:14,knock:60}})
  Object.assign(race.cars[0],{d:200})
  for(let i=0;i<30;i++){race.step();assert.ok(Math.abs(b.x)<=b.edge)}
  assert.ok(b.walls>=1 && b.sideSpeed<0)
})

// Car 0 about to cross the first spring, everyone else parked far down the road.
function jumper(seed=1){
  const race=new Race(setup(seed,6)),[a,...rest]=race.cars
  race.tick=3*hz
  for(const c of race.cars)Object.assign(c,{startTick:0,temperature:80})
  rest.forEach((c,i)=>Object.assign(c,{d:260+12*i,v:0}))
  Object.assign(a,{d:59.9,v:30,x:-1.6,aim:-1.6})
  return {race,a,rest}
}
test('a spring throws a car back, left or right, the same way every time',()=>{
  const seen=new Set()
  for(let seed=1;seed<=40;seed++){
    const {race,a}=jumper(seed),{a:b,race:again}=jumper(seed)
    race.step()
    again.step()
    assert.ok(a.air>0)
    assert.deepEqual([a.airToD,a.airToX],[b.airToD,b.airToX])
    assert.ok(lanes.includes(a.airToX))
    const back=a.airFromD-a.airToD
    if(back){
      assert.ok(back>=8 && back<=20 && a.airToX===-1.6)
      seen.add('back')
    }else{
      assert.notEqual(a.airToX,-1.6)
      seen.add(a.airToX<a.airFromX?'right':'left')
    }
    while(a.air)race.step()
    assert.ok(Math.abs(a.d-a.airToD)<1e-6 && a.x===a.airToX)
  }
  assert.equal(seen.size,3)
})
test('a spring beside the wall never throws a car over it',()=>{
  for(const x of [-4.8,4.8])for(let seed=1;seed<=20;seed++){
    const {race,a}=jumper(seed)
    race.springs=[]
    a.x=a.aim=x
    launch(a,race)
    assert.ok(Math.abs(a.airToX)<=4.8 && (a.airToX!==x || a.airToD<a.airFromD))
  }
})
test('a spring does not throw the same car twice on one pass',()=>{
  const {race,a}=jumper()
  race.springs=[{d:60,x:-1.6}]
  race.step()
  while(a.air)race.step()
  Object.assign(a,{x:-1.6,aim:-1.6,v:30})
  while(a.d<65){race.step();assert.equal(a.air,0)}
  Object.assign(a,{d:59.9+race.trackLength,x:-1.6,aim:-1.6,v:30})
  race.step()
  assert.ok(a.air>0)
})
test('cars caught in the air or mid-hit when time runs out end up on the road',()=>{
  const race=new Race(setup(1,1)),[winner,flying,thrown,...rest]=race.cars
  for(const c of race.cars)Object.assign(c,{startTick:0})
  ;[flying,thrown,...rest].forEach((c,i)=>Object.assign(c,{d:200+12*i,v:0}))
  Object.assign(winner,{d:race.trackLength-5,v:30})
  while(!Number.isFinite(winner.time))race.step()
  while(!race.done){
    if(!flying.air)launch(flying,race)
    knock(thrown,true)
    race.step()
  }
  for(const c of [flying,thrown]){
    assert.ok(c.retired)
    assert.deepEqual([c.air,c.knock,c.spin,c.spinNext],[0,0,0,false])
  }
})
test('a car in another lane misses the spring',()=>{
  const {race,a}=jumper()
  a.x=a.aim=1.6
  race.step()
  assert.equal(a.air,0)
})
test('an airborne car passes over traffic',()=>{
  const {race,a,rest:[other]}=jumper()
  race.step()
  // Right under the first half of the flight, away from the landing spot.
  Object.assign(other,{d:a.d-4,x:a.x,aim:a.x,v:0,spin:9999})
  while(a.air>a.airTicks/2)race.step()
  assert.equal(a.hits,0)
  assert.equal(other.hits,0)
})
// Keeps parking the other car on the landing spot for a while.
function landings(ticks,stop){
  const {race,a,rest:[other]}=jumper(),landed=[]
  let maxChain=0
  race.events.on('OnLand',e=>landed.push(e))
  race.step()
  for(let i=0;i<ticks && !(stop && landed.length);i++){
    if(a.air===1)Object.assign(other,{d:a.airToD,x:a.airToX,aim:a.airToX,v:0,knock:0,spin:0,grace:0,air:0})
    race.step()
    maxChain=Math.max(maxChain,a.chain)
  }
  return {a,other,landed,maxChain}
}
test('landing on a car bounces again and knocks it',()=>{
  const {a,other,landed}=landings(200,true)
  assert.ok(a.air>0)
  assert.equal(a.chain,1)
  assert.ok(other.knock>0)
  assert.equal(landed.at(-1).otherId,other.id)
})
test('a car never chains more than three landings',()=>{
  const {landed,maxChain}=landings(600,false)
  assert.equal(maxChain,3)
  assert.ok(landed.length>=4)
})
test('springs are spread over the lap, clear of the pit entry, its exit and the line',()=>{
  const {springs,trackLength}=new Race(setup()),at=springs.map(s=>s.d)
  assert.ok(springs.length>=10)
  assert.deepEqual(at,at.toSorted((a,b)=>a-b))
  assert.ok(springs.every(s=>lanes.includes(s.x)))
  for(const d of at)assert.ok(d>30 && Math.abs(d-126)>10 && d<trackLength-25,`${d}`)
  // Never two in a row in one lane, and always a lane free beside each.
  springs.forEach((s,i)=>{if(i)assert.ok(s.x!==springs[i-1].x || s.d-springs[i-1].d>45)})
})
test('racing has no springs',()=>{assert.deepEqual(new Race(solo(1,0)).springs,[])})

test('drivers steer into rivals and around teammates',()=>{
  const aimWith=id=>{
    const {race,a}=jumper(),other=race.cars[id]
    race.springs=[]
    Object.assign(a,{d:40,v:32})
    Object.assign(other,{d:48,v:28,x:1.6,aim:1.6})
    race.step()
    return a.aim
  }
  assert.equal(aimWith(4),1.6)
  assert.notEqual(aimWith(1),1.6)
})
test('crossing the line in the air or while thrown is a normal finish',()=>{
  for(const state of ['air','knock']){
    const race=new Race(setup(1,1)),[c,...rest]=race.cars
    rest.forEach((o,i)=>Object.assign(o,{startTick:0,d:20+12*i}))
    Object.assign(c,{startTick:0,d:race.trackLength-5,v:30})
    // Springs throw cars back, so put the landing spot past the line by hand.
    if(state==='air'){launch(c,race);c.airToD=c.d+20}
    else knock(c,true)
    for(let i=0;i<hz;i++)race.step()
    assert.ok(Number.isFinite(c.time),state)
    assert.deepEqual([c.air,c.knock,c.spin,c.v],[0,0,0,0])
    assert.equal(c.spinNext,false)
    assert.equal(c.d,race.trackLength)
  }
})
test('the race ends when the countdown runs out and late cars score nothing',()=>{
  const race=new Race(setup(1,1)),[winner,...rest]=race.cars
  assert.equal(race.finishLeft,undefined)
  rest.forEach((c,i)=>Object.assign(c,{startTick:0,d:200+12*i}))
  Object.assign(winner,{startTick:0,d:race.trackLength-5,v:30})
  while(!race.done && race.tick<60*hz){
    for(const c of rest)if(!isFinite(c.time))c.v=0
    race.step()
    if(isFinite(winner.time) && !race.done)assert.ok(race.finishLeft>0 && race.finishLeft<=finishWindow)
  }
  assert.ok(race.done)
  assert.equal(race.tick,Math.ceil((winner.time+finishWindow)*hz))
  assert.equal(race.finishLeft,undefined)
  assert.deepEqual(finishers(race.cars),[winner.id])
  assert.ok(race.cars.every(c=>Number.isFinite(c.time)))
  assert.equal(race.cars.filter(c=>c.retired).length,7)
  const places=race.order.slice(1).map(c=>c.d)
  assert.deepEqual(places,[...places].sort((a,b)=>b-a))
})

test('many chaos races finish with sane values',()=>{
  for(let seed=1;seed<=40;seed++){
    const config=chaosConfig(seed,3,{model:modelIds[seed%6],part:seed%5})
    config.grid=drawGrid(seed,8).grid
    const race=new Race(config)
    while(!race.done){
      race.step()
      if(race.tick%30===0)for(const c of race.cars){
        assert.ok([c.d,c.v,c.x,c.sideSpeed,c.tire].every(Number.isFinite),`seed ${seed}`)
        assert.ok(c.pit || Math.abs(c.x)<=c.edge+1e-6,`seed ${seed}: x ${c.x}`)
        assert.ok(c.v<70,`seed ${seed}: v ${c.v}`)
      }
      assert.ok(race.tick<400*hz,`seed ${seed} never ends`)
    }
    const ids=finishers(race.cars),[mine,theirs]=teamScore(ids)
    assert.equal(ids.length,race.cars.filter(c=>!c.retired).length)
    assert.equal(mine+theirs,chaosPoints.slice(0,ids.length).reduce((a,b)=>a+b))
  }
})
test('seeking back and forth lands on the same state',()=>{
  const at=(race,tick)=>{
    while(race.tick<tick)race.step()
    return race.cars.map(c=>[c.d,c.x,c.v,c.air,c.knock,c.spin,c.hits])
  }
  const config=setup(9,3),once=new Race(structuredClone(config))
  const early=at(once,20*hz),late=at(once,40*hz)
  assert.deepEqual(at(new Race(structuredClone(config)),20*hz),early)
  assert.deepEqual(at(new Race(structuredClone(config)),40*hz),late)
})
test('a chaos record survives export and import',async()=>{
  const config=setup(5,2),run=()=>{const race=new Race(structuredClone(config));while(!race.done)race.step();return race}
  const record=createRecord(config,run())
  const read=await checkRecord(parseRecord(JSON.parse(JSON.stringify(record))))
  assert.deepEqual(read.config,record.config)
  assert.deepEqual(read.results,record.results)
  assert.deepEqual(createRecord(read.config,run()).results,record.results)
  const broken=JSON.parse(JSON.stringify(record))
  broken.config.cars.pop()
  await assert.rejects(checkRecord(parseRecord(broken)),/比賽設定無效/)
})

test('a pack bumping on the grid always gets away',()=>{
  // These starts once locked up: every touch took the wheel again, so nobody ever drove off.
  for(const n of [12,34,51]){
    const config=chaosConfig(n*7919,1,{model:modelIds[n%6],part:n%5})
    config.grid=drawGrid(config.seed,8).grid
    const race=new Race(config)
    while(race.tick<15*hz)race.step()
    for(const c of race.cars)assert.ok(c.d>60,`start ${n}: car ${c.id} is still at ${c.d}`)
  }
})
