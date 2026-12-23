import {test} from 'node:test'
import assert from 'node:assert/strict'
import {parseSkinCard} from '../src/garage/skinCard.ts'
import {unpackCar} from '../src/garage/carCard.ts'

const base={at:[1,0,0],rotate:[0,0,0],mirror:false,sides:6,
  rings:[[-1,0,0,0,'body'],[0,0,.2,.2,'rim'],[1,0,0,0,'body']]}
const part={...base,partId:'hub'}
const ref={ref:'hub'}
const parse=shell=>parseSkinCard({version:1,revision:1,id:'hubs',name:'Hubs',body:'jeep',model:'jeep',
  paintable:['body','rim'],defaults:{body:'#bbbbbb',rim:'#222222'},shell})

test('references become independent legacy parts and survive vehicle card JSON',()=>{
  const placement={at:[1,0,2],rotate:[0,1,0],mirror:true}
  const skin=parse([part,{...ref,...placement},ref])
  assert.deepEqual(skin.shell,[base,{...base,...placement},base])
  const car={version:2,name:'Test',model:'jeep',skin}
  assert.deepEqual(unpackCar(JSON.parse(JSON.stringify(car))).skin,skin)
  skin.shell[2].rings[0][0]=3
  skin.shell[2].at[0]=2
  assert.deepEqual(skin.shell[0],base)
  assert.equal(base.at[0],1)
  assert.equal(base.rings[0][0],-1)
})

test('reject ambiguous definitions, unresolved names, chains and invalid overrides',()=>{
  for(const shell of [[ref,part],[part,part],[{...part,partId:''}],[part,{ref:'constructor'}],
    [part,{...ref,partId:'next'}],[part,{...ref,rings:base.rings}],[part,{...ref,mirror:1}],
    [part,{...ref,rotate:null}],[part,{...ref,at:[5,0,0]}]])assert.throws(()=>parse(shell))
})

test('expanded references respect part, link and serialized size limits',()=>{
  const track={...part,mirror:true,motion:{kind:'track',radius:.5,halfLength:1,count:32}}
  assert.deepEqual(parse([track,ref]).shell[1].motion,track.motion)
  assert.throws(()=>parse([track,ref,ref]),/履帶/)
  assert.equal(parse([part,...Array(31).fill(ref)]).shell.length,32)
  assert.throws(()=>parse([part,...Array(32).fill(ref)]),/數量/)
  assert.throws(()=>parse([{...part,rings:Array(48).fill(base.rings[1])},...Array(31).fill(ref)]),/16 KB/)
})
