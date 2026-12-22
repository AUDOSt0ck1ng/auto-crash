import test from 'node:test'
import assert from 'node:assert/strict'
import {readStaff,clipName,Deck,playLength} from '../src/commentary/staff.ts'

const sample={voices:{小美:'Microsoft Yating',導播:'Microsoft Hanhan'},rate:'+30%',
  stories:[[{who:'小美',text:'便當吃什麼'}],[{who:'小美'}],[]],
  endings:[[{who:'導播',text:'欸怎麼在收音'},{who:'小美',text:'你他媽',cut:.3}]],
  failure:[{who:'導播',text:'抱歉，臨時找不到主播代班啦。'}]}

test('readStaff keeps whole lines and drops the rest',()=>{
  const staff=readStaff(sample)
  assert.deepEqual(staff.stories,[[{who:'小美',text:'便當吃什麼'}]])
  assert.equal(staff.endings[0][1].cut,.3)
  assert.equal(staff.failure[0].text,'抱歉，臨時找不到主播代班啦。')
  assert.equal(readStaff({voices:{}}).rate,'+0%')
  assert.deepEqual(readStaff({voices:{}}).stories,[])
  for(const bad of [null,'x',[],{voices:'x'},{}])assert.equal(readStaff(bad),undefined)
})
test('clipName follows the line, its voice and the rate',async()=>{
  const staff=readStaff(sample), line=staff.stories[0][0]
  const name=await clipName(staff,line)
  assert.match(name,/^[0-9a-f]{12}\.mp3$/)
  assert.equal(await clipName(staff,{...line}),name)
  assert.notEqual(await clipName(staff,{...line,text:'改了'}),name)
  assert.notEqual(await clipName({...staff,voices:{小美:'Microsoft Zhiwei'}},line),name)
  assert.notEqual(await clipName({...staff,rate:'+0%'},line),name)
})
test('Deck deals every item once a round and never twice in a row',()=>{
  let seed=1
  const random=()=>(seed=seed*16807%2147483647)/2147483647
  const deck=new Deck([1,2,3],random)
  let last
  for(let round=0;round<20;round++){
    const dealt=[deck.next(),deck.next(),deck.next()]
    assert.deepEqual([...dealt].sort(),[1,2,3])
    assert.notEqual(dealt[0],last)
    last=dealt[2]
  }
  assert.equal(new Deck([]).next(),undefined)
})
test('playLength cuts only the last line',()=>{
  assert.equal(playLength({who:'a',text:'b'},10,true),6)
  assert.equal(playLength({who:'a',text:'b',cut:.3},10,true),3)
  assert.equal(playLength({who:'a',text:'b',cut:5},10,true),10)
  assert.equal(playLength({who:'a',text:'b',cut:.3},10,false),10)
})
