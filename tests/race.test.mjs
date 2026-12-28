import {freshTires,tireFactors,temperatureState,heatRate} from '../src/game/tires.ts'
import test from 'node:test'
import {rollPart} from '../src/game/vehicles.ts'
import {equipmentSeed} from '../src/game/race.ts'
import assert from 'node:assert/strict'
import {duckSize,nextLeak,warpSeconds,warpLimit,Race,solo,draw,parts,hz,length,laps,half,straight,isFinalBend,gust,gustTicks,chargeTicks,warpRules} from '../src/game/race.ts'
import {simulator,supported} from '../rulesets/index.ts'

// Historical behavior belongs to each archived simulator.
const versions=new Map(await Promise.all(supported.map(async v=>[v,(await simulator(v)).Race])))
function fromConfig(config){
  const Simulator=versions.get(config.version)
  return new Simulator(config)
}

test('preview matches mounted parts for players and opponents',()=>{
  for(let seed=0;seed<100;seed++){
    const cfg=solo(seed,seed%parts.length)
    // Cars without a skill get a bonus of their own.
    for(const car of cfg.cars)car.skill='dash'
    const race=new Race(JSON.parse(JSON.stringify(cfg)))
    for(const c of race.cars){
      const p=rollPart(c.part,equipmentSeed(seed,c.id),c.model)
      assert.deepEqual(c.spec.equipment,p)
      const stat=parts[c.part].stat
      assert.equal(c.spec[stat],({top:39,turn:22,accel:12,boost:1})[stat]*(1+p.bonus/100))
      if(p.penalty)assert.equal(c.spec.turn,22*(1-p.penalty/100))
    }
  }
})
test('all integer bonuses and independent banana tradeoffs are reachable',()=>{
  const ranges=[[10,18],[9,14],[90,125],[20,30],[40,65]]
  ranges.forEach(([min,max],index)=>{
    const values=new Set()
    for(let seed=0;seed<20000;seed++){
      const p=rollPart(index,seed)
      assert.ok(p.bonus>=min && p.bonus<=max)
      if(index===3)assert.ok(p.penalty>=7 && p.penalty<=11)
      if(index===0)assert.equal(p.grade,[12,15,16,18,19].findIndex(v=>p.bonus<v))
      values.add(p.bonus+'/'+p.penalty)
    }
    assert.equal(values.size,(max-min+1)*(index===3?5:1))
  })
})
test('seeded drafts and replay after JSON transport',()=>{
  for(let seed=1;seed<=20;seed++){
    assert.equal(new Set(draw(seed)).size,3)
    const config=solo(seed,seed%5)
    const a=new Race(config),b=new Race(JSON.parse(JSON.stringify(config)))
    while(!a.done && a.tick<120*hz){
      a.step()
      b.step()
    }
    assert.ok(a.done)
    assert.deepEqual(a.order,b.order)
    assert.ok(a.order.every(c=>c.d===length*laps))
    assert.deepEqual(a.order.map(c=>c.time),a.cars.map(c=>c.time).sort((x,y)=>x-y))
  }
})
test('legacy parts retain their finish times and periodic turbo',()=>{
  const times=parts.map((_,i)=>{
    const r=fromConfig({...solo(11,i),version:17})
    while(!r.done){
      const t=r.tick
      r.step()
      if(i===4 && t<7*hz)assert.equal(r.cars[0].boost,t>=5*hz && t<6*hz)
    }
    return r.cars[0].time
  })
  assert.equal(new Set(times).size,5)
})
test('turbo boosts power and top speed for 3.5 seconds after exiting a bend',()=>{
  const r=new Race(solo(11,4,2)),c=r.cars[0]
  let ticks=0
  while(!r.done){
    const wasCurve=c.curve
    r.step()
    if(wasCurve && !c.curve && !ticks){
      assert.ok(c.boost)
      assert.ok(c.target>c.spec.top)
      assert.ok(c.acceleration>c.spec.power)
    }
    if(c.boost)ticks++
    else if(ticks)break
  }
  assert.equal(ticks,3.5*hz)
})
// Hand-placed scenarios start every car together, ignoring the lane stagger.
function staged(config){
  const r=fromConfig(config)
  for(const c of r.cars)c.startTick=0
  return r
}
function pair(part=0){
  const config=solo(1,part)
  config.cars[1].part=part
  // Plain stats: a skilled car has no bonus, and these tests end before a jump is due.
  for(const car of config.cars)car.skill='warp'
  const r=staged(config)
  r.cars.length=2
  return r
}
test('equal cars close a 15 m gap and carry draft through a lane change',()=>{
  const r=pair(1),[rear,front]=r.cars
  for(const c of r.cars)Object.assign(c,{d:15*c.id,v:39,x:1.6,aim:1.6})
  for(let i=0;i<2*hz;i++)r.step()
  assert.equal(front.draft,0)
  assert.ok(rear.draft>0 && rear.v>front.v)
  assert.ok(front.d-rear.d<10 && Math.abs(front.x-rear.x)>2.8)
  r.cars.pop()
  for(let i=0;i<3*hz;i++)r.step()
  assert.equal(rear.draft,0)
})
test('draft requires a fast enough car ahead in range and aligned',()=>{
  for(const [d,x,v] of [[15,1.6,39],[33,4.8,39],[12,4.8,14],[-12,4.8,39]]){
    const r=pair()
    Object.assign(r.cars[1],{d,x,v})
    r.step()
    assert.equal(r.cars[0].draft,0)
  }
})
test('changing lanes reduces cruising speed slightly and recovers after settling',()=>{
  const r=pair(1),[car]=r.cars
  r.cars.length=1
  Object.assign(car,{v:39})
  for(let i=0;i<hz/4;i++)r.step()
  assert.ok(car.x<4.8)
  assert.equal(car.v,39*.98)
  for(let i=0;i<hz;i++)r.step()
  assert.ok(car.v>38.99 && car.v<=39)
})
test('clear inside lane gives more corner progress at equal speed',()=>{
  const r=pair(),[outer,inner]=r.cars
  r.tick=1 // Compare fixed lanes between steering decisions.
  for(const c of r.cars)Object.assign(c,{d:150,v:20})
  r.step()
  assert.equal(outer.v,inner.v)
  assert.ok(inner.d>outer.d)
  while(r.tick<=30)r.step()
  assert.ok(inner.aim<inner.x)
})
test('faster car moves around a slower leader',()=>{
  const r=pair(),[rear,front]=r.cars
  Object.assign(rear,{x:1.6,aim:1.6,v:38,temperature:80})
  Object.assign(front,{d:10,v:26,temperature:80})
  for(let i=0;i<hz*2;i++)r.step()
  assert.ok(rear.d>front.d)
  assert.equal(rear.hits,0)
})
test('rear impact across lap boundary slows trailing car',()=>{
  const r=pair(),[rear,front]=r.cars
  Object.assign(rear,{x:1.6,aim:1.6,v:40,d:length-2})
  Object.assign(front,{d:2.15,v:22})
  r.step()
  assert.equal(rear.hits,1)
  assert.ok(rear.v<front.v)
  assert.ok(front.d+length-rear.d>=4.099)
})
test('side contact separates cars and costs speed',()=>{
  const r=pair(),[a,b]=r.cars
  Object.assign(a,{x:2.56,aim:-1.6,v:25})
  Object.assign(b,{x:0,aim:1.6,v:25})
  r.step()
  assert.ok(a.x-b.x>=2.549)
  assert.ok(a.v<25 && b.v<25)
  assert.equal(a.hits,1)
})

