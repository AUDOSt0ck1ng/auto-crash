import {beforeEach,test} from 'node:test'
import assert from 'node:assert/strict'
import {IDBFactory} from 'fake-indexeddb'
import {keepCard,ownedCheck} from '../src/garage/keepCard.ts'
import {readAny} from '../src/garage/anyCard.ts'
import {loadCars} from '../src/garage/carStore.ts'
import {installed,installSkin,parseSkinCard,restoreSkins,uninstallSkin} from '../src/garage/skinCard.ts'
import {restoreAnimals} from '../src/garage/animalCard.ts'
import {settings,saveSettings} from '../src/commentary/casterStore.ts'
import {casterJson} from '../src/commentary/casterText.ts'
import {animal} from './animalFixture.mjs'

const skin={version:1,revision:1,id:'sunny',name:'Sunny',model:'duck',body:'duck',
  paintable:['body','rim','bill'],defaults:{body:'#ffcc08',rim:'#ffffff',bill:'#ff5519'}}
const samples={skin,car:{version:2,name:'小黃',model:'duck',skin},animal:await animal(),
  caster:JSON.parse(casterJson({name:'新人',persona:'安靜',gags:['嗯']}))}
const read=type=>readAny(structuredClone(samples[type]),1000)
const cars=async()=>(await loadCars()).entries

let full,casters,saved
globalThis.localStorage={getItem:k=>saved.get(k)??null,removeItem:k=>saved.delete(k),setItem(k,v){
  if(full)throw Error('QuotaExceededError')
  saved.set(k,v)
}}
globalThis.fetch=async(url,{method='GET',body}={})=>{
  if(url.startsWith('/api/commentary/status'))
    return Response.json({enabled:true,agents:[{name:'codex',found:true}],dubs:[],tts:true,prompt:true,cards:casters})
  if(url==='/api/commentary/cards'&&method==='POST'){
    const card={id:'a-first',avatar:null,...JSON.parse(body)}
    casters=[card,...casters]
    return Response.json(card)
  }
  return new Response('',{status:404})
}
beforeEach(async()=>{
  full=false
  saved=new Map()
  casters=[{id:'old',avatar:null,name:'老前輩',persona:'',gags:[],agent:'codex',dub:'voicestudio',voice:'v',simplify:true}]
  if(installed('sunny'))await uninstallSkin('sunny')
  globalThis.indexedDB=new IDBFactory()
  await restoreSkins()
  await restoreAnimals()
})

test('a car brings its skin along',async()=>{
  const kept=await keepCard(read('car'))
  assert.equal(kept.type,'car')
  assert.equal(kept.entry.card.name,'小黃')
  assert.deepEqual((await cars()).map(e=>e.id),[kept.entry.id])
  assert.equal(installed('sunny').name,'Sunny')
})
test('nothing stays behind when the car cannot be stored',async()=>{
  full=true
  const found=read('car')
  await assert.rejects(keepCard(found))
  assert.equal(installed('sunny'),undefined)
  // The same preview can be tried again.
  full=false
  await keepCard(found)
  assert.equal((await cars()).length,1)
})
test('a skin that was there before stays when the car cannot be stored',async()=>{
  await installSkin(parseSkinCard(skin))
  full=true
  await assert.rejects(keepCard(read('car')))
  assert.equal(installed('sunny').name,'Sunny')
})
test('a skin with a taken ID stops the car too',async()=>{
  await installSkin(parseSkinCard({...skin,name:'另一個'}))
  await assert.rejects(keepCard(read('car')),/同 ID/)
  assert.equal((await cars()).length,0)
  assert.equal(installed('sunny').name,'另一個')
})
test('keeping the same card twice at once stores one',async()=>{
  const found=read('car')
  await Promise.all([keepCard(found),keepCard(found)])
  assert.equal((await cars()).length,1)
})
test('a kept caster does not take the seat or switch commentary on',async()=>{
  saveSettings({on:false,caster:null,partner:null})
  const kept=await keepCard(read('caster'))
  assert.equal(kept.card.name,'新人')
  assert.deepEqual([kept.card.agent,kept.card.dub,kept.card.voice,kept.card.simplify],['codex','voicestudio','v',true])
  assert.deepEqual(settings(),{on:false,caster:'old',partner:null})
})
test('owned cards are recognised for every kind',async()=>{
  for(const type of ['car','animal','caster']){
    assert.equal((await ownedCheck())(read(type)),false,type)
    await keepCard(read(type))
    assert.equal((await ownedCheck())(read(type)),true,type)
  }
  assert.equal((await ownedCheck())(read('skin')),true)
  assert.equal((await ownedCheck())(readAny({...samples.car,name:'小黃二號'},1000)),false)
})
