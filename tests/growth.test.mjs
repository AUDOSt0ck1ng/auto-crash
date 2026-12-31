import test from 'node:test'
import assert from 'node:assert/strict'
import {Race,solo,length} from '../src/game/race.ts'
import {growthRules,models} from '../src/game/vehicles.ts'
import {liveStatus} from '../src/game/telemetry.ts'
import {growthShell,modelCatalog} from '../src/garage/looks.ts'
import {buildShell} from '../src/rendering/vehicles/inflatableShell.ts'

function train(laps=3,model='growth'){
  const config=solo(42,4,2,laps)
  config.cars[0].model=model
  // Cars without a skill get a bonus of their own.
  config.cars[0].skill='warp'
  return new Race(config)
}

test('growth keeps a fixed jeep-width body, with clearance on a full grid',()=>{
  const config=solo(42,4,4)
  for(const car of config.cars)car.model='growth'
  const race=new Race(config)
  const width=train(3,'jeep').cars[0].box.width
  for(const [i,c] of race.cars.entries()){
    assert.deepEqual(c.box,{width,length:7.8})
    if(i)assert.ok(Math.abs(c.x-race.cars[i-1].x)>width)
  }
  while(!race.done && race.tick<18000)race.step()
  assert.ok(race.done)
})

test('train reaches a car almost six metres ahead before a standard car does',()=>{
  for(const model of ['standard','growth']){
    const race=train(3,model)
    const [a,b]=race.cars
    race.tick=61
    Object.assign(a,{d:10,v:30,x:0,aim:0})
    Object.assign(b,{d:16,v:10,x:0,aim:0})
    race.step()
    assert.equal(a.hits,Number(model==='growth'))
    if(model==='growth')assert.ok(Math.abs(b.d-a.d-5.95)<1e-6)
  }
})

test('distance growth advances in whole percentages on short and long races',()=>{
  for(const laps of [1,2,3,5,10,30]){
    const race=train(laps),c=race.cars[0],box=c.box
    const base=c.spec
    assert.equal(c.growth,0)
    for(const percent of [0,1,25,50,75,99,100]){
      c.d=length*laps*growthRules.fullAt*percent/100
      c.v=0
      race.step()
      const progress=percent/100
      assert.equal(c.growth,progress)
      assert.ok(Math.abs(c.spec.top-base.top*(1+growthRules.topGain*progress))<1e-8)
      assert.ok(Math.abs(c.spec.power-base.power*(1+growthRules.powerGain*progress))<1e-8)
      assert.equal(c.spec.sideLoss,.04*(1-.4*progress))
      assert.equal(c.spec.rearLoss,.12*(1-.4*progress))
      assert.equal(c.box,box)
    }
    assert.ok(liveStatus(c,race).some(t=>t.text==='成長 100%'))
    assert.ok(Math.abs(c.spec.power-24)<1e-8)
    assert.ok(Math.abs(c.spec.top-40)<1e-8)
    c.d=length*laps
    race.step()
    assert.equal(c.growth,1)
  }
})

test('a successful portal updates train pressure on the same tick',()=>{
  const cfg=solo(42,4,2,3)
  Object.assign(cfg.cars[0],{model:'growth',skill:'warp'})
  const race=new Race(cfg),[c,b]=race.cars
  race.tick=1
  Object.assign(c,{d:length,v:20,charge:1})
  b.d=c.d+30
  race.step()
  assert.equal(c.jumpTick,2)
  assert.equal(c.growth,Math.floor(100*c.d/(length*3*growthRules.fullAt))/100)
  assert.ok(c.growth>Math.floor(100*c.entryD/(length*3*growthRules.fullAt))/100)
})

test('starter train has five rolling axles and fits its collision envelope',()=>{
  assert.equal(modelCatalog.growth.skin.name,'暮嶺號')
  const shell=buildShell(growthShell)
  const {min,max}=shell.bounds.setFromObject(shell.mesh,true)
  assert.ok(max.x-min.x>3.09 && max.x-min.x<=3.10)
  assert.ok(max.z-min.z>7.75 && max.z-min.z<=7.8)
  const moving=growthShell.filter(p=>p.motion)
  const wheels=moving.filter(p=>p.motion.kind==='wheel')
  assert.equal(new Set(wheels.map(p=>p.at[2])).size,5)
  const rod=shell.mesh.children[moving.findIndex(p=>p.motion.kind==='couplingRod')]
  for(const angle of [0,Math.PI/2,Math.PI,3*Math.PI/2,2*Math.PI]){
    shell.roll(.75*angle)
    assert.equal(rod.rotation.x,0)
    assert.ok(Math.abs(rod.position.y-(.75-.428*Math.sin(angle)))<1e-6)
    assert.ok(Math.abs(rod.position.z-(.06+.428*Math.cos(angle)))<1e-6)
    for(const wheel of wheels){
      const mesh=shell.mesh.children[moving.indexOf(wheel)]
      assert.equal(mesh.rotation.x,.75*angle/wheel.motion.radius)
    }
  }
  shell.dispose()
})

test('growth retains tuning, part bonuses and earned stages after a shove',()=>{
  const cfg=solo(42,0,2,3)
  cfg.cars[0].model='growth'
  cfg.cars[0].tuning={engine:2,protection:2}
  cfg.cars[0].skill='warp'
  const race=new Race(cfg),car=race.cars[0]
  const base=car.spec
  car.d=length*race.laps*growthRules.fullAt/2
  race.step()
  assert.equal(car.growth,.5)
  assert.equal(car.spec.equipment,base.equipment)
  assert.ok(Math.abs(car.spec.top-models.growth.top*(1+growthRules.topGain/2)*1.04*base.equipment.top)<1e-8)
  assert.ok(Math.abs(car.spec.rearLoss-.12*.8*.8)<1e-8)
  car.d-=20
  race.step()
  assert.equal(car.growth,.5)
})