test('chassis and tuning apply per car, including side impact loss',()=>{
  const config=solo(1,0)
  config.cars[0].tuning={protection:2,handling:2}
  config.cars[1]={model:'agile',part:0,tuning:{}}
  const r=staged(JSON.parse(JSON.stringify(config)))
  const [a,b]=r.cars
  assert.ok(a.spec.top>b.spec.top && a.spec.turn<b.spec.turn)
  assert.ok(a.spec.lanePenalty<.02)
  Object.assign(a,{x:(a.box.width+b.box.width)/2+.01,aim:-1.6,v:25})
  Object.assign(b,{x:0,aim:1.6,v:25})
  r.cars.length=2
  r.step()
  assert.equal(a.hits,1)
  assert.ok(a.v>b.v)
})
test('reject unknown models, invalid parts and out-of-budget tuning',()=>{
  for(const override of [{model:'unknown'},{part:99},{tuning:{engine:3}},
    {tuning:{engine:2,grip:2,handling:1}},{tuning:{engine:-1}},
    {tuning:{protection:1.5}},{tuning:{top:100}}]){
    const config=solo(1,0)
    Object.assign(config.cars[0],override)
    assert.throws(()=>new Race(config),RangeError)
  }
})

test('ruleset 24 releases each occupied grid slot on its scheduled tick',()=>{
  for(const count of [2,3,4]){
    const race=new Race(solo(42,0,count))
    const ticks=[0,14,29,39].slice(0,count)
    assert.deepEqual(race.cars.map(c=>c.startTick),ticks)
    for(let tick=0;tick<=ticks.at(-1);tick++){
      race.step()
      race.cars.forEach((c,i)=>assert.equal(c.d>0,tick>=ticks[i]))
    }
  }
})
test('delayed starter stays still until the specified tick',()=>{
  const r=pair()
  const c=r.cars[1]
  c.startTick=15
  for(let i=0;i<15;i++)r.step()
  assert.equal(c.d,0)
  assert.equal(c.v,0)
  r.step()
  assert.ok(c.d>0 && c.d<r.cars[0].d)
})

function warpPair(){
  const cfg=solo(9,1)
  cfg.cars[0].skill='warp'
  const r=new Race(cfg)
  r.cars.length=2
  r.cars[0].d=length+5
  r.cars[1].d=length+85
  return r
}
test('warp charges for two seconds and uses release speed only once',()=>{
  const r=warpPair(), c=r.cars[0]
  for(let i=0;i<2*hz-1;i++)r.step()
  assert.equal(c.charge,1)
  assert.equal(c.jumpTick,-1)
  r.step()
  assert.equal(c.jumpTick,2*hz)
  assert.ok(Math.abs(c.d-c.entryD-c.jumpSeconds*c.v)<1e-7)
  while(!r.done)r.step()
  assert.equal(c.jumpTick,2*hz)
})
test('leader cannot charge or release warp',()=>{
  const r=warpPair(), [c,b]=r.cars
  r.step()
  assert.ok(c.charge)
  b.d=c.d-20
  r.step()
  assert.equal(c.charge,0)
  r.step()
  assert.equal(c.charge,0)
  assert.equal(c.jumpTick,-1)
})
test('warp curves away from an occupied destination',()=>{
  const r=warpPair(), [c,b]=r.cars
  r.tick=1
  Object.assign(c,{v:20,charge:1})
  Object.assign(b,{d:c.d+20.1*warpSeconds(r.seed,c.id),x:c.x,aim:c.x,v:20})
  r.step()
  assert.equal(c.jumpTick,2)
  assert.ok(Math.abs(c.x-b.x)>=3)
  assert.ok(c.d<c.entryD+c.v*c.jumpSeconds && c.d>c.entryD+c.v*c.jumpSeconds-1)
})
test('ramming a charging car costs no speed',()=>{
  const r=warpPair(),[c,b]=r.cars
  r.tick=1
  r.cars.push(new Race(solo(1,1)).cars[2])
  Object.assign(r.cars[2],{d:c.d-4.11,v:32,x:c.x,aim:c.x})
  r.step()
  assert.ok(c.charge && b.d>c.d)
  assert.ok(r.cars[2].v>=32)
})
test('warp can finish at the release tick and does not add extra laps',()=>{
  const r=warpPair(),[c,b]=r.cars
  r.tick=1
  Object.assign(c,{d:length*laps-50,v:22,charge:1})
  b.d=c.d+25
  r.step()
  assert.equal(c.time,2/hz)
  assert.equal(c.d,length*laps)
})
test('warp rolls are repeatable with 50/35/15 weights',()=>{
  const counts=[0,0,0]
  for(let seed=0;seed<10000;seed++){
    const seconds=warpSeconds(seed,0)
    assert.equal(seconds,warpSeconds(seed,0))
    counts[seconds-3]++
  }
  for(const [i,n] of [5000,3500,1500].entries())assert.ok(Math.abs(counts[i]-n)<100)
})
test('dash banks energy in bends, launches on straight and stops at next turn',()=>{
  const config=solo(42,1)
  config.cars[0].skill='dash'
  const r=new Race(config),c=r.cars[0]
  r.cars.length=1
  Object.assign(c,{energy:100,d:165,v:25,temperature:80})
  r.step()
  assert.equal(c.dashCount,0)
  c.d=length/2+52
  r.step()
  assert.equal(c.dashCount,1)
  assert.equal(c.energy,0)
  assert.equal(c.target,78)
  assert.ok(Math.abs(c.acceleration-60)<1e-6)
  while(!c.curve)r.step()
  assert.equal(c.dashLeft,0)
  assert.ok(c.dashTicks<2.5*hz)
})
test('dash collision income has a separate one second cooldown',()=>{
  const config=solo(42,1)
  config.cars[0].skill='dash'
  const r=staged(config),[c,b]=r.cars
  r.cars.length=2
  function crash(){
    Object.assign(c,{d:0,v:40,x:1.6,aim:1.6,impact:0})
    Object.assign(b,{d:4.15,v:20,impact:0})
    r.step()
  }
  crash()
  assert.ok(Math.abs(c.energy-20.05)<1e-6)
  crash()
  assert.ok(Math.abs(c.energy-20.1)<1e-6)
})

