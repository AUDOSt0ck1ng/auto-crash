import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Object3D,Texture,Vector3} from 'three'
import {parseSkinCard} from '../src/garage/skinCard.ts'
import {buildShell} from '../src/rendering/vehicles/inflatableShell.ts'
import {puffAt,skinSmoke} from '../src/rendering/effects/skinSmoke.ts'

const part={at:[0,1,0],rotate:[0,0,0],mirror:false,rings:[[-1,0,0,0,'body'],[0,0,1,1,'rim'],[1,0,0,0,'body']]}
const card={id:'saucer',name:'Saucer',version:1,revision:1,model:'motorcycle',body:'motorcycle',
  paintable:['body','rim'],defaults:{body:'#bbbbbb',rim:'#222222'},shell:[part]}
const glass={...part,opacity:.3}
const smoke={position:[.3,.5,-1],mirror:true,scale:1.2}

test('glass and smoke survive import, and skins without them stay as they were',()=>{
  const made=parseSkinCard({...card,shell:[part,glass],smoke})
  assert.deepEqual(made.shell,[part,glass])
  assert.deepEqual(made.smoke,smoke)
  assert.deepEqual(parseSkinCard(JSON.parse(JSON.stringify(made))),made)
  const plain=parseSkinCard(card)
  assert.equal('smoke' in plain,false)
  assert.equal('opacity' in plain.shell[0],false)
  const [,copy]=parseSkinCard({...card,shell:[{...glass,partId:'dome'},{ref:'dome',at:[0,2,0]}]}).shell
  assert.equal(copy.opacity,.3)
})

test('unusable glass and smoke settings are rejected',()=>{
  for(const opacity of [0,1,-1,NaN,'0.3',null])
    assert.throws(()=>parseSkinCard({...card,shell:[{...part,opacity}]}),/透明度/)
  for(const bad of [null,1,{},{position:[0,1]},{position:[0,9,0]},{...smoke,mirror:1},{...smoke,scale:0},{...smoke,scale:9}])
    assert.throws(()=>parseSkinCard({...card,smoke:bad}),/冒煙/)
})

test('only glass parts are see-through, moving ones included, and all count towards the bounds',()=>{
  const tall={...glass,at:[0,2,0]}
  const wheel={...glass,motion:{kind:'wheel',radius:.5}}
  const door={...glass,motion:{kind:'hinge',pivot:[0,1,0],axis:'z',angle:1}}
  const shell=buildShell(parseSkinCard({...card,shell:[part,tall,{...tall,opacity:.6},wheel,door]}).shell)
  try{
    shell.repaint(card.defaults)
    const found=[]
    shell.mesh.traverse(node=>{if(node.isMesh)found.push(node.material)})
    assert.equal(found[0].transparent,false)
    assert.equal(shell.mesh.geometry.getAttribute('position').count,96)
    assert.deepEqual(found.slice(1).map(m=>[m.transparent,m.opacity]).sort(),[[true,.3],[true,.3],[true,.3],[true,.6]])
    assert.equal(shell.bounds.max.y,3)
    shell.deform(.5,.25)
    for(const pane of shell.mesh.children.slice(-2))assert.deepEqual(pane.morphTargetInfluences,[.5,.25])
  }finally{shell.dispose()}
})

test('puffs rise and fall behind while they age, further at speed',()=>{
  const now=new Vector3(),next=new Vector3()
  for(let i=0;i<14;i++)for(let time=0;time<2;time+=.17){
    const age=puffAt(i,time,30,now)
    if(puffAt(i,time+.05,30,next)>age){
      assert.ok(next.y>now.y)
      assert.ok(next.z<now.z)
    }
    puffAt(i,time,5,next)
    assert.ok(next.z>=now.z)
  }
})

test('smoke shows only on a moving car that asks for it and repeats for the same moment',()=>{
  const plume=skinSmoke(new Object3D(),new Texture())
  plume.draw(1,30)
  assert.equal(plume.group.visible,false)
  plume.fit(smoke)
  plume.draw(1,0)
  assert.equal(plume.group.visible,false)
  const picture=()=>plume.group.children.filter(p=>p.visible).map(p=>[...p.position.toArray(),p.scale.x,p.material.opacity])
  plume.draw(1,30)
  const first=picture()
  assert.equal(plume.group.visible,true)
  assert.ok(first.some(([x])=>x>0)&&first.some(([x])=>x<0))
  plume.draw(2.3,30)
  assert.notDeepEqual(picture(),first)
  plume.draw(1,30)
  assert.deepEqual(picture(),first)
  // One pipe needs half the puffs.
  plume.fit({position:[0,.5,-1]})
  plume.draw(1,30)
  assert.equal(picture().length,first.length/2)
  plume.fit()
  plume.draw(1,30)
  assert.equal(plume.group.visible,false)
})
