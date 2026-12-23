import {test} from 'node:test'
import assert from 'node:assert/strict'
import {casterJson,readCaster,casterPost} from '../src/commentary/casterText.ts'
import {readPost} from '../src/garage/post.ts'

const profile={name:'熊哥',persona:'主播\n熱血',gags:['撞了！','<b>測試</b>']}
const local={...profile,id:'caster-1',avatar:'/private',agent:'codex',dub:'windows',voice:'secret',
  simplify:true,framing:{zoom:2,x:0,y:0}}

test('caster JSON and discussion only expose three text fields and the format tag',()=>{
  const json=JSON.parse(casterJson(local))
  assert.deepEqual(json,{type:'caster',version:1,...profile})
  const {body,title}=casterPost(local)
  assert.equal(title,'【主播卡】熊哥')
  assert.deepEqual(readCaster(readPost(body)),profile)
  assert.doesNotMatch(body,/private|codex|secret|windows|caster-1/)
})

test('reject non-text, unexpected settings, wrong types and oversized profiles',()=>{
  const base=JSON.parse(casterJson(profile))
  for(const extra of [{agent:'x'},{voice:'x'},{avatar:'url'},{type:'car'},{version:2},{name:' '},
    {name:'a'.repeat(21)},{persona:'b'.repeat(601)},{gags:Array(21).fill('x')},{gags:['x'.repeat(121)]},{gags:[1]}]){
    assert.throws(()=>readCaster({...base,...extra}))
  }
})