function listen(race,...types){
  const log=[]
  for(const type of types)race.events.on(type,e=>log.push(e))
  return log
}
test('event order replays and passive listeners preserve results',()=>{
  const cfg=solo(42,3)
  cfg.cars[0].skill='warp'
  cfg.cars[1].skill='dash'
  const types=['OnRaceStart','OnCollision','OnOvertake','OnEnterSlipstream','OnSkillCharge','OnSkillActivate','OnSkillEnd','OnFinalLap']
  const a=new Race(cfg),b=new Race(cfg),plain=new Race(cfg)
  const log=listen(a,...types), replay=listen(b,...types)
  const off=a.events.on('OnFinalLap',()=>assert.fail('listener removed'))
  off()
  for(const r of [a,b,plain])while(!r.done)r.step()
  assert.deepEqual(log,replay)
  assert.deepEqual(a.order,plain.order)
  assert.deepEqual(log[0],{type:'OnRaceStart',tick:0,seed:42})
  assert.equal(log.filter(e=>e.type==='OnRaceStart').length,1)
  assert.equal(log.filter(e=>e.type==='OnFinalLap').length,4)
  assert.ok(log.every(Object.isFrozen))
  assert.equal(log.filter(e=>e.type==='OnCollision').length,a.cars.reduce((n,c)=>n+c.hits,0)/2)
  assert.equal(log.filter(e=>e.type==='OnSkillActivate'&&e.skill==='dash').length,a.cars[1].dashCount)
})
test('warp activation and cancellation have distinct lifecycles',()=>{
  for(const cancel of [true,false]){
    const r=warpPair()
    const log=listen(r,'OnSkillCharge','OnSkillActivate','OnSkillEnd')
    r.step()
    if(cancel)r.cars[1].d=length-1
    while(r.cars[0].charge)r.step()
    assert.deepEqual(log.map(e=>e.type),cancel?['OnSkillCharge','OnSkillEnd']:['OnSkillCharge','OnSkillActivate','OnSkillEnd'])
    assert.equal(log.at(-1).reason,cancel?'cancelled':'completed')
  }
})
test('draft entry and overtake fire once per transition',()=>{
  const r=pair()
  const [rear,front]=r.cars
  Object.assign(rear,{x:1.6,aim:1.6,v:38,temperature:80})
  Object.assign(front,{d:10,v:26,temperature:80})
  const log=listen(r,'OnEnterSlipstream','OnOvertake')
  for(let i=0;i<2*hz;i++)r.step()
  assert.equal(log.filter(e=>e.type==='OnEnterSlipstream'&&e.carId===0).length,1)
  assert.equal(log.filter(e=>e.type==='OnOvertake'&&e.carId===0&&e.otherId===1).length,1)
})
test('one to four entrants preserve the grid and all finish',()=>{
  const full=solo(101,3)
  for(const count of [1,2,3,4]){
    const cfg=solo(101,3,count)
    assert.deepEqual(cfg.cars,full.cars.slice(0,count))
    cfg.cars[0].skill='warp'
    const race=new Race(cfg)
    while(!race.done && race.tick<120*hz)race.step()
    assert.equal(race.order.length,count)
    assert.ok(race.done)
    if(count===1)assert.equal(race.cars[0].jumpTick,-1)
  }
  for(const count of [0,5,1.5])assert.throws(()=>solo(0,0,count),RangeError)
  assert.throws(()=>new Race({...full,cars:[]}),RangeError)
})

