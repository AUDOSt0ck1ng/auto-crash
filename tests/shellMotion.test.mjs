import {test} from 'node:test'
import assert from 'node:assert/strict'
import {parseSkinCard} from '../src/garage/skinCard.ts'
import {buildShell} from '../src/rendering/inflatableShell.ts'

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
