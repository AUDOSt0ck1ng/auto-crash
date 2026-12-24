import test from 'node:test'
import assert from 'node:assert/strict'
import {Race,hz} from '../src/game/race.ts'
import {drawGrid} from '../src/garage/gridDraw.ts'
import {modelIds} from '../src/game/modelIds.ts'
import {fateBanner,odds} from '../src/game/fateText.ts'
import {timeline} from '../src/game/timeline.ts'
import * as rules from '../rulesets/v26/rules.ts'
import {createRecord,parseRecord,checkRecord} from '../src/history/history.ts'
import {chaosConfig,chaosDefaults,fateIds,fateSeconds,leastInterval,rollCount,changedTuning,fullTuning} from '../src/game/chaos.ts'

const all=id=>Array(8).fill(id)
const setup=(id,seed=1,laps=6,extra={})=>{
  const config=chaosConfig(seed,laps,{model:modelIds[seed%6],part:seed%5})
  config.grid=drawGrid(seed,8).grid
  config.chaos={...id?{dice:all(id)}:{},...extra}
  return config
}
const until=(race,seconds)=>{while(!race.done && race.tick<seconds*hz)race.step();return race}
const start=chaosDefaults.every

test('the die has eight faces and the interval leaves room for the longest event',()=>{
  assert.equal(chaosDefaults.dice.length,8)
  assert.equal(leastInterval(chaosDefaults.dice),20)
  assert.equal(leastInterval(all('none')),5)
  assert.equal(leastInterval(all('swap')),8)
  // Sending a car back may turn into a spring storm.
  assert.equal(leastInterval(all('back')),fateSeconds.springs+1)
  assert.equal(rollCount(10,25),5)
  for(const chaos of [{every:19},{dice:all('swap'),every:7},{every:25.5},{every:121},{dice:all('none').slice(1)},{dice:all('rain')},{dice:'none'}])
    assert.throws(()=>new Race({...setup(),chaos}),RangeError,JSON.stringify(chaos))
  new Race({...setup(),chaos:{dice:all('swap'),every:8}})
  assert.equal(changedTuning(fullTuning({dice:[...chaosDefaults.dice]})),undefined)
})
test('a roll every interval, shown for two seconds before its name, and none on the final lap',()=>{
  const race=new Race(setup('none',2,8)),rolls=[],named=[]
  race.events.on('OnDice',e=>rolls.push(e.tick))
  race.events.on('OnFate',e=>named.push(e.tick))
  let finalLap
  while(!race.done){
    race.step()
    if(!finalLap && Math.max(...race.cars.map(c=>c.d))>=race.trackLength*7)finalLap=race.tick
  }
  assert.ok(rolls.length>=3)
  rolls.forEach((tick,i)=>assert.equal(tick,(i+1)*start*hz))
  assert.deepEqual(named,rolls.map(t=>t+2*hz))
  assert.ok(rolls.at(-1)<=finalLap)
  assert.equal(race.fate,undefined)
})
test('an uneventful die changes nothing in the race',()=>{
  const state=race=>race.cars.map(c=>[c.d,c.x,c.v,c.hits])
  const with25=until(new Race(setup('none',3)),60),with120=until(new Race(setup('none',3,6,{every:120})),60)
  assert.deepEqual(state(with25),state(with120))
})
test('a swap moves everyone and keeps the same places on the road',()=>{
  for(let seed=1;seed<=12;seed++){
    const race=until(new Race(setup('swap',seed)),start+4)
    race.cars.forEach(c=>{c.tire-=c.id})
    const before=race.cars.map(c=>({d:c.d,v:c.v,tire:c.tire,pit:c.pit}))
    race.events.on('OnSwap',()=>{
      const moving=before.map((_,i)=>i).filter(i=>!before[i].pit)
      const sorted=list=>[...list].sort((a,b)=>a-b)
      assert.deepEqual(sorted(moving.map(i=>race.cars[i].d)),sorted(moving.map(i=>before[i].d)))
      for(const i of moving){
        assert.notEqual(race.cars[i].d,before[i].d)
        assert.equal(race.cars[i].tire,before[i].tire)
        assert.ok(race.cars[i].pitNext>race.cars[i].d && race.cars[i].pitNext<=race.cars[i].d+race.trackLength)
      }
      race.swapped=true
    })
    race.step()
    assert.ok(race.swapped)
  }
})
test('a car sent back protests for four seconds, is refused at most once, and only front runners are picked',()=>{
  let denied=0,upheld=0
  for(let seed=1;seed<=30;seed++){
    const race=new Race(setup('back',seed,12,{every:15})),count=Array(8).fill(0),refused=Array(8).fill(0)
    race.events.on('OnFate',e=>{
      if(e.fate!=='back')return
      assert.ok(race.order.findIndex(c=>c.id===e.carId)<4)
      assert.ok(!race.cars[e.carId].pit)
    })
    race.events.on('OnVerdict',e=>{
      const c=race.cars[e.carId]
      count[c.id]++
      if(e.upheld)upheld++
      else{
        denied++
        refused[c.id]++
        assert.equal(count[c.id],1,'only the first protest can fail')
      }
      assert.equal(race.tick,race.fate.start+6*hz)
      assert.equal(c.held,true)
    })
    while(!race.done){
      race.step()
      const {fate}=race
      if(fate?.id==='back' && race.tick===fate.start+8*hz+1){
        const c=race.cars[fate.carId],into=c.d%race.trackLength
        assert.equal(c.held,false)
        if(fate.verdict==='denied'){
          assert.ok(into>=0 && into<60,`${into}`)
          assert.equal(Math.floor(c.d/race.trackLength),Math.floor(c.entryD/race.trackLength))
        }
      }
      if(fate?.id==='back' && race.tick===fate.start+5.9*hz && !race.cars[fate.carId].knock && !race.cars[fate.carId].air)
        assert.ok(race.cars[fate.carId].held)
      assert.ok(race.tick<500*hz)
    }
    assert.ok(refused.every(n=>n<=1))
  }
  assert.ok(denied>20 && upheld>20,`${denied} ${upheld}`)
})
test('nobody to send back turns into a spring storm',()=>{
  const race=until(new Race(setup('back',1)),start)
  for(const c of race.cars)Object.assign(c,{pit:'stop',pitBox:0,pitLeft:1e6})
  until(race,start+3)
  assert.equal(race.fate.id,'springs')
  assert.equal(race.fate.rolled,'back')
})
test('spikes cost fifty percent once and leak until the pits, without counting as wear',()=>{
  const race=until(new Race(setup('spikes',1)),start+8),{fate}=race,[c]=race.cars
  assert.equal(fate.lanes.length,2)
  for(const o of race.cars.slice(1))Object.assign(o,{d:c.d+race.trackLength*2+o.id*20,v:0,held:true})
  const at=Math.floor(c.d/race.trackLength)*race.trackLength+fate.at
  Object.assign(c,{d:at-2,x:fate.lanes[0],aim:fate.lanes[0],v:20,knock:0,air:0,rocket:0,spin:0,pit:'',tire:90,torn:0,leaking:false,spiked:-1})
  for(let i=0;i<hz/2;i++)race.step()
  assert.ok(c.leaking)
  assert.ok(c.tire<41 && c.tire>36,`${c.tire}`)
  const worn=100-c.tire-c.torn
  assert.ok(worn>9 && worn<13,`${worn}`)
  for(let i=0;i<hz;i++)race.step()
  assert.ok(c.tire<39)
  Object.assign(c,{pit:'stop',pitBox:0,pitLeft:1,held:false})
  c.pitNext=(Math.floor(c.d/race.trackLength)+1)*race.trackLength+race.course.pit.entry
  race.step()
  assert.deepEqual([c.leaking,c.torn],[false,0])
  assert.ok(c.tire>99)
})
test('a leaking car heads for the pits at the next entry, also after a knock, but not on the last lap',()=>{
  const near=(lap,state={})=>{
    const race=new Race(setup('none',1,6)),[c]=race.cars,entry=lap*race.trackLength+race.course.pit.entry
    for(const o of race.cars)Object.assign(o,{startTick:0,d:entry+150+o.id*20})
    Object.assign(c,{d:entry-60,pitNext:entry,serviceD:entry-100,tire:95,leaking:true,v:20,...state})
    race.step()
    return c.pitting
  }
  assert.equal(near(2),true)
  assert.equal(near(2,{pitDecided:true,pitting:false}),true)
  assert.equal(near(5),false)
  assert.equal(near(2,{leaking:false}),false)
})
test('spikes hit someone in most races but not everyone',()=>{
  let hit=0,rolls=0
  for(let seed=1;seed<=30;seed++){
    const race=new Race(setup('spikes',seed,6))
    race.events.on('OnFate',()=>rolls++)
    race.events.on('OnSpikes',()=>hit++)
    while(!race.done)race.step()
  }
  assert.ok(hit/rolls>.3 && hit/rolls<5,`${hit}/${rolls}`)
})
test('a spring storm throws cars back or sideways and then clears',()=>{
  let thrown=0
  for(let seed=1;seed<=10;seed++){
    const race=new Race(setup('springs',seed))
    race.events.on('OnSpring',e=>{
      const c=race.cars[e.carId]
      thrown++
      assert.ok(race.fate.id==='springs')
      assert.ok(c.airToD<c.airFromD && c.airFromD-c.airToD<=22)
    })
    until(race,start+5)
    assert.ok(race.fate.boards.length>=8)
    until(race,start+15)
    assert.equal(race.fate,undefined)
  }
  assert.ok(thrown>15,`${thrown}`)
})
test('a green light makes the next stop free, once',()=>{
  const race=until(new Race(setup('green',1)),start+4.1),[c]=race.cars
  assert.ok(race.cars.every(o=>o.freeStop))
  const entry=(Math.floor(c.d/race.trackLength)+1)*race.trackLength+race.course.pit.entry
  Object.assign(c,{d:entry-.1,pitNext:entry,x:4.8,aim:4.8,v:15,pitting:true,pitDecided:true,knock:0,air:0,rocket:0,spin:0,skidding:false})
  for(const o of race.cars.slice(1))o.d=c.d+100+o.id*20
  let stopped=0
  while(!c.pits && race.tick<(start+30)*hz){race.step();if(c.pit==='stop')stopped++}
  assert.equal(c.pits,1)
  assert.ok(stopped<5,`${stopped}`)
  assert.equal(c.freeStop,false)
})
test('the banner rolls, names the event and follows the protest',()=>{
  const race=new Race(setup('back',4)),names=race.cars.map(c=>`car${c.id}`),at=s=>fateBanner(until(race,start+s),names)
  assert.equal(at(-1),undefined)
  assert.equal(at(1).rolling,true)
  const shown=at(1.8)
  assert.deepEqual([shown.rolling,shown.face,shown.note],[false,race.fate.face+1,'遣返起點'])
  assert.match(at(3).note,/car\d 被點名/)
  assert.match(at(5).note,/car\d：我抗議/)
  assert.match(at(7).note,race.fate.verdict==='denied'?/抗議無效/:/抗議成功/)
  assert.equal(at(11),undefined)
  assert.equal(odds(chaosDefaults.dice),'遣返起點 12.5%・時空干涉 25%・道刺危機 25%・彈簧風暴 25%・綠色通道 12.5%')
})
test('replays mark what the die brought',()=>{
  const names=Array.from({length:8},(_,i)=>`car${i}`),marked=[]
  for(let seed=1;seed<=4;seed++)marked.push(...timeline(rules,setup('back',seed,8),names).moments.flatMap(m=>m.lines))
  assert.ok(marked.some(line=>/突發事件：遣返起點，car\d 被點名/.test(line)))
  assert.ok(marked.some(line=>/抗議(成功|無效)/.test(line)))
})
test('every event finishes many races, the same way twice and through a record',async()=>{
  for(const [n,id] of [undefined,...fateIds].entries())for(let seed=1;seed<=5;seed++){
    const config=setup(id,seed*31+n,5,{every:20}),run=()=>{
      const race=new Race(structuredClone(config)),log=[]
      for(const type of ['OnDice','OnFate','OnVerdict','OnSpikes','OnSpring','OnSwap'])race.events.on(type,e=>log.push(JSON.stringify(e)))
      while(!race.done){
        race.step()
        assert.ok(race.tick<500*hz,`${id} ${seed} never ends`)
        if(race.tick%30===0)for(const c of race.cars)
          assert.ok([c.d,c.v,c.x,c.tire].every(Number.isFinite) && (c.pit||Math.abs(c.x)<=c.edge+1e-6),`${id} ${seed}`)
      }
      return {race,log,result:race.cars.map(c=>[c.time,c.hits])}
    }
    const a=run(),b=run()
    assert.deepEqual(a.result,b.result)
    assert.deepEqual(a.log,b.log)
    if(seed===1){
      const copy=await checkRecord(parseRecord(JSON.parse(JSON.stringify(createRecord(config,a.race)))))
      assert.deepEqual(copy.config.chaos,config.chaos)
    }
  }
})