test('tire parts change driving wear only from ruleset 18',()=>{
  for(const [part,version,rate] of [[1,18,1.4],[3,18,.75],[1,17,1],[3,17,1]]){
    const r=fromConfig({...solo(2,part,1),version}),c=r.cars[0]
    r.tick=1
    c.x=c.aim=1.6
    r.step()
    assert.ok(Math.abs(c.tire-(100-.1*rate/hz))<1e-9)
  }
})
test('dash consumes extra rubber only on active steps, new races reset tires',()=>{
  const config=solo(2,0,1)
  config.cars[0].skill='dash'
  const r=new Race(config),c=r.cars[0]
  r.tick=1
  c.x=c.aim=1.6 // Stay in a central lane to isolate dash wear.
  c.energy=100
  r.dashDuration=hz
  for(let i=0;i<hz;i++)r.step()
  assert.ok(Math.abs(c.tire-96.9)<1e-7)
  assert.equal(c.dashLeft,0)
  assert.equal(new Race(config).cars[0].tire,100)
})
test('worn tires reduce acceleration, braking, corner and lateral speed but retain straight target',()=>{
  function run(tire,d,v,aim=4.8){
    const r=new Race(solo(4,1,1)),c=r.cars[0]
    r.tick=1
    Object.assign(c,{tire,d,v,aim})
    r.step()
    return c
  }
  assert.ok(run(40,0,0).v<run(100,0,0).v)
  assert.equal(run(40,0,0).target,run(100,0,0).target)
  assert.ok(run(40,150,48).v>run(100,150,48).v)
  assert.ok(run(40,150,48).target<run(100,150,48).target)
  assert.ok(run(40,0,0,1.6).x>run(100,0,0,1.6).x)
  assert.equal(run(0,150,30).tire,0)
})
test('rear impact wears both sets once, finish freezes tire state',()=>{
  const r=pair(),[a,b]=r.cars
  r.tick=1
  Object.assign(a,{x:b.x,aim:b.x,v:40})
  Object.assign(b,{d:4.15,v:20})
  r.step()
  for(const c of r.cars)assert.ok(c.tire<98.26 && c.tire>98.22)
  r.step()
  for(const c of r.cars)assert.ok(c.tire>98.21)
  while(!r.done)r.step()
  const final=a.tire
  r.step()
  assert.equal(a.tire,final)
})
test('duck bounces sideways without impact speed loss and deflates on hit three',()=>{
  const cfg=solo(2,1,2)
  cfg.cars[0].model='duck'
  const r=staged(cfg),[a,b]=r.cars
  r.tick=1
  Object.assign(a,{d:0,x:2.56,aim:-1.6,v:25,hits:2})
  Object.assign(b,{d:0,x:0,aim:1.6,v:25})
  r.step()
  assert.equal(a.size,.85)
  assert.ok(a.v>25 && b.v<25)
  const x=a.x
  for(let i=0;i<15;i++)r.step()
  assert.ok(a.x>x+.6)
  assert.equal(a.hits,3)
})
test('duck rolls once per encounter and MISS skips impact wear and dash charge',()=>{
  for(const seed of [3,1,3]){
    const cfg=solo(seed,1,2)
    Object.assign(cfg.cars[0],{model:'duck',skill:'dash'})
    const r=new Race(cfg),[a,b]=r.cars
    r.tick=1
    Object.assign(a,{hits:9,size:.4,d:0,v:40,x:1.6,aim:1.6})
    Object.assign(b,{d:4.11,v:20,x:1.6,aim:1.6})
    for(let i=0;i<15;i++)r.step()
    assert.equal(r.encounters[1],1)
    assert.equal(a.misses,seed===3?1:0)
    assert.equal(b.hits,1-a.misses)
    assert.equal(a.hits,9+b.hits)
    assert.ok(a.v>35)
    assert.equal(a.energy<1 && a.tire>99,seed===3)
  }
})
test('deflation limits target speed on straights and bends, including dash',()=>{
  for(const d of [0,half-10])for(const dash of [false,true]){
    const targets=[1,.85,.7,.55,.4].map(size=>{
      const cfg=solo(7,1,1)
      Object.assign(cfg.cars[0],{model:'duck',skill:'dash'})
      const r=new Race(cfg)
      r.tick=1
      Object.assign(r.cars[0],{d,size,dashLeft:dash?100:0})
      r.step()
      return r.cars[0].target
    })
    targets.forEach((v,i)=>assert.ok(Math.abs(v/targets[0]-(1-i*.03))<1e-8))
  }
})

