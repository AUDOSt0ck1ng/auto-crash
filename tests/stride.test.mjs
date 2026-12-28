import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Group,Scene,Box3} from 'three'
import {parseSkinCard} from '../src/garage/skinCard.ts'
import {buildShell} from '../src/rendering/inflatableShell.ts'
import {birdTrail} from '../src/rendering/birdTrail.ts'

const part={at:[.25,.2,0],rotate:[0,0,0],mirror:false,rings:[[-.2,0,0,0,'body'],[0,0,.1,.25,'rim'],[.2,0,0,0,'body']]}
const motion={kind:'stride',pivot:[.25,.9,0],angle:.6,lift:.12,strideLength:6,phase:0}
const left={...part,motion},right={...part,at:[-.25,.2,0],motion:{...motion,pivot:[-.25,.9,0],phase:.5}}
const card={id:'runner',name:'Runner',version:1,revision:1,model:'motorcycle',body:'motorcycle',
  paintable:['body','rim'],defaults:{body:'#bbbbbb',rim:'#222222'},shell:[part,left,left,right],
  footprint:{kind:'bird',color:'#743416',scale:.45,fade:1}}

test('stride and bird prints round trip, reject invalid parameters and require legs',()=>{
  const parsed=parseSkinCard(card)
  assert.deepEqual(parsed.footprint,card.footprint)
  assert.deepEqual(parsed.shell,card.shell)
  for(const bad of [{angle:0},{phase:1},{lift:-1},{pivot:[1]},{strideLength:Infinity},{strideLength:0}])
    assert.throws(()=>parseSkinCard({...card,shell:[{...part,motion:{...motion,...bad}}]}))
  for(const bad of [{color:'red'},{fade:0},{kind:'x'},{scale:NaN}])
    assert.throws(()=>parseSkinCard({...card,footprint:{...card.footprint,...bad}}))
  assert.throws(()=>parseSkinCard({...card,shell:[part]}))
  assert.throws(()=>parseSkinCard({...card,model:'duck',body:'duck'}))
})

test('leg parts batch and alternate support without sinking or changing at rest',()=>{
  const shell=buildShell(parseSkinCard(card).shell)
  const [a,b]=shell.mesh.children
  assert.equal(shell.mesh.children.length,2)
  const floor=m=>new Box3().setFromObject(m,true).min.y
  assert.ok(a.position.z>0&&b.position.z<0)
  for(let i=0;i<60;i++){
    shell.roll(i/10)
    assert.ok(Math.abs(Math.min(floor(a),floor(b)))<.002)
  }
  shell.roll(1.5)
  assert.ok(Math.abs(floor(b)-motion.lift)<.001)
  shell.roll(3)
  assert.ok(a.position.z<0&&b.position.z>0)
  shell.roll(6)
  assert.ok(a.position.z>0&&b.position.z<0)
  shell.dispose()
})

test('one world-space stamp per touchdown, no stamps airborne, paused or rewinding',()=>{
  const scene=new Scene(),root=new Group(),trail=birdTrail(scene,root)
  assert.equal(trail.enabled,false)
  assert.equal(scene.children.length,0)
  trail.fit(card)
  assert.equal(trail.enabled,true)
  const [mesh]=scene.children
  trail.draw(2.9,0,true)
  trail.draw(3,.1,true)
  assert.equal(mesh.geometry.drawRange.count,12)
  const {position,color}=mesh.geometry.attributes
  assert.ok(position.getX(0)<0)
  root.position.x=5
  trail.draw(3,.1,true)
  trail.draw(6,.3,true)
  assert.equal(mesh.geometry.drawRange.count,24)
  assert.ok(position.getX(0)<0&&position.getX(12)>5)
  assert.ok(color.getW(0)<color.getW(12))
  trail.draw(9,.4,false)
  trail.draw(12,.5,true)
  assert.equal(mesh.geometry.drawRange.count,24)
  trail.draw(10,.2,true)
  assert.equal(mesh.visible,false)
  for(let i=1;i<=80;i++)trail.draw(10+i*3,.2+i*.01,true)
  assert.equal(mesh.geometry.drawRange.count,48*12)
  for(let i=1;i<=4;i++)trail.draw(250,1+i*.3,true)
  assert.equal(mesh.visible,false)
  trail.fit()
  assert.equal(trail.enabled,false)
})

