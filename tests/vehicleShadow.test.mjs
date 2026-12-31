import {test} from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {vehicleShadow} from '../src/rendering/vehicles/vehicleShadow.ts'

test('shadow follows chassis yaw while body pitch and bounce leave it on the road',()=>{
  const chassis=new T.Group(),body=new T.Mesh(new T.BoxGeometry(1,1,4))
  body.position.z=1
  chassis.add(body)
  const shadow=vehicleShadow(chassis)
  shadow.fit('long',body,[])
  const plane=chassis.children[1],mat=plane.material,map=mat.map
  assert.ok(map?.isDataTexture)
  assert.equal(map.image.height,256)
  assert.equal(mat.opacity,.42)
  assert.equal(mat.depthWrite,false)
  assert.ok(mat.transparent)
  body.position.y=1
  body.rotation.x=.4
  shadow.lift(1)
  assert.ok(mat.opacity<.42)
  for(const yaw of [-.32,Math.PI/2,Math.PI,2*Math.PI]){
    chassis.rotation.y=yaw
    shadow.fit('long',body,[])
    assert.equal(mat.map,map)
    const pos=plane.getWorldPosition(new T.Vector3())
    assert.ok(pos.distanceTo(new T.Vector3(Math.sin(yaw),.093,Math.cos(yaw)))<1e-6)
    assert.ok(plane.getWorldDirection(new T.Vector3()).y>.999)
  }
  shadow.dispose()
})

test('mask includes wheel and instance footprints with soft edges and empty gaps',()=>{
  const chassis=new T.Group(),shadow=vehicleShadow(chassis)
  const box=new T.BoxGeometry(1,1,1)
  const belt=new T.InstancedMesh(box,new T.MeshBasicMaterial(),2)
  belt.setMatrixAt(0,new T.Matrix4().makeTranslation(-2,0,0))
  belt.setMatrixAt(1,new T.Matrix4().makeTranslation(2,0,0))
  const wheel=new T.Mesh(box)
  shadow.fit('belt',belt,[wheel])
  const {data,width}=chassis.children[0].material.map.image
  const alpha=x=>data[4*(width*64+x)+3]
  assert.deepEqual([16,40,64,88,112].map(alpha),[255,0,255,0,255])
  assert.ok(alpha(8)>0&&alpha(8)<255)
  shadow.dispose()
})

test('shared texture survives switching to fallback until the last owner releases it',()=>{
  const a=new T.Group(),b=new T.Group(),key={}
  const x=vehicleShadow(a),y=vehicleShadow(b),body=new T.Mesh(new T.BoxGeometry())
  x.fit(key,body,[])
  y.fit(key,body,[])
  const plane=a.children[0],texture=plane.material.map
  assert.equal(texture,b.children[0].material.map)
  let released=0
  texture.addEventListener('dispose',()=>released++)
  x.fit('empty',undefined,[])
  assert.equal(plane.geometry.type,'CircleGeometry')
  assert.equal(plane.material.map,null)
  assert.equal(released,0)
  y.dispose()
  assert.equal(released,1)
  x.fit(key,body,[])
  assert.equal(plane.geometry.type,'PlaneGeometry')
  assert.notEqual(plane.material.map,texture)
  x.dispose()
})