test('custom laps round trip and emit one final lap per car',()=>{
  for(const count of [1,7,30]){
    const cfg=solo(42,1,4,count)
    cfg.cars[0].skill='warp'
    cfg.cars[2].model='duck'
    cfg.cars[2].skill='dash'
    const race=new Race(JSON.parse(JSON.stringify(cfg)))
    let final=0
    race.events.on('OnFinalLap',()=>final++)
    while(!race.done && race.tick<60*count*hz)race.step()
    assert.ok(race.done)
    assert.equal(final,4)
    assert.ok(race.cars.every(c=>c.d===count*length))
    if(count===1)assert.ok(race.cars[0].jumpTick<0)
  }
  for(const n of [0,31,1.5])assert.throws(()=>new Race(solo(1,1,4,n)),RangeError)
})
test('duck leak thresholds depend on the starting field and match telemetry',()=>{
  for(const [count,limits] of [[1,[]],[2,[3,5,7,9]],[3,[4,6,9,11]],[4,[5,8,11,14]]]){
    for(let hits=0;hits<=16;hits++){
      const stage=limits.filter(n=>hits>=n).length
      assert.equal(duckSize(hits,count),[1,.85,.70,.55,.40][stage])
      assert.equal(nextLeak(hits,count),limits[stage])
    }
  }
})
test('warp refills on laps 2, 5, 8 and rolls by successful cast',()=>{
  const cfg=solo(42,1,2,10)
  cfg.cars[0].skill='warp'
  const r=new Race(cfg),[a,b]=r.cars
  for(const [index,lap] of [2,5,8].entries()){
    assert.equal(a.nextWarpLap,lap)
    a.d=(lap-1)*length-1
    b.d=a.d+190
    r.step()
    assert.equal(a.charge,0)
    a.d=(lap-1)*length
    for(let i=0;i<2*hz;i++)r.step()
    assert.equal(a.jumpCount,index+1)
    assert.equal(a.jumpSeconds,warpSeconds(cfg.seed,0,index))
  }
  while(!r.done && r.tick<300*hz)r.step()
  assert.ok(r.done)
  assert.equal(a.jumpCount,3)
})
test('warp charges by distance, so long circuits refill as often as the forest',()=>{
  assert.deepEqual([1,2,3,4,5,8,10].map(warpLimit),[0,1,1,1,2,3,3])
  for(const track of ['industrial-a','coast-b','night-market-c']){
    const cfg={...solo(42,1,2,3),track}
    cfg.cars[0].skill='warp'
    const r=new Race(cfg),[a,b]=r.cars
    for(const [index,metres] of [length,4*length,7*length].entries()){
      // Straight past any pit stop, so that only the regular charges count.
      for(const c of r.cars)Object.assign(c,{pitNext:Infinity,tire:100,x:4.8*(c.id?1:-1),aim:4.8*(c.id?1:-1)})
      a.d=metres-1
      b.d=a.d+190
      r.step()
      assert.equal(a.charge,0)
      a.d=metres
      for(let i=0;i<2*hz;i++)r.step()
      assert.equal(a.jumpCount,index+1,`${track} ${index}`)
    }
  }
})
test('opening a portal spends the charge even when the car takes the lead',()=>{
  const cfg=solo(9,1,2,9)
  cfg.cars[0].skill='warp'
  const r=new Race(cfg),[a,b]=r.cars
  a.d=length
  b.d=a.d+100
  r.step()
  assert.ok(a.charge)
  b.d=a.d-100
  r.step()
  assert.equal(a.charge,0)
  assert.equal(a.jumpCount,0)
  assert.equal(a.warpUses,1)
  assert.equal(a.nextWarpLap,5)
  b.d=a.d+200
  for(let i=0;i<4*hz;i++)r.step()
  assert.equal(a.charge,0)
  assert.equal(a.jumpCount,0)
  a.d=length*4
  b.d=a.d+200
  for(let i=0;i<2*hz;i++)r.step()
  assert.equal(a.nextWarpLap,8)
  assert.equal(a.jumpCount,1)
  r.step()
  assert.equal(a.charge,0)
})
test('two separate rams interrupt the wormhole and consume the lap 2 charge',()=>{
  const cfg=solo(42,1,3,6)
  cfg.cars[0].skill='warp'
  const r=staged(cfg),[a,leader,ram]=r.cars
  const log=listen(r,'OnSkillCharge','OnSkillActivate','OnSkillEnd')
  r.tick=1
  Object.assign(a,{d:length+10,v:20})
  leader.d=a.d+200
  function hit(){
    Object.assign(ram,{d:a.d-4.11,v:32,x:a.x,aim:a.x})
    r.step()
    assert.ok(ram.v>=32)
  }
  hit()
  assert.equal(a.warpUses,1)
  assert.equal(a.nextWarpLap,5)
  for(let i=0;i<12;i++)r.step()
  assert.equal(a.warpHits,1)
  assert.ok(a.charge)
  ram.d=a.d-20
  r.step()
  hit()
  assert.equal(a.charge,0)
  assert.equal(a.warpHits,2)
  assert.equal(log.at(-1).reason,'interrupted')
  for(let i=0;i<4*hz;i++)r.step()
  assert.equal(a.jumpCount,0)
  assert.equal(a.charge,0)
  assert.equal(log.length,2)
  a.d=4*length
  leader.d=a.d+200
  ram.d=a.d-150
  for(let i=0;i<2*hz;i++)r.step()
  assert.equal(a.warpHits,0)
  assert.equal(a.warpUses,2)
  assert.equal(a.jumpCount,1)
  assert.equal(log.at(-1).reason,'completed')
})
test('a single active dash interrupts a charging portal from behind or alongside',()=>{
  for(const side of [false,true]){
    const cfg=solo(42,1,3,6)
    const warp=side?2:0,dash=side?0:2
    cfg.cars[warp].skill='warp'
    cfg.cars[dash].skill='dash'
    const r=staged(cfg),a=r.cars[warp],ram=r.cars[dash]
    const log=listen(r,'OnSkillEnd')
    r.tick=1
    Object.assign(a,{d:length+10,v:20,x:0,aim:0})
    r.cars[1].d=a.d+200
    const x=side?(a.box.width+ram.box.width)/2-.1:0
    Object.assign(ram,{d:a.d-(side?0:4.11),v:32,x,aim:x,dashLeft:hz})
    r.step()
    assert.ok(ram.dashLeft>0)
    assert.equal(a.charge,0)
    assert.equal(a.warpUses,1)
    assert.equal(a.nextWarpLap,5)
    assert.equal(a.jumpCount,0)
    assert.equal(log.at(-1).reason,'interrupted')
  }
})
test('a duck MISS does not interrupt a charging portal',()=>{
  const cfg=solo(3,1,2)
  Object.assign(cfg.cars[0],{model:'duck',skill:'warp'})
  const r=staged(cfg),[a,b]=r.cars
  r.tick=1
  Object.assign(a,{charge:chargeTicks,warpUses:1,nextWarpLap:5,hits:9,size:.4,d:length,v:40,x:1.6,aim:1.6})
  Object.assign(b,{d:length+(a.box.length+b.box.length)/2+.01,v:20,x:1.6,aim:1.6})
  r.step()
  assert.equal(a.misses,1)
  assert.equal(a.warpHits,0)
  assert.ok(a.charge)
})

test('drift choice respects actual corner speed, tire reserve, traffic and replay version',()=>{
  function enter({model='standard',part=0,tuning={},tire=100,blocked=false,legacy=false,v=35,d=straight}={}){
    const config=solo(42,part)
    if(legacy)config.version=13
    Object.assign(config.cars[0],{model,tuning})
    const race=fromConfig(config)
    const [car,other]=race.cars
    Object.assign(car,{d,x:-4.8,aim:-4.8,tire,v,temperature:80})
    if(blocked)Object.assign(other,{startTick:0,d:d+1,x:-1.6,aim:-1.6,v})
    race.step()
    return {race,car}
  }
  for(const options of [{model:'agile'},{part:1},{tire:9},{blocked:true},{legacy:true},{v:20}]){
    assert.equal(enter(options).car.drifting,false,JSON.stringify(options))
  }
  const last={d:length*laps-half+straight+.1,tire:8,v:19}
  assert.equal(enter({...last,d:last.d-half}).car.drifting,false)
  assert.equal(enter(last).car.drifting,true)
  for(const option of [{blocked:true},{part:1},{v:14}]){
    assert.equal(enter({...last,...option}).car.drifting,false)
  }
  const {race,car}=enter()
  const old=enter({legacy:true})
  assert.equal(car.drifting,true)
  assert.ok(car.target>old.car.target)
  for(let i=0;i<hz;i++){race.step();old.race.step()}
  assert.ok(car.x>-4.8 && car.x<-1.6)
  assert.ok(car.tire<old.car.tire)
  while(car.curve && race.tick<10*hz)race.step()
  assert.equal(car.drifting,false)
  assert.equal(car.drifts,1)
})

