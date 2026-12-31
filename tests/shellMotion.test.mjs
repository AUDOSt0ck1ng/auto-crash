import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Box3,Vector3} from 'three'
import {parseSkinCard} from '../src/garage/skinCard.ts'
import {buildShell} from '../src/rendering/vehicles/inflatableShell.ts'

const part={at:[1,.7,0],rotate:[0,0,0],mirror:true,rings:[[-.1,0,0,0,'body'],[0,0,.2,.2,'rim'],[.1,0,0,0,'body']]}
const track={kind:'track',radius:.5,halfLength:1,count:20}
const wheel={kind:'wheel',radius:.5}
const card={id:'tracked',name:'Tracked',version:1,revision:1,model:'jeep',body:'jeep',
  paintable:['body','rim'],defaults:{body:'#bbbbbb',rim:'#222222'},
  shell:[part,{...part,motion:track},{...part,motion:wheel}]}

test('motion settings survive import and reject unsafe instancing',()=>{
  assert.deepEqual(parseSkinCard(card).shell,card.shell)
  for(const motion of [null,{}, {...wheel,radius:0},{...track,count:65},{...track,count:5.5},{...track,halfLength:-1}]){
    assert.throws(()=>parseSkinCard({...card,shell:[{...part,motion}]}))
  }
  assert.throws(()=>parseSkinCard({...card,model:'duck',body:'duck'}))
  assert.throws(()=>parseSkinCard({...card,shell:Array(4).fill(card.shell[1])}))
})

test('links run in opposite directions above and below the axle and return after a lap',()=>{
  const shell=buildShell(parseSkinCard(card).shell)
  const [belt,hub]=shell.mesh.children
  const z=i=>belt.instanceMatrix.array[16*i+14]
  const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-5)
  try{
    shell.repaint(card.defaults)
    shell.roll(.25)
    near(z(0),-.75)
    near(z(10),.75)
    near(hub.rotation.x,.5)
    const stopped=belt.instanceMatrix.version
    shell.roll(.25)
    assert.equal(belt.instanceMatrix.version,stopped)
    shell.roll(-.25)
    near(hub.rotation.x,-.5)
    near(z(0),-1-.5*Math.sin(.5))
    shell.roll(4+Math.PI)
    near(z(0),-1)
    near(z(10),1)
  }finally{shell.dispose()}
})

const hinge={kind:'hinge',pivot:[.2,1.8,0],axis:'z',angle:Math.PI/2}
const door={at:[1,1,0],rotate:[0,0,0],mirror:true,rings:part.rings}
const doors={...card,shell:[part,{...door,motion:hinge}]}
const vertices=mesh=>{
  mesh.updateWorldMatrix(true,false)
  const p=mesh.geometry.getAttribute('position')
  return Array.from({length:p.count},(_,i)=>new Vector3().fromBufferAttribute(p,i).applyMatrix4(mesh.matrixWorld))
}
const centre=mesh=>new Box3().setFromPoints(vertices(mesh)).getCenter(new Vector3())
const meshes=shell=>{
  const found=[]
  shell.mesh.traverse(node=>{if(node!==shell.mesh && node.isMesh)found.push(node)})
  return found
}

test('hinge settings survive import and reject unusable values',()=>{
  assert.deepEqual(parseSkinCard(doors).shell,doors.shell)
  for(const change of [{pivot:undefined},{pivot:[0,1]},{pivot:[0,9,0]},{axis:'w'},{axis:undefined},{angle:NaN},{angle:4},{angle:0}]){
    assert.throws(()=>parseSkinCard({...card,shell:[{...door,motion:{...hinge,...change}}]}),JSON.stringify(change))
  }
  assert.throws(()=>parseSkinCard({...doors,model:'duck',body:'duck'}))
})

test('a mirrored pair of doors rests in place and swings outwards on both sides',()=>{
  const shell=buildShell(parseSkinCard(doors).shell)
  const near=(mesh,x,y)=>{
    const at=centre(mesh)
    assert.ok(Math.abs(at.x-x)<1e-5 && Math.abs(at.y-y)<1e-5,`${at.x}, ${at.y}`)
  }
  try{
    shell.repaint(card.defaults)
    const [right,left]=meshes(shell)
    near(right,1,1)
    near(left,-1,1)
    shell.open(1)
    // A quarter turn about (.2, 1.8) takes (1, 1) to (1, 2.6).
    near(right,1,2.6)
    near(left,-1,2.6)
    assert.equal(right.geometry,left.geometry)
    // Driving on does not disturb the doors.
    shell.roll(3)
    near(right,1,2.6)
    shell.open(0)
    near(right,1,1)
  }finally{shell.dispose()}
})

test('doors ease towards the dash, hold while paused and snap on a reset',()=>{
  const shell=buildShell(parseSkinCard(doors).shell)
  const y=()=>centre(meshes(shell)[0]).y
  try{
    shell.swing(1,1/60)
    const start=y()
    assert.ok(start>1 && start<2)
    shell.swing(1,0)
    assert.equal(y(),start)
    for(let i=0;i<60;i++)shell.swing(1,1/60)
    assert.ok(Math.abs(y()-2.6)<.01)
    shell.swing(0,0,true)
    assert.ok(Math.abs(y()-1)<1e-5)
  }finally{shell.dispose()}
})

test('mirrored rotors sweep around separate vertical axles and stop with travel',()=>{
  const motion={kind:'spin',radius:.5,blades:6}
  const rotor={...part,at:[.7,.1,.6],rings:part.rings.map(([y,,...rest])=>[y,.3,...rest]),motion}
  const axle={...part,motion:{...wheel,rigidChassis:true}}
  const raw={...card,shell:[part,axle,rotor,{...rotor}]}
  const parsed=parseSkinCard(raw)
  assert.deepEqual(parsed.shell,raw.shell)
  for(const bad of [{...motion,blades:0},{...motion,blades:33},{...motion,blades:1.5},{...motion,radius:0},{...wheel,rigidChassis:1}]){
    assert.throws(()=>parseSkinCard({...card,shell:[{...part,motion:bad}]}))
  }
  const shell=buildShell(parsed.shell)
  try{
    assert.equal(shell.rigidChassis,true)
    assert.equal(shell.pitch,Math.PI/6)
    const [,right,left]=meshes(shell)
    assert.equal(meshes(shell).length,3)
    shell.roll(Math.PI/4)
    const check=()=>{
      assert.ok(centre(right).distanceTo(new Vector3(.4,.1,.6))<1e-5)
      assert.ok(centre(left).distanceTo(new Vector3(-.4,.1,.6))<1e-5)
    }
    check()
    shell.roll(Math.PI/4)
    check()
    shell.roll(-Math.PI/4)
    assert.ok(centre(right).distanceTo(new Vector3(1,.1,.6))<1e-5)
  }finally{shell.dispose()}
})
