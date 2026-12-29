import test from 'node:test'
import assert from 'node:assert/strict'
import * as sim from '../rulesets/v26/rules.ts'
import {digest,condense,schedule,silences,fillIn,raceKey,due,captionAt,lead,resume} from '../src/commentary/commentary.ts'
import {withPreview} from '../src/commentary/preview.ts'
import {fitWords} from '../src/garage/trackFit.ts'
import {trackIds} from '../rulesets/v26/courses.ts'
import {detect} from '../src/game/incidents.ts'
import {chaosConfig,finishers,teamOf,teamScore} from '../src/game/chaos.ts'

const names=['赤焰','海浪','芒果','葡萄']
const clip=(t,duration)=>({t,text:'句'+t,file:t+'.mp3',duration})

test('schedule queues overlapping lines',()=>{
  assert.deepEqual(schedule([clip(0,3),clip(1,2)]).map(s=>s.start),[0,3])
})
test('schedule drops lines more than 4 s late',()=>{
  const slots=schedule([clip(0,10),clip(2,1),clip(11,1)])
  assert.deepEqual(slots.map(s=>[s.t,s.start]),[[0,0],[11,11]])
})
test('the opening plays before GO and sets how long the grid waits',()=>{
  const slots=schedule([clip(-12,4),clip(-6,2),clip(0,1)])
  assert.deepEqual(slots.map(s=>s.start),[-12,-6,0])
  assert.equal(lead(slots),12)
  assert.equal(lead(schedule([clip(1,1)])),3)
  assert.equal(lead(schedule([clip(-2,1)])),3)
})
test('digest lists the grid left to right',()=>{
  const config=sim.solo(7,0)
  assert.deepEqual(digest(sim,config,names).grid,names.slice(0,config.cars.length))
  config.grid=[2,0,3,1]
  assert.deepEqual(digest(sim,config,names).grid,[names[1],names[3],names[0],names[2]])
})
test('silences are the stretches of 3 s or more without a voice, up to the last finish, but not the countdown',()=>{
  const clips=[{t:-6,text:'a',file:'00.mp3',duration:2},{t:3,text:'b',file:'01.mp3',duration:1.23},{t:9.23,text:'c',file:'02.mp3',duration:2},
    {t:15,text:'d',file:'03.mp3',duration:1}]
  assert.deepEqual(silences(clips,22),[{from:0,to:3},{from:4.3,to:9.2},{from:11.3,to:15},{from:16,to:22}])
  assert.deepEqual(silences(clips,18.9),[{from:0,to:3},{from:4.3,to:9.2},{from:11.3,to:15}],'a short wait for the last finish is fine')
  assert.deepEqual(silences([{t:6,text:'a',file:'00.mp3',duration:1}],8),[{from:0,to:6}],'without an opening it counts from GO')
})
test('a filler goes only where it fits, so no written line is pushed late',()=>{
  const gaps=[{from:10,to:16},{from:30,to:36}]
  const clip=(t,duration,text='x')=>({t,text,file:'00.mp3',duration})
  assert.deepEqual(fillIn([clip(11,2),clip(5,1),clip(20,1)],gaps).map(c=>c.t),[11],'outside a silence')
  assert.deepEqual(fillIn([clip(15,3)],gaps).map(c=>c.t),[13],'moved earlier to end in time')
  assert.deepEqual(fillIn([clip(31,7)],gaps),[],'too long for the silence')
  assert.deepEqual(fillIn([clip(10,4),clip(12,2),clip(13,2)],gaps).map(c=>c.t),[10,14],'one after another')
})
test('schedule sorts by t',()=>{
  assert.deepEqual(schedule([clip(5,1),clip(1,1)]).map(s=>s.t),[1,5])
})
test('digest is deterministic and ends with results',()=>{
  const config=sim.solo(7,0)
  const a=digest(sim,config,names), b=digest(sim,config,names)
  assert.deepEqual(a,b)
  assert.equal(a.results.length,config.cars.length)
  assert.ok(a.duration>0)
  assert.ok(a.events.length>0)
  a.events.forEach((e,i)=>{if(i)assert.ok(e.t>=a.events[i-1].t)})
  assert.equal(a.laps,config.laps)
})
test('digest does not change the race',()=>{
  const config=sim.solo(11,1)
  const race=new sim.Race(structuredClone(config))
  while(!race.done)race.step()
  assert.deepEqual(digest(sim,config,names).results.map(r=>r.name),race.order.map(c=>names[c.id]))
})
test('raceKey is 16 hex chars and stable',async()=>{
  const key=await raceKey(sim.solo(3,0))
  assert.match(key,/^[0-9a-f]{16}$/)
  assert.equal(await raceKey(sim.solo(3,0)),key)
  assert.notEqual(await raceKey(sim.solo(4,0)),key)
})
test('due plays a line only near its start and skips lines missed during a stall',()=>{
  const slots=schedule([clip(0,2),clip(3,2),clip(6,2)])
  const played=new Set()
  assert.deepEqual(due(slots,played,-1),{play:[],caption:undefined})
  assert.deepEqual(due(slots,played,0.1).play.map(s=>s.t),[0])
  assert.equal(due(slots,played,0.5).caption,'句0')
  // The tab was hidden from 0.5 s to 7 s: line 3 is over, line 6 just started.
  const late=due(slots,played,7)
  assert.deepEqual(late.play.map(s=>s.t),[6])
  assert.equal(late.caption,'句6')
  assert.deepEqual(due(slots,played,7.2).play,[])
})
test('a passage shows one sentence at a time, each for its share of the clip',()=>{
  const slot={t:0,start:10,duration:8,file:'00.mp3',text:'欸！芒果起步就撞牆了喔。結果薯條從旁邊溜過去！'}
  const shown=new Set()
  for(let t=10;t<18;t+=.1)shown.add(captionAt(slot,t))
  assert.deepEqual([...shown],['欸！芒果起步就撞牆了喔。','結果薯條從旁邊溜過去！'])
  assert.equal(captionAt(slot,18),'結果薯條從旁邊溜過去！')
  assert.equal(captionAt({...slot,text:'沒有標點'},12),'沒有標點')
  assert.equal(captionAt({...slot,text:'……'},12),'……')
})
test('the caster knows the circuit and how the cars suit it before the start',()=>{
  for(const track of [undefined,...trackIds]){
    const config=sim.solo(7,0,4,3)
    if(track)config.track=track
    config.cars[1].driving='aggressive'
    const plain=digest(sim,config,names),d=withPreview(plain,sim,config)
    assert.ok(d.track.name && d.track.note)
    assert.deepEqual(d.results,plain.results)
    for(const car of d.cars){
      assert.ok(car.note && car.partQuality && car.partEffect)
      assert.ok(fitWords.includes(car.carFit) && fitWords.includes(car.partFit))
    }
    assert.match(d.cars[1].driving,/瘋狗/)
    assert.equal(d.cars[0].driving,undefined)
  }
})
test('the caster is told what the own car card says, and of no other car',()=>{
  const config=sim.solo(7,0,4,3),plain=digest(sim,config,names)
  const own={id:0,carName:'地瓜鳥',about:'快要滅絕',riders:['狐狸']},d=withPreview(plain,sim,config,own)
  assert.deepEqual([d.cars[0].name,d.cars[0].carName,d.cars[0].about,d.cars[0].riders],[names[0],'地瓜鳥','快要滅絕',['狐狸']])
  assert.ok(d.cars.slice(1).every(car=>car.carName===undefined && car.about===undefined))
  assert.ok(d.cars[0].note && d.cars[0].carFit)
  assert.equal(withPreview(plain,sim,config).cars[0].carName,undefined)
})
test('a line of the second person is told apart on screen',()=>{
  const slots=schedule([clip(0,2),{...clip(3,2),by:'side'}])
  assert.deepEqual(due(slots,new Set(),1),{play:[slots[0]],caption:'句0'})
  assert.equal(due(slots,new Set(),4).by,'side')
})
test('resume after a jump: lines begun count as played, the one on air picks up mid-way',()=>{
  const slots=schedule([clip(-5,2),clip(0,3),clip(10,2)])
  const mid=resume(slots,1.5)
  assert.deepEqual([...mid.played].map(s=>s.t),[-5,0])
  assert.equal(mid.airing.slot.t,0)
  assert.equal(mid.airing.offset,1.5)
  const quiet=resume(slots,5)
  assert.equal(quiet.airing,undefined)
  assert.equal(resume(slots,-10).played.size,0)
})