test('fast strides raise the visual cadence only for opted-in legs',async()=>{
  const {treadStep}=await import('../src/rendering/vehicleChassis.ts')
  const make=fast=>parseSkinCard({...card,shell:[part,{...left,motion:{...motion,strideLength:.8,fast}}]})
  assert.throws(()=>make('true'))
  for(const fast of [true,false,undefined]){
    const skin=make(fast),shell=buildShell(skin.shell)
    const steps=v=>120*treadStep(v/60,shell.pitch,1/60)/.8
    assert.equal(steps(0),0)
    assert.equal(steps(1),2.5)
    assert.ok(fast?steps(37)>20&&steps(37)<25:steps(37)<10)
    assert.equal(skin.shell[1].motion.fast,fast)
    shell.dispose()
  }
})

test('dash accelerates fast legs and their prints without resetting phase or speeding up wheels',()=>{
  const fast={...left,motion:{...motion,fast:true}}
  const wheel={...part,motion:{kind:'wheel',radius:.5}}
  const skin=parseSkinCard({...card,shell:[part,wheel,fast,right]})
  const shell=buildShell(skin.shell)
  const [hub,a,b]=shell.mesh.children
  const scene=new Scene(),trail=birdTrail(scene,new Group())
  trail.fit(skin)
  function draw(d,dash,time,reset=false){
    shell.roll(d,dash,reset)
    trail.draw(d,time,true,shell.strideBonus)
  }
  draw(5,0,0,true)
  draw(5.7,1,.1)
  assert.ok(Math.abs(shell.strideBonus-.42)<1e-6)
  assert.equal(scene.children[0].geometry.drawRange.count,12)
  assert.equal(hub.rotation.x,11.4)
  assert.ok(Math.abs(a.rotation.x+.6*Math.cos(2*Math.PI*6.12/6))<1e-6)
  assert.ok(Math.abs(b.rotation.x-.6*Math.cos(2*Math.PI*5.7/6))<1e-6)
  const pose=a.rotation.x
  draw(5.7,0,.2)
  assert.equal(a.rotation.x,pose)
  draw(5.8,0,.3)
  assert.ok(Math.abs(shell.strideBonus-.42)<1e-6)
  draw(5.8,0,.4,true)
  assert.equal(shell.strideBonus,0)
  shell.dispose()
})

test('rex prints form a solid pad and switching back restores the bird geometry',()=>{
  const scene=new Scene(),trail=birdTrail(scene,new Group())
  const rex=parseSkinCard({...card,footprint:{...card.footprint,kind:'rex',scale:1,fade:3}})
  assert.equal(rex.footprint.kind,'rex')
  trail.fit(rex)
  trail.draw(2.9,0,true)
  trail.draw(3,.1,true)
  const [mesh]=scene.children,g=mesh.geometry,p=g.attributes.position
  let area=0
  for(let i=0;i<g.drawRange.count;i+=3){
    const x=j=>p.getX(i+j)-p.getX(i),z=j=>p.getZ(i+j)-p.getZ(i)
    area+=Math.abs(x(1)*z(2)-x(2)*z(1))/2
  }
  assert.ok(area>.85&&area<1.2)
  for(let i=1;i<=6;i++)trail.draw(3,.1+i*.5,false)
  assert.equal(mesh.visible,false)
  trail.fit(card)
  trail.draw(2.9,0,true)
  trail.draw(3,.1,true)
  assert.equal(g.drawRange.count,12)
})
