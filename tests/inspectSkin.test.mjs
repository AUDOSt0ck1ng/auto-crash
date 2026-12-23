import test from 'node:test'
import assert from 'node:assert/strict'
import {inspectSkin} from '../src/garage/inspectSkin.ts'
import {parseSkinCard} from '../src/garage/skinCard.ts'
import {modelLooks} from '../src/garage/looks.ts'

const skin={id:'sample',name:'Test',model:'jeep',author:'Original',...modelLooks.jeep,revision:2,version:1}
const part={at:[0,0,0],rotate:[0,0,0],mirror:true,sides:6,
  rings:[[-1,0,0,0,'body'],[0,0,.2,.2,'rim'],[1,0,0,0,'body']]}

test('repair missing defaults and common hex notation without changing authorship',()=>{
  const result=inspectSkin(JSON.stringify({...skin,version:undefined,defaults:{body:'ABC'}}))
  assert.equal(result.card.defaults.body,'#aabbcc')
  assert.equal(result.card.defaults.rim,skin.defaults.rim)
  assert.equal(result.card.author,skin.author)
  assert.equal(result.card.revision,2)
  assert.deepEqual(parseSkinCard(JSON.parse(result.json)),result.card)
})
test('refs preserve geometry and the estimate includes mirrored tracks',()=>{
  const track={...part,motion:{kind:'track',count:10,halfLength:1,radius:.2}}
  const raw={...skin,shell:[track,{...track,at:[1,0,0]}]}
  const result=inspectSkin(JSON.stringify(raw))
  assert.ok(result.after<result.before)
  assert.equal(result.triangles,480)
  assert.deepEqual(parseSkinCard(JSON.parse(result.json)),parseSkinCard(raw))
  assert.equal(inspectSkin(result.json).json,result.json)
})
test('can compact whitespace but never bypass validation or the expanded size limit',()=>{
  assert.ok(inspectSkin(' '.repeat(17000)+JSON.stringify(skin)).after<16384)
  assert.throws(()=>inspectSkin(JSON.stringify({...skin,shell:Array(33).fill(part)})))
  assert.throws(()=>inspectSkin(JSON.stringify({...skin,shell:Array(32).fill({...part,rings:Array(40).fill(part.rings[1])})})))
  assert.throws(()=>inspectSkin(JSON.stringify({...skin,revision:0})))
  assert.throws(()=>inspectSkin('not json'))
})
