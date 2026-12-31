import test from 'node:test'
import assert from 'node:assert/strict'
import {Race,solo,hz} from '../src/game/race.ts'
import {bumperRules,bumpSpeeds,knock} from '../rulesets/v26/bumper.ts'
import {launch} from '../rulesets/v26/flight.ts'
import {airHeight,tumble} from '../src/rendering/vehicles/hitPose.ts'
import {lanes} from '../rulesets/v26/track.ts'
import {drawGrid} from '../src/garage/gridDraw.ts'
import {modelIds} from '../src/game/modelIds.ts'
import {createRecord,parseRecord,checkRecord} from '../src/history/history.ts'
import {chaosConfig,teamOf,teamScore,finishers,winningTeam,chaosDefaults} from '../src/game/chaos.ts'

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
  const times=[100,100+chaosDefaults.window,100.01+chaosDefaults.window,Infinity,105]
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
  assert.throws(bad(c=>{c.track='moon'}),RangeError)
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
  // Bumps only: past the calm start, and no pad may send a car off mid-test.
  race.tick=3*hz
  race.pads=[]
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
  const {race,b}=pair(),third=race.cars[1]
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

// Car 0 just blasted by car 4 unless hit is false. Everyone else is parked far ahead.
function jumper(seed=1,hit=true,model='duck'){
  const race=new Race(chaosConfig(seed,6,{model,part:2})),[a,...rest]=race.cars
  race.tick=3*hz
  race.pads=[]
  for(const c of race.cars)Object.assign(c,{startTick:0,temperature:80})
  rest.forEach((c,i)=>Object.assign(c,{d:260+12*i,v:0}))
  Object.assign(a,{d:200,v:30,x:-1.6,aim:-1.6})
  if(hit){a.hitBy=4;launch(a,race)}
  return {race,a,rest}
}
// Car 0 about to cross a pad at 40 m. Everyone else is parked far ahead.
function rusher(state={}){
  const {race,a,rest}=jumper(1,false)
  race.pads=[{d:40,x:-1.6}]
  Object.assign(a,{d:39.9,...state})
  return {race,a,rest}
}
test('a pad makes a car rush straight on, much faster than it can drive',()=>{
  const {race,a}=rusher()
  let top=0
  race.step()
  assert.ok(a.rocket>0)
  const {x}=a
  while(a.rocket){
    race.step()
    top=Math.max(top,a.v)
    assert.equal(a.x,x)
  }
  assert.ok(top>50 && top<=chaosDefaults.speed/3.6)
  const lane=rusher({x:1.6,aim:1.6})
  lane.race.step()
  assert.equal(lane.a.rocket,0)
})
test('a car knocked or shoved onto a pad rushes too, once per pass',()=>{
  // Thrown over it from behind.
  const thrown=rusher()
  knock(thrown.a,true,20)
  thrown.race.step()
  assert.ok(thrown.a.rocket>0)
  assert.deepEqual([thrown.a.knock,thrown.a.spinNext],[0,false])
  // Shoved in from the side, already past the middle of the pad.
  const shoved=rusher({d:41,x:1.6,aim:1.6,v:10,sideSpeed:-14})
  knock(shoved.a,false,14)
  for(let i=0;i<20 && !shoved.a.rocket;i++)shoved.race.step()
  assert.ok(shoved.a.rocket>0)
  // Stopped on the pad: the same pass does not set it off again.
  Object.assign(shoved.a,{rocket:0,d:41,v:5})
  shoved.race.step()
  assert.equal(shoved.a.rocket,0)
  // Blasted back behind it, it can.
  launch(shoved.a,shoved.race)
  Object.assign(shoved.a,{air:0,d:39.9,x:-1.6,aim:-1.6,v:30})
  shoved.race.step()
  assert.ok(shoved.a.rocket>0)
})
// Car 0 rushing towards the bend from the pad 32 m before it, thrown onto it or by choice. Tells whether it got through.
function slider(seed,model='standard',tire=100,thrown=true){
  const {race,a}=jumper(seed,false,model)
  race.pads=[{d:100,x:1.6}]
  Object.assign(a,{d:97.1,x:1.6,aim:1.6,v:33,tire,knock:thrown?9:0})
  let drifted=false
  race.step()
  assert.ok(a.rocket>0)
  while(a.rocket){
    race.step()
    drifted||=a.drifting
  }
  return {race,a,drifted,made:!a.walls}
}
const through=(model,tire)=>Array.from({length:120},(_,seed)=>slider(seed+1,model,tire)).filter(run=>run.made).length/120
test('a car thrown onto a pad drifts through the bend, and only sometimes makes it',()=>{
  const {a,drifted}=slider(1)
  assert.ok(drifted)
  assert.deepEqual([slider(1).a.x,slider(1).a.v],[a.x,a.v])
  const share=through('standard')
  assert.ok(share>.3 && share<.7,`${share}`)
})
test('a driver who takes a pad by choice always holds the drift, in any car and on worn tires',()=>{
  for(const model of ['standard','agile','growth','duck'])for(const tire of [100,20])for(let seed=1;seed<=20;seed++){
    const {a,drifted,made}=slider(seed,model,tire,false)
    assert.ok(drifted&&made,`${model} ${tire} ${seed}`)
    assert.ok(Math.abs(a.x)<a.edge)
  }
})
test('nimble cars and fresh tires make the drift more often',()=>{
  assert.ok(through('agile')>through('growth'))
  assert.ok(through('standard',100)>through('standard',20))
})
test('a car that rushes into the wall bounces between both walls without rolling or spinning',()=>{
  let seed=1
  while(slider(seed).made)seed++
  const {race,a}=slider(seed)
  assert.equal(a.walls,1)
  assert.equal(a.rocket,0)
  assert.equal(a.drifting,false)
  assert.ok(a.knock>0 && a.v<35)
  const sides=new Set([Math.sign(a.x)])
  while(a.knock){
    assert.deepEqual([airHeight(a),tumble(a)],[0,0])
    const {walls}=a
    race.step()
    if(a.walls>walls)sides.add(Math.sign(a.x))
  }
  assert.equal(sides.size,2)
  assert.ok(a.walls>=3)
  assert.equal(a.spin,0)
  // The next hit by a rival rolls it as usual.
  Object.assign(a,{steady:0,grace:0})
  knock(a,false,20)
  while(a.knock>a.knockTicks/2)race.step()
  assert.ok(airHeight(a)>1 && tumble(a)!==0)
})
test('a rushing car blasts a rival it hits far back',()=>{
  for(const id of [4,7]){
    const {race,a}=rusher(),other=race.cars[id],launched=[]
    race.events.on('OnLaunch',e=>launched.push([e.carId,e.byId]))
    Object.assign(other,{d:62,x:-1.6,aim:-1.6,v:20})
    for(let i=0;i<hz && !launched.length;i++)race.step()
    assert.deepEqual(launched,[[id,0]])
    const back=other.airFromD-other.airToD
    assert.ok(other.air>0 && back>=40 && back<=60 && lanes.includes(other.airToX))
    assert.equal(a.rocket,0)
    const to=[other.airToD,other.airToX]
    while(other.air)race.step()
    assert.ok(Math.abs(other.d-to[0])<1 && Math.abs(other.x-to[1])<.1)
  }
})
test('a rushing car shoves a teammate aside and rushes on',()=>{
  const {race,a}=rusher(),mate=race.cars[1],launched=[]
  race.events.on('OnLaunch',e=>launched.push(e))
  Object.assign(mate,{d:62,x:-1.6,aim:-1.6,v:20})
  let shoved=false
  for(let i=0;i<hz;i++){
    race.step()
    shoved||=mate.flat==='mate'
    assert.deepEqual([mate.air,mate.spin,airHeight(mate),tumble(mate)],[0,0,0,0])
  }
  assert.ok(shoved && Math.abs(mate.x+1.6)>1.5,`${mate.x}`)
  assert.ok(a.rocket>0 && a.v>50 && a.d>mate.d)
  assert.deepEqual([launched.length,a.hits,mate.hits],[0,0,0])
})
test('teammates only block each other',()=>{
  const {race,a}=pair(),mate=race.cars[1],foe=race.cars[4]
  Object.assign(mate,{d:foe.d,v:25,x:-1.6,aim:-1.6})
  Object.assign(foe,{d:300})
  for(let i=0;i<30;i++)race.step()
  assert.deepEqual([a.hits,mate.hits,a.knock,mate.knock],[0,0,0,0])
  assert.ok(a.d<mate.d)
})
test('bumps remember who hit whom',()=>{
  const {race,a,b}=pair()
  race.step()
  assert.deepEqual([a.hitBy,b.hitBy],[4,0])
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
test('pads leave room for a full chain of landings before the line',()=>{
  const {pads}=new Race(setup())
  assert.equal(pads.length,3)
  for(const {d,x} of pads)assert.ok(d>=100 && lanes.includes(x))
})
test('racing has no pads',()=>{assert.deepEqual(new Race(solo(1,0)).pads,[])})
test('drivers want a pad that is faster or aims at a rival, and avoid ramming a teammate',()=>{
  // The pad is one lane to the right of where the driver would stay, d metres into the lap.
  const takes=(d,{foe,mate,lead,model}={})=>{
    const {race,a,rest}=jumper(1,false,model)
    Object.assign(a,{d:d-15})
    if(lead)rest.forEach((c,i)=>{c.d=2+4*i})
    race.pads=[{d,x:1.6}]
    if(foe)Object.assign(race.cars[4],{d:d+20,x:1.6,aim:1.6,v:28})
    if(mate)Object.assign(race.cars[1],{d:d+10,x:1.6,aim:1.6,v:28})
    race.step()
    return a.aim===1.6
  }
  // The rush ends well before the bend at 132 m.
  assert.ok(takes(40))
  assert.ok(!takes(40,{mate:true}))
  assert.ok(!takes(40,{foe:true,mate:true}))
  // This one leads into a drift: only a nimble enough car that is behind goes for it.
  assert.ok(takes(100))
  assert.ok(!takes(100,{lead:true}))
  assert.ok(!takes(100,{model:'growth'}))
  assert.ok(takes(100,{model:'growth',foe:true}))
})
test('another pad during a rush starts its time over',()=>{
  const {race,a}=rusher()
  race.pads=[{d:40,x:-1.6},{d:80,x:-1.6}]
  const full=chaosDefaults.rush*hz
  let ticks=0,again=0
  race.events.on('OnRush',()=>{again++})
  race.step()
  while(a.rocket){
    const {rocket}=a
    race.step()
    ticks++
    if(a.rocket>rocket)assert.ok(a.rocket===full && a.d>76 && a.d<84)
  }
  assert.equal(again,2)
  assert.ok(ticks>full+.5*hz && ticks<2*full,`${ticks}`)
  // A hunt has longer left than a pad gives, and keeps its prey.
  const hunt=rusher()
  Object.assign(hunt.a,{rocket:2.4*hz,lunge:true,prey:4})
  hunt.race.step()
  assert.ok(hunt.a.rocket>2.3*hz && hunt.a.lunge && hunt.a.prey===4)
})
test('a pad hit in the middle of a drift still shoots the car forward at once',()=>{
  for(const thrown of [false,true]){
    const {race,a}=jumper(1,false,'standard')
    race.pads=[{d:170,x:-1.6}]
    Object.assign(a,{d:167.1,v:22,curve:true,drifting:true,slideStart:-1.6,slideFrom:150,knock:thrown?9:0})
    race.step()
    assert.ok(a.rocket>0)
    for(let i=0;i<.3*hz;i++){const {v}=a;race.step();assert.ok(a.v>v,`${a.v}`)}
    assert.ok(a.v>45 && a.drifting)
    // Then the drift scrubs the speed off again.
    const top=a.v
    while(a.rocket)race.step()
    assert.ok(a.v<top)
  }
})
test('a pad before a bend does not change where the leader goes',()=>{
  const aim=(x,pads)=>{
    const {race,a,rest}=rusher({d:85,x,aim:x})
    rest.forEach((c,i)=>{c.d=2+4*i})
    race.pads=pads
    race.step()
    return a.aim
  }
  for(const x of lanes)for(const pad of lanes)assert.equal(aim(x,[{d:100,x:pad}]),aim(x,[]))
})

test('drivers steer into rivals and around teammates',()=>{
  const aimWith=id=>{
    const {race,a}=jumper(1,false),other=race.cars[id]
    race.pads=[]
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
    // Flights go back, so put the landing spot past the line by hand.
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
    if(isFinite(winner.time) && !race.done)assert.ok(race.finishLeft>0 && race.finishLeft<=chaosDefaults.window)
  }
  assert.ok(race.done)
  assert.equal(race.tick,Math.ceil((winner.time+chaosDefaults.window)*hz))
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
    assert.equal(mine+theirs,chaosDefaults.points.slice(0,ids.length).reduce((a,b)=>a+b))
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
