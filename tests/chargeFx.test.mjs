import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Box3,Group,Vector3} from 'three'
import {chargeFx,mote,gathering,afterglow} from '../src/rendering/effects/chargeFx.ts'
import {parseSkinCard} from '../src/garage/skinCard.ts'

const card={id:'charged',name:'Charged',version:1,revision:1,model:'jeep',body:'jeep',
  paintable:['body','rim'],defaults:{body:'#bbbbbb',rim:'#222222'},
  shell:[{at:[0,1,0],rotate:[0,0,0],mirror:false,rings:[[-1,0,0,0,'body'],[0,0,1,1,'rim'],[1,0,0,0,'body']]}]}

test('only a known skill effect is accepted, and skins without one stay as they were',()=>{
  assert.equal(parseSkinCard({...card,dashEffect:'charge'}).dashEffect,'charge')
  assert.equal('dashEffect' in parseSkinCard(card),false)
  const warping=parseSkinCard({...card,warpEffect:'charge'})
  assert.equal(warping.warpEffect,'charge')
  assert.equal('dashEffect' in warping,false)
  for(const dashEffect of ['fire',null,1,{}]){
    assert.throws(()=>parseSkinCard({...card,dashEffect}))
    assert.throws(()=>parseSkinCard({...card,warpEffect:dashEffect}))
  }
})

test('motes gather towards the core',()=>{
  const now=new Vector3(),next=new Vector3()
  for(let i=0;i<44;i++)for(let time=0;time<3;time+=.13){
    const phase=mote(i,time,now)
    if(mote(i,time+.02,next)>phase)assert.ok(next.length()<=now.length()+1e-9)
  }
})

test('the energy sits ahead of the nose of cars that ask for it, only while they dash',()=>{
  const root=new Group(),fx=chargeFx(root),bounds=new Box3(new Vector3(-1,0,-2),new Vector3(1,2,2.4))
  fx.fit(false,false,bounds)
  fx.draw(1,0,1)
  assert.equal(root.children.length,0)
  fx.fit(true,false,bounds)
  fx.draw(0,0,1)
  assert.equal(root.children.length,0)
  fx.draw(1,0,1)
  assert.equal(fx.group.visible,true)
  assert.ok(fx.group.position.z>bounds.max.z)
  fx.draw(0,0,1)
  assert.equal(fx.group.visible,false)
  // Changing to another skin turns it off mid-dash.
  fx.draw(1,0,1)
  fx.fit(false,false)
  assert.equal(fx.group.visible,false)
  fx.draw(1,0,1)
  assert.equal(fx.group.visible,false)
})

test('a warp builds the energy up to the jump and lets it fade afterwards',()=>{
  let last=-1
  for(let q=0;q<=1;q+=.05){
    assert.ok(gathering(q)>=last)
    last=gathering(q)
  }
  assert.equal(gathering(0),0)
  assert.equal(gathering(1),1)
  assert.equal(afterglow(0),1)
  assert.equal(afterglow(.6),0)
  assert.equal(afterglow(-1),0)
})

test('each skill shows the energy only when the skin asks for that skill',()=>{
  const fx=chargeFx(new Group()),seen=(dash,warp)=>{
    fx.draw(dash,warp,1)
    return fx.group?.visible??false
  }
  fx.fit(true,false)
  assert.deepEqual([seen(1,0),seen(0,1)],[true,false])
  fx.fit(false,true)
  assert.deepEqual([seen(1,0),seen(0,1)],[false,true])
  fx.fit(true,true)
  assert.deepEqual([seen(1,0),seen(0,1)],[true,true])
})