test('final bend excludes earlier bends, the last straight and finished cars',()=>{
  for(const count of [1,3,10,30]){
    const finish=length*count
    assert.equal(isFinalBend(finish-half-1,count),false)
    assert.equal(isFinalBend(finish-half+1,count),false)
    assert.equal(isFinalBend(finish-1,count),true)
    assert.equal(isFinalBend(finish,count),false)
  }
})

test('worn tires can hold a slow bend, lose grip at speed and recover from a spin',()=>{
  function corner(v,version=15){
    const race=fromConfig({...solo(42,0,1,1),version})
    const c=race.cars[0]
    Object.assign(c,{d:straight+.1,x:0,aim:0,v,tire:0})
    for(let i=0;i<hz/3;i++)race.step()
    return {race,c}
  }
  assert.equal(corner(9).c.slips,0)
  assert.equal(corner(45,14).c.slips,0)
  const {race,c}=corner(45)
  assert.ok(c.skidding && c.spin && c.sideSpeed>0 && !c.drifting)
  assert.equal(c.slips,1)
  assert.equal(c.emptyLap,1)
  for(let i=0;i<60*hz && !race.done;i++){
    race.step()
    assert.ok(Math.abs(c.x)<=5.65 && c.v>=0)
  }
  assert.ok(race.done && !c.skidding && !c.spin)
  assert.ok(c.slipTicks>=hz && c.spins>=1)
})

test('wall impact reverses slide, wears tires and counts once',()=>{
  const r=new Race(solo(42,0,1)), c=r.cars[0]
  r.tick=1
  Object.assign(c,{x:5.64,aim:5.64,sideSpeed:5,v:20,tire:25})
  r.step()
  assert.ok(c.v<20 && c.sideSpeed<0 && c.tire<24)
  r.step()
  assert.equal(c.walls,1)
  assert.ok(c.x<5.65)
})

test('worn cars brake earlier when defending a clear lead than when chasing',()=>{
  function approach(gap){
    const race=new Race(solo(42,0,2,1))
    const [c,other]=race.cars
    Object.assign(c,{d:half+straight-10,v:27,tire:0})
    Object.assign(other,{d:c.d+gap,startTick:0,v:27})
    race.step()
    return c
  }
  assert.ok(approach(-20).earlyBrake)
  assert.ok(approach(-20).target<approach(8).target)
})

test('the first starter does not steer into a car still waiting on the staggered grid',()=>{
  for(let seed=0;seed<20;seed++){
    const race=new Race(solo(seed,0))
    while(race.tick<2*hz)race.step()
    assert.deepEqual(race.cars.map(c=>c.hits),[0,0,0,0],`seed ${seed}`)
    const legacy=solo(seed,0)
    legacy.version=15
    const old=fromConfig(legacy)
    while(old.tick<2*hz)old.step()
    assert.ok(old.cars[0].hits>0,`ruleset 15 replay changed at seed ${seed}`)
  }
})

function weighed(models,version){
  const config=solo(1,0)
  if(version)config.version=version
  models.forEach((model,i)=>{config.cars[i].model=model})
  const r=staged(config)
  r.cars.length=models.length
  return r
}
// Overlap the cars without lateral motion, past the tick-0 steering decision.
function sideHit(models,version,setup=()=>{}){
  const r=weighed(models,version),[a,b]=r.cars
  r.tick=1
  Object.assign(a,{x:2,aim:2,v:25})
  Object.assign(b,{x:0,aim:0,v:25})
  setup(r.cars)
  r.step()
  return r.cars
}
test('equal masses keep ruleset 16 races identical',()=>{
  for(let seed=0;seed<10;seed++){
    const now=fromConfig({...solo(seed,seed%parts.length),version:17}), old=solo(seed,seed%parts.length)
    old.version=16
    const before=fromConfig(old)
    while(!now.done)now.step()
    while(!before.done)before.step()
    assert.deepEqual(now.cars.map(c=>[c.time,c.hits,c.x]),before.cars.map(c=>[c.time,c.hits,c.x]),`seed ${seed}`)
  }
})
test('older rulesets ignore mass and power, and reject the jeep',()=>{
  const r=weighed(['agile','standard'],16),[agile,standard]=r.cars
  r.step()
  assert.equal(agile.v,standard.v)
  const config=solo(1,0)
  config.version=16
  config.cars[0].model='jeep'
  assert.throws(()=>fromConfig(config),RangeError)
})
test('a heavier car gives up less of a side overlap and bleeds less speed',()=>{
  const [jeep,light]=sideHit(['jeep','standard'])
  assert.ok(jeep.x-light.x>=2.549)
  assert.ok(Math.abs(jeep.x-2)<Math.abs(light.x))
  assert.ok(jeep.v>light.v && light.v<25)
  const [a,b]=sideHit(['standard','standard'])
  assert.ok(Math.abs(Math.abs(a.x-2)-Math.abs(b.x))<1e-9)
  assert.ok(light.v<b.v)
})
test('a heavier car keeps more speed in a rear impact and shoves the car ahead',()=>{
  function rearHit(model){
    const r=weighed([model,'standard']),[rear,front]=r.cars
    Object.assign(rear,{x:1.6,aim:1.6,v:40,d:10})
    Object.assign(front,{x:1.6,aim:1.6,d:14.2,v:22})
    r.step()
    return r.cars
  }
  const [jeep,pushed]=rearHit('jeep'), [standard,front]=rearHit('standard')
  assert.equal(jeep.hits,1)
  assert.ok(jeep.v>standard.v)
  assert.ok(pushed.v>front.v)
})
test('v25 all-wheel drive never drifts, skids or spins',()=>{
  for(let seed=0;seed<10;seed++){
    const config=solo(seed,seed%parts.length)
    config.cars[0].model='jeep'
    const r=fromConfig({...config,version:25})
    while(!r.done)r.step()
    const [jeep]=r.cars
    assert.deepEqual([jeep.drifts,jeep.slips,jeep.spins],[0,0,0],`seed ${seed}`)
  }
})
test('a deflated duck is lighter and is flung further by a heavy car',()=>{
  const [,full]=sideHit(['jeep','duck'])
  const [,duck]=sideHit(['jeep','duck'],undefined,([,d])=>{d.hits=99})
  assert.ok(duck.size<1)
  assert.ok(Math.abs(duck.kick)>Math.abs(full.kick) && Math.abs(full.kick)>1)
})
test('unsteady airflow on a deflated duck averages out its lighter body',()=>{
  assert.equal(gust(42,0,0,1),0)
  for(const size of [.85,.7,.55,.4]){
    const mass=.5+.5*size
    let sum=0,low=Infinity,high=0
    for(let w=0;w<4000;w++){
      const g=gust(42,2,w*gustTicks,size)
      assert.equal(g,gust(42,2,w*gustTicks+gustTicks-1,size))
      sum+=(1-g)/mass; low=Math.min(low,g); high=Math.max(high,g)
    }
    assert.ok(Math.abs(sum/4000-1)<.02,`size ${size}`)
    assert.ok(low<.05*(1-mass) && high>1.9*(1-mass) && high<2*(1-mass))
  }
  assert.notEqual(gust(42,2,0,.4),gust(43,2,0,.4))
  assert.notEqual(gust(42,2,0,.4),gust(42,3,0,.4))
})
test('AI steers into a rival charging a portal from ruleset 17',()=>{
  function chase(version){
    const r=weighed(['standard','standard'],version),[hunter,target]=r.cars
    Object.assign(hunter,{d:100,x:-4.8,aim:-4.8,v:38})
    Object.assign(target,{d:112,x:-1.6,aim:-1.6,v:30,charge:chargeTicks})
    r.tick=30
    r.step()
    return hunter.aim
  }
  assert.equal(chase(),-1.6)
  assert.equal(chase(16),-4.8)
})
test('charging a portal drains speed from ruleset 17',()=>{
  function charge(version){
    const r=weighed(['standard'],version),[car]=r.cars
    Object.assign(car,{d:100,v:39,charge:chargeTicks})
    r.tick=1
    r.step()
    return car.target/car.spec.top
  }
  assert.ok(Math.abs(charge()/charge(16)-(1-warpRules.slow))<1e-9)
  assert.equal(warpRules.slow,.15)
})

