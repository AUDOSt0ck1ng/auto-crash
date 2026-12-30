import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readAny,readAnyFile,readAnyPost} from '../src/garage/anyCard.ts'
import {animalPost} from '../src/garage/animalPost.ts'
import {casterJson,casterPost} from '../src/commentary/casterText.ts'
import {animal} from './animalFixture.mjs'

const caster={name:'熊哥',persona:'熱血',gags:['撞了！']}
const skin={version:1,revision:1,id:'sunny',name:'Sunny',model:'duck',body:'duck',
  paintable:['body','rim','bill'],defaults:{body:'#ffcc08',rim:'#ffffff',bill:'#ff5519'}}
const samples={
  caster:JSON.parse(casterJson(caster)),
  animal:await animal(),
  car:{version:2,name:'小黃',model:'duck',skin},
  skin
}

test('every kind of card is told apart by its content',()=>{
  for(const [type,raw] of Object.entries(samples))assert.equal(readAny(raw,1000).type,type)
  assert.equal(readAny(samples.car,1000).skin.id,'sunny')
})
test('a mixed-up card follows its own marker and still has to pass its own rules',()=>{
  assert.throws(()=>readAny({...samples.caster,version:2,skin:{}},1000),/主播卡/)
  assert.throws(()=>readAny({...samples.skin,defaults:{}},1000),/造型/)
})
test('files that are no card say what they are',async()=>{
  await assert.rejects(readAnyFile(new Blob(['{oops'])),/檔案內容不是 JSON/)
  await assert.rejects(readAnyFile(new Blob(['PK\x03\x04'])),/比賽紀錄/)
  await assert.rejects(readAnyFile(new Blob([' '.repeat(1024*1024+1)])),/檔案太大/)
  assert.throws(()=>readAny({version:1,config:{},results:[]},10),/這是比賽紀錄，請到「☰ → 比賽紀錄」匯入/)
  for(const raw of [null,[],'text',{},{version:3}])assert.throws(()=>readAny(raw,10),/認不出這是哪一種卡/)
})
test('a card over its own limit names its kind and the limit',()=>{
  assert.throws(()=>readAny(samples.caster,24*1024+1),/主播卡.*24 KiB/)
  assert.throws(()=>readAny(samples.skin,48*1024+1),/造型.*48 KiB/)
  assert.throws(()=>readAny(samples.car,56*1024+1),/車輛卡.*56 KiB/)
  assert.throws(()=>readAny(samples.animal,80*1024+1),/動物卡.*80 KB/)
})
test('a file of any kind is read',async()=>{
  for(const [type,raw] of Object.entries(samples))assert.equal((await readAnyFile(new Blob([JSON.stringify(raw)]))).type,type)
})
test('posts of every kind are read, the shortened animal one too',()=>{
  const big={...samples.animal,glb:Buffer.alloc(60500,255).toString('base64')}
  assert.deepEqual(readAnyPost(casterPost(caster).body),{type:'caster',card:caster})
  assert.deepEqual(readAnyPost(animalPost(big,'')).card,big)
  assert.equal(readAnyPost('```json\n'+JSON.stringify(samples.car)+'\n```').type,'car')
  for(const body of ['just talking','```json\nnull\n```','```json\n[]\n```','```json\n{oops\n```'])assert.throws(()=>readAnyPost(body))
})
