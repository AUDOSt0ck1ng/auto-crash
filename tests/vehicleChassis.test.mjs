import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Color,Group} from 'three'
import {createVehicleChassis,createComparisonWheels,createJeepSpare,vehicleDynamics,treadStep} from '../src/rendering/vehicles/vehicleChassis.ts'

const near=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-10,`${actual} != ${expected}`)

test('stable ground anchors carry rolling wheels, including inflatable duck',()=>{
  const parent=new Group()
  const {wheels,update,dispose}=createVehicleChassis(parent)
  const [axles]=parent.children
  assert.deepEqual(wheels.map(w=>w.position.toArray()),[
    [-1,.1,-1.03],[-1,.1,1.03],[1,.1,-1.03],[1,.1,1.03]
  ])
  const rotor=wheels[0].children[0]
  const road=rotor.children[1].geometry
  update('jeep',false,0,0,true)
  assert.ok(axles.visible)
  near(axles.children[0].position.y,.1+.5825*1.25)
  near(rotor.position.y,.5825)
  assert.notEqual(rotor.children[1].geometry,road)
  near(rotor.children[2].scale.x,.91)
  for(const w of wheels){
    near(Math.abs(w.position.x),1.14125)
    near(Math.abs(w.position.z),1.17)
    assert.deepEqual(w.scale.toArray(),[1.5,1.25,1.25])
  }
  for(const model of ['jeep','growth','motorcycle']){
    update(model,true,1,.016,false)
    assert.ok(!axles.visible && wheels.every(w=>!w.visible))
    assert.deepEqual(wheels[0].position.toArray(),[-1,.1,-1.03])
  }
  update('duck',false,1,.016,true)
  assert.ok(wheels.every(w=>w.visible && w.scale.y===.76))
  assert.equal(rotor.children[1].geometry,road)
  near(rotor.children[2].scale.x,1)
  near(rotor.position.y,.561)
  near(vehicleDynamics.duck.bodyOffset,-.132)
  near(vehicleDynamics.duck.roll,-.11)
  near(vehicleDynamics.duck.impactLift,.72)
  near(vehicleDynamics.agile.roll,-.075)
  dispose()
})

test('rolling follows scaled radius, limits aliasing and resets on seek',()=>{
  const {wheels,update,dispose}=createVehicleChassis(new Group())
  const rotor=wheels[0].children[0]
  update('duck',false,10,0,true)
  update('duck',false,10.01,1/60,false)
  near(rotor.rotation.x,.01/(.561*.76))
  update('duck',false,9,1/60,false)
  near(rotor.rotation.x,.01/(.561*.76))
  update('standard',false,100,0,false)
  near(rotor.rotation.x,0)
  update('jeep',false,200,.2,false)
  assert.ok(rotor.rotation.x>0 && rotor.rotation.x<.44*Math.PI*2/16)
  update('jeep',false,201,.2,true)
  near(rotor.rotation.x,0)
  near(treadStep(1,1,0),0)
  dispose()
})

test('optional wheel mounts release only private resources once',()=>{
  const parent=new Group(),body=new Group()
  parent.add(body)
  const chassis=createVehicleChassis(parent)
  const spare=createJeepSpare(body)
  const comparison=createComparisonWheels(parent)
  near(spare.spare.position.z,-2.19375)
  near(spare.spare.rotation.y,Math.PI/2)
  assert.equal(comparison.wheels.length,4)
  near(comparison.wheels[0].position.y,.661)
  const [tire,tread]=comparison.wheels[0].children
  let shared=0,privateCount=0
  for(const resource of [tire.geometry,tire.material,tread.geometry,tread.material]){
    resource.addEventListener('dispose',()=>shared++)
  }
  for(const mount of [chassis,comparison,spare]){
    const rim=(mount.spare??mount.wheels[0]).getObjectByName('rim')
    for(const resource of [rim.geometry,rim.material]){
      resource.addEventListener('dispose',()=>privateCount++)
    }
    mount.dispose()
    mount.dispose()
  }
  assert.equal(shared,0)
  assert.equal(privateCount,6)
  assert.deepEqual(parent.children,[body])
  assert.equal(body.children.length,0)
})

test('batched wheels preserve triangle budgets, shared details and independent paint',()=>{
  const parent=new Group()
  const chassis=createVehicleChassis(parent)
  function check(calls,triangles){
    let meshes=0,faces=0
    parent.traverseVisible(node=>{
      if(!node.isMesh)return
      assert.ok(!Array.isArray(node.material))
      meshes++
      faces+=node.geometry.index.count/3
    })
    assert.deepEqual([meshes,faces],[calls,triangles])
  }
  const [a,b,c]=chassis.wheels.map(w=>w.children[0])
  const details=rotor=>rotor.children[1]
  assert.equal(details(a).geometry,details(b).geometry)
  assert.notEqual(details(a).geometry,details(c).geometry)
  assert.notEqual(a.getObjectByName('rim').material,b.getObjectByName('rim').material)
  for(const model of ['standard','agile','duck','jeep']){
    chassis.update(model,false,0,0,true)
    if(model==='jeep')check(13,3344)
    else check(12,3632)
    const {geometry,material}=details(a)
    assert.ok(material.vertexColors)
    const {color,position,normal}=geometry.attributes
    assert.equal(color.count,position.count)
    assert.equal(normal.count,position.count)
    const palette=new Set()
    for(let i=0;i<color.count;i++)palette.add(new Color().fromBufferAttribute(color,i).getHex())
    assert.deepEqual(palette,new Set([0x303848,0x182035,0xffb342,0x42495c]))
  }
  chassis.update('jeep',true,0,0,true)
  check(0,0)
  const spare=createJeepSpare(parent)
  check(3,812)
  assert.notEqual(details(spare.spare).geometry,details(c).geometry)
  spare.dispose()
  const comparison=createComparisonWheels(parent)
  check(12,3632)
  comparison.dispose()
  chassis.dispose()
})