function duckRace(size,skill,version=19){
  const cfg=solo(42,0,2)
  cfg.version=version
  Object.assign(cfg.cars[0],{model:'duck',skill})
  const r=fromConfig(cfg)
  Object.assign(r.cars[0],{size,energy:100,d:length+2})
  r.cars[1].d=length+100
  r.tick=1
  return r
}
test('duck power follows inflation without changing ruleset 18',()=>{
  for(const [size,pct,version] of [[1,3,19],[.85,2,19],[.7,1,19],[.55,0,19],[.4,0,19],[1,0,18]]){
    const r=duckRace(size,undefined,version),c=r.cars[0]
    r.step()
    const expected=c.spec.power*(1+pct/100)/(.5+.5*size)*(1-c.gust)
    assert.ok(Math.abs(c.acceleration-expected)<1e-8)
  }
})
test('severe leaks block new skills but preserve active dash and portal windup',()=>{
  for(const skill of ['dash','warp']){
    for(const [size,version,allowed] of [[.7,19,true],[.55,19,false],[.4,19,false],[.4,18,true]]){
      const r=duckRace(size,skill,version),c=r.cars[0]
      r.step()
      assert.equal(c.dashCount+c.warpUses,Number(allowed))
      if(!allowed)continue
      const left=c.dashLeft+c.charge
      assert.ok(left>1)
      c.size=.55
      r.step()
      assert.equal(c.dashLeft+c.charge,left-1)
    }
  }
})

test('only ruleset 20 dash ducks recharge faster and skip the dash tire surcharge',()=>{
  for(const [model,version,regen,wear] of [['duck',20,9,.1],['duck',19,6,3.1],['standard',20,6,3.1]]){
    const cfg=solo(2,0,1)
    cfg.version=version
    Object.assign(cfg.cars[0],{model,skill:'dash'})
    const r=fromConfig(cfg),c=r.cars[0]
    r.tick=1
    c.x=c.aim=1.6
    r.step()
    assert.equal(c.energy,regen/hz)
    const tire=c.tire
    c.energy=100
    r.step()
    assert.ok(c.dashLeft)
    assert.ok(Math.abs(tire-c.tire-wear/hz)<1e-9)
  }
})

import {liveStatus} from '../src/game/telemetry.ts'
test('debug tags combine active effects and clear at the finish',()=>{
  const cfg=solo(1,0)
  cfg.cars[0].model='jeep'
  const race=new Race(cfg),car=race.cars[0]
  const labels=()=>liveStatus(car,race).map(tag=>tag.text)
  assert.deepEqual(labels(),['等待起跑'])
  Object.assign(car,{startTick:-1,curve:true,capacity:20,demand:24,boost:true,boostLeft:hz-1,impact:12,acceleration:-5})
  assert.deepEqual(labels(),['過彎','四輪驅動','渦輪增壓 1.0s','抓地力超載','側撞 0.1s'])
  car.time=20
  assert.deepEqual(labels(),['完賽'])
})
test('debug tags distinguish braking, duck leakage and a recent dodge',()=>{
  const cfg=solo(1,0)
  cfg.cars[0].model='duck'
  const race=new Race(cfg),car=race.cars[0]
  Object.assign(car,{startTick:-1,braking:true,size:.7,hits:8,missTick:0})
  const labels=liveStatus(car,race).map(tag=>tag.text)
  for(const label of ['煞車','尺寸 70%','閃避','再撞 3 次漏氣'])assert.ok(labels.includes(label))
})

test('wide jeep contact uses both widths and keeps adjacent lanes clear',()=>{
  for(const [other,version,limit] of [['jeep',21,3.1],['standard',21,2.825],['jeep',20,2.55]]){
    for(const distance of [limit-.01,limit+.01,3.2]){
      const [a,b]=sideHit(['jeep',other],version,([a])=>{a.x=a.aim=distance})
      assert.equal(a.hits,distance<limit?1:0)
      assert.ok(Math.abs(a.x-b.x-Math.max(distance,limit))<1e-6)
      assert.ok(a.box.width<3.2)
      assert.ok(Math.abs(a.edge+a.box.width/2-6.925)<1e-6)
    }
  }
})

