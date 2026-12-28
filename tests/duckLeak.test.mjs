import test from 'node:test'
import assert from 'node:assert/strict'
import {parseShell} from '../src/garage/shellSchema.ts'
import {buildShell} from '../src/rendering/inflatableShell.ts'

const part={at:[0,1,0],rotate:[0,0,0],mirror:false,
  rings:[[-.1,0,0,0,'body'],[0,0,1,1,'body'],[.1,0,0,0,'body']]}
const poses=[[0,0,1,1],[-.2,0,.9,1],[-.4,0,.8,1],[-.6,0,.7,1],null]
const parse=(leak,model='duck')=>parseShell([{...part,leak}],['body'],model)

test('duck leak poses reject malformed cards and other models',()=>{
  for(const invalid of [null,[],poses.slice(1),[...poses.slice(1),[0,0,0,1]],
    [...poses.slice(1),[5,0,1,1]],[...poses.slice(1),[0,0,1,Infinity]]])
    assert.throws(()=>parse(invalid),/漏氣/)
  assert.throws(()=>parse('fixed','jeep'),/漏氣/)
})

test('leak groups interpolate independently, hide and refill alongside legacy morphs',()=>{
  const parts=[part,...parse('fixed'),...parse(poses),...parse([null,null,null,null,[0,.2,1,.5]])]
  const a=buildShell(parts),b=buildShell(parts)
  const [bowl,liquid,face]=a.mesh.children
  assert.equal(face.visible,false)
  for(const stage of [0,1,2,3,4,3,2,1,0]){
    a.deform(stage/4,.1)
    assert.deepEqual(a.mesh.morphTargetInfluences,[stage/4,.1])
    assert.deepEqual(bowl.morphTargetInfluences,[0,0])
    assert.equal(liquid.visible,stage!==4)
    assert.equal(face.visible,stage===4)
    if(stage!==4)assert.equal(liquid.position.y,poses[stage][0])
    else assert.equal(face.scale.y,.5)
  }
  a.deform(.125,0)
  assert.equal(liquid.position.y,-.1)
  assert.equal(liquid.scale.z,.95)
  assert.equal(b.mesh.children[1].position.y,0)
  a.dispose()
  b.dispose()
})
