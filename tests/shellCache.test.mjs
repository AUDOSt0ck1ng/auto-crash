import {test} from 'node:test'
import assert from 'node:assert/strict'
import {buildShell} from '../src/rendering/vehicles/inflatableShell.ts'

const part={at:[1,.7,0],rotate:[0,0,0],rings:[[0,0,.2,.2,'body'],[.1,0,.2,.2,'rim']]}
const parts=[part,{...part,motion:{kind:'wheel',radius:.5}},
  {...part,motion:{kind:'track',radius:.5,halfLength:1,count:10}}]
const paint={body:'#ff0000',rim:'#ffffff'}
const nodes=shell=>[shell.mesh,...shell.mesh.children]

test('matching shells share painted geometry while motion and deformation stay local',()=>{
  const a=buildShell(parts),b=buildShell(structuredClone(parts))
  try{
    a.repaint(paint)
    b.repaint({...paint})
    const [body,wheel,belt]=nodes(b)
    const matrices=belt.instanceMatrix.array.slice()
    a.deform(.5,.3)
    a.roll(1)
    assert.deepEqual(body.morphTargetInfluences,[0,0])
    assert.equal(wheel.rotation.x,0)
    assert.deepEqual(belt.instanceMatrix.array,matrices)
    const original=nodes(b).map(node=>node.geometry)
    nodes(a).forEach((node,i)=>assert.equal(node.geometry,original[i]))
    a.repaint({...paint,body:'#0000ff'})
    nodes(a).forEach(({geometry},i)=>{
      assert.equal(geometry.attributes.position.array,original[i].attributes.position.array)
      assert.notEqual(geometry.attributes.position,original[i].attributes.position)
      assert.equal(geometry.attributes.color.getZ(0),1)
      assert.equal(original[i].attributes.color.getZ(0),0)
    })
    assert.deepEqual(a.mesh.morphTargetInfluences,[.5,.3])
    a.repaint(paint)
    nodes(a).forEach((node,i)=>assert.equal(node.geometry,original[i]))
  }finally{a.dispose();b.dispose()}
})

test('last owner releases geometry once and evicts loft data',()=>{
  const a=buildShell(parts),b=buildShell(structuredClone(parts))
  a.repaint(paint)
  b.repaint(paint)
  let instances=0,materials=0
  const released=[]
  const originals=nodes(a).map(node=>node.geometry)
  for(const geometry of originals)geometry.addEventListener('dispose',()=>released.push(geometry))
  for(const node of nodes(a))node.material.addEventListener('dispose',()=>materials++)
  a.mesh.children[1].addEventListener('dispose',()=>instances++)
  a.dispose()
  a.dispose()
  assert.equal(instances,1)
  assert.equal(materials,3)
  assert.equal(released.length,0)
  b.roll(.2)
  b.repaint(paint)
  assert.equal(released.length,0)
  b.dispose()
  b.dispose()
  assert.equal(released.length,3)
  originals.forEach((geometry,i)=>assert.equal(released[i],geometry))
  const c=buildShell(parts)
  try{
    nodes(c).forEach(({geometry},i)=>assert.notEqual(geometry.attributes.position.array,originals[i].attributes.position.array))
  }finally{c.dispose()}
})

test('geometry keys distinguish shape changes but ignore independent axle placement',()=>{
  const changed=structuredClone(parts)
  changed[0].sides=8
  changed[1].at[1]=2
  const a=buildShell(parts),b=buildShell(changed)
  try{
    assert.notEqual(a.mesh.geometry,b.mesh.geometry)
    assert.equal(a.mesh.children[0].geometry,b.mesh.children[0].geometry)
    assert.notEqual(a.mesh.children[0].position.y,b.mesh.children[0].position.y)
  }finally{a.dispose();b.dispose()}
})