test('the digest names cars as the garage does',async()=>{
  const config=sim.solo(3,0)
  config.cars[0].model='jeep'
  config.cars[1].model='duck'
  const cars=digest(sim,config,['甲','乙','丙']).cars.map(c=>c.model)
  assert.deepEqual(cars.slice(0,2),['越野吉普','橡皮鴨'])
})
test('the digest tells who ran into whom as the crash report does',()=>{
  let checked=0
  for(let seed=1;seed<=5;seed++){
    const config=sim.solo(seed,seed%4)
    const hits=detect(sim,config).incidents.filter(i=>i.kind==='rearHit')
    const told=digest(sim,config,names).events.filter(e=>e.type==='追撞')
    assert.equal(told.reduce((n,e)=>n+(e.count??1),0),hits.length)
    for(const e of told){
      assert.ok(hits.some(h=>h.t===e.t && names[h.carId]===e.car && names[h.otherId]===e.other),`${seed} ${e.t}`)
      checked++
    }
  }
  assert.ok(checked>0)
})
test('the digest gives causes, builds, and one order for the start',()=>{
  const config=sim.solo(1,1)
  config.cars[0].tuning={grip:2}
  const d=digest(sim,config,names)
  const reasons=[1,2,3,4,5].flatMap(seed=>digest(sim,sim.solo(seed,seed%4),names).events).flatMap(e=>[...e.why??[],...e.otherWhy??[]])
  assert.ok(reasons.length>0)
  assert.ok(!reasons.some(r=>r.includes('配點')),'build points are told with the car')
  assert.ok(d.cars.every(c=>c.part))
  assert.deepEqual(d.cars[0].points,{抓地:2})
  assert.equal(d.cars[1].points,undefined)
  assert.equal(d.events.filter(e=>e.type==='起跑後排名').length,1)
  assert.ok(!d.events.some(e=>e.t<5 && e.type.includes('超車')))
  assert.ok(!reasons.some(r=>r.includes('{')))
})
test('a chaos digest names the events of the die',()=>{
  const cars=Array.from({length:20},(_,i)=>'車'+i)
  const fates=[1,2,3,4,5].flatMap(seed=>digest(sim,chaosConfig(seed,3,{model:'jeep',part:0}),cars).events.filter(e=>e.type==='突發事件'))
  assert.ok(fates.length>0 && fates.every(e=>e.detail))
})
test('a chaos digest tells the teams and the score, not every pass',()=>{
  const cars=['一','二','三','四','五','六','七','八']
  let launches=0
  for(const seed of [5,8]){
    const config=chaosConfig(seed,3,{model:'jeep',part:0}),d=digest(sim,config,cars)
    assert.equal(d.mode,'chaos')
    assert.deepEqual(d.teams,[{name:'藍方',cars:cars.slice(0,4)},{name:'紅方',cars:cars.slice(4)}])
    // The score is the one the results page counts.
    const race=new sim.Race(structuredClone(config))
    while(!race.done)race.step()
    const home=finishers(race.cars),score=teamScore(home)
    assert.deepEqual(d.score,{藍方:score[0],紅方:score[1]})
    assert.equal(d.winner,score[0]===score[1]?d.teams[teamOf(home[0])].name:score[0]>score[1]?'藍方':'紅方')
    assert.equal(d.results.reduce((sum,r)=>sum+r.points,0),score[0]+score[1])
    assert.deepEqual(d.results.filter(r=>r.late).map(r=>r.name).sort(),race.cars.filter(c=>!home.includes(c.id)).map(c=>cars[c.id]).sort())
    assert.ok(d.lapOrder.every(l=>l.score.藍方+l.score.紅方===39))
    assert.ok(!d.events.some(e=>e.type==='超車' || e.type==='被撞飛'))
    assert.ok(d.events.filter(e=>e.type==='進入最後一圈').length<=1)
    const hits=d.events.filter(e=>e.type==='撞飛')
    launches+=hits.length
    assert.ok(hits.every(e=>e.car && e.other))
    // One blow is told once.
    assert.ok(!hits.some(h=>d.events.some(e=>(e.type==='追撞' || e.type==='側撞') && e.t===h.t && e.car===h.car && e.other===h.other)))
    for(const e of d.events)if(e.other){
      const same=teamOf(cars.indexOf(e.car))===teamOf(cars.indexOf(e.other))
      assert.equal(e.mate===true,same)
    }
  }
  assert.ok(launches>0)
})
test('a racing digest has no teams',()=>{
  const d=digest(sim,sim.solo(7,0),names)
  for(const key of ['mode','teams','score','winner'])assert.equal(key in d,false)
  assert.ok(d.results.every(r=>!('points' in r)))
})
test('condense counts repeats and joins a pass with the lead it takes',()=>{
  const e=(t,type,car='甲',other='乙')=>({t,type,car,other})
  assert.deepEqual(condense([e(10,'追撞'),e(12,'追撞'),e(14,'追撞'),e(20,'追撞'),e(20.5,'追撞','乙','甲')]),
    [{...e(10,'追撞'),count:3,until:14},e(20,'追撞'),e(20.5,'追撞','乙','甲')])
  assert.deepEqual(condense([{...e(10,'超車'),why:['出彎渦輪']},e(10.2,'搶下領先')]).map(x=>[x.t,x.type,x.why]),[[10,'超車搶下領先',['出彎渦輪']]])
  assert.deepEqual(condense([{t:5,type:'打滑',car:'甲'},{t:6,type:'打滑轉圈',car:'甲'}]).map(x=>x.type),['打滑轉圈'])
})
