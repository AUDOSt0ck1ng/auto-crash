import test from 'node:test'
import assert from 'node:assert/strict'
import {Group} from 'three'
import {buildRoad} from '../src/rendering/maps/road.ts'

test('road uses supplied geometry, width and lane centres without a pit',()=>{
  const world=new Group()
  const road={length:8,width:10,lanes:[-3,1],sample:(d,x)=>({x:100+x,z:d,yaw:0})}
  buildRoad(world,road)
  const parts=(w,h)=>world.children.filter(({geometry:{parameters:p}})=>p.width===w && p.height===h)
  assert.deepEqual(parts(.12,.02).map(m=>m.position.x),[99])
  assert.deepEqual(parts(.55,1.4).map(m=>m.position.x),[93,107])
  assert.equal(parts(.5,.02).length,36)
  const surface=parts(10,.1)
  assert.equal(surface.length,4)
  surface[0].geometry.computeBoundingBox()
  const {min,max}=surface[0].geometry.boundingBox
  assert.deepEqual([min.x,max.x,min.z,max.z],[95,105,0,2])
})

test('pit openings only interrupt the outside barrier at entrance and exit',()=>{
  const world=new Group()
  buildRoad(world,{length:12,width:15,lanes:[0],sample:(d,x)=>({x,z:d,yaw:0})},
    {start:2,inlet:4,outlet:8,end:10})
  const walls=world.children.filter(m=>m.geometry.parameters.height===1)
  assert.equal(walls.length,10)
  assert.equal(walls.filter(m=>m.geometry.attributes.position.getX(0)<0).length,6)
})