test('agile side clearance changes only from ruleset 22',()=>{
  for(const version of [21,22]){
    const [a,b]=sideHit(['standard','agile'],version,([a,b])=>{
      Object.assign(a,{x:2.56,aim:-1.6})
      b.aim=1.6
    })
    assert.equal(a.hits,version===21?1:0)
    assert.equal(b.box.width,version===21?2.55:2.30)
  }
})
test('duck contact dimensions and wall clearance follow each leak stage',()=>{
  for(const version of [21,22]){
    const [duck]=weighed(['duck','standard'],version).cars
    for(const [size,scale] of [[1,1],[.85,.925],[.70,.85],[.55,.775],[.40,.7]]){
      duck.size=size
      assert.ok(Math.abs(duck.box.width-(version===21?2.55:2.55*scale))<1e-9)
      assert.ok(Math.abs(duck.box.length-(version===21?4.1:3.8*scale))<1e-9)
      assert.ok(Math.abs(duck.edge+duck.box.width/2-6.925)<1e-9)
    }
  }
})
test('rear contact uses both vehicle lengths for detection and separation',()=>{
  for(const [models,limit] of [[['agile','duck'],3.9],[['jeep','agile'],4.05],[['duck','duck'],3.8]]){
    for(const distance of [limit+.01,limit+.3]){
      const r=weighed(models),[a,b]=r.cars
      r.tick=1
      Object.assign(a,{v:40,x:0,aim:0})
      Object.assign(b,{v:20,x:0,aim:0,d:distance})
      r.step()
      assert.equal(a.hits,distance<limit+.1?1:0)
      if(a.hits){
        assert.ok(a.rearImpact)
        assert.ok(Math.abs(b.d-a.d-limit)<1e-9)
      }
    }
  }
})

test('v26 duck coasts through a spin without steering, engine torque or a speed floor',()=>{
  const config=solo(42,2,1,3)
  config.cars[0].model='duck'
  const race=new Race(config),c=race.cars[0]
  Object.assign(c,{d:20,v:3,x:0,aim:4,spin:hz,slip:1,skidding:true})
  for(let i=1;i<hz;i++){
    const before=c.v
    race.step()
    assert.ok(c.v<=before && c.v>=0)
    assert.equal(c.vx,0)
    assert.equal(c.target,0)
  }
  assert.equal(c.v,0)
  race.step()
  assert.equal(c.recovery,hz/2)
  assert.ok(c.v>0)
  const initial=c.v
  for(let i=0;i<hz/2;i++)race.step()
  assert.equal(c.recovery,0)
  assert.ok(c.acceleration>initial*hz*1.8)
})

test('v26 duck and AWD can both spin on worn tires, AWD resists longer',()=>{
  function trigger(model){
    const config=solo(42,0,1,2)
    config.cars[0].model=model
    const race=new Race(config),c=race.cars[0]
    Object.assign(c,{v:50,d:straight+.2,x:0,aim:0,tire:0})
    race.tick=1
    while(!c.spin && race.tick<hz)race.step()
    assert.equal(c.spin,hz)
    assert.ok(c.v<=c.oldV*.3)
    const start=c.d,tick=race.tick
    for(let i=1;i<hz;i++)race.step()
    assert.ok(c.x>1 && c.d-start<13)
    assert.equal(c.drifts,0)
    return tick
  }
  assert.ok(trigger('jeep')>trigger('duck'))
})

test('v26 hard side contact transfers lateral momentum, gentle rubbing does not',()=>{
  const [a,b]=sideHit(['standard','standard'],undefined,([a,b])=>{
    a.aim=-3
    b.aim=3
  })
  assert.ok(a.sideSpeed>0 && b.sideSpeed<0 && a.slip>.15 && b.slip>.15)
  assert.equal(a.sideSpeed,-b.sideSpeed)
  for(const car of sideHit(['standard','standard']))assert.equal(car.sideSpeed,0)
})

test('v26 rear collision penalty scales with closing speed and is capped',()=>{
  function impact(v){
    const race=pair(),[a,b]=race.cars
    race.tick=1
    Object.assign(a,{v,d:0,x:b.x,aim:b.x})
    Object.assign(b,{v:20,d:4.11})
    race.step()
    assert.equal(a.hits,1)
    return a
  }
  const soft=impact(23),hard=impact(40),max=impact(60)
  assert.ok(soft.v>hard.v && hard.v>max.v)
  assert.ok(soft.tire>hard.tire && hard.tire>max.tire && max.tire>97.98)
})

test('fresh rubber warms independently of wear and replacing hot tires resets both',()=>{
  const race=new Race(solo(42,1,1)),c=race.cars[0]
  assert.equal(temperatureState(c.temperature),'冷胎')
  for(let i=0;i<12*hz;i++)race.step()
  assert.equal(temperatureState(c.temperature),'適溫')
  assert.ok(c.tire<100)
  c.temperature=120
  for(const factor of ['grip','brake','turn']){
    assert.ok(tireFactors(60,25)[factor]<tireFactors(60,80)[factor])
    assert.ok(tireFactors(60,120)[factor]<tireFactors(60,80)[factor])
  }
  Object.assign(c,freshTires())
  assert.equal(c.temperature,25)
  assert.equal(c.tire,100)
  const cruise=heatRate(30,80,false,false,false,false)
  assert.ok(cruise<0)
  for(let i=0;i<4;i++)assert.ok(heatRate(30,80,...[0,1,2,3].map(j=>j===i))>0)
})

test('healthy tires brake before the bend and a hot car waits for a safer dash',()=>{
  function approach(v,d,temperature){
    const cfg=solo(42,1,1)
    cfg.cars[0].skill='dash'
    const r=new Race(cfg),c=r.cars[0]
    Object.assign(c,{v,d,temperature,energy:100,x:0,aim:0})
    r.step()
    return c
  }
  assert.ok(approach(65,straight-10,80).earlyBrake)
  assert.equal(approach(55,straight-81,80).dashCount,1)
  assert.equal(approach(55,straight-81,135).dashCount,0)
})
