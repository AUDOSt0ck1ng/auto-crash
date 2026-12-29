import test from 'node:test'
import assert from 'node:assert/strict'
import {introduce,readStory,refreshStory,rememberStory,rememberedStory} from '../src/garage/carStory.ts'
import {installAnimal,parseAnimalCard} from '../src/garage/animalCard.ts'
import {defaultPaint} from '../src/garage/paint.ts'
import {modelLooks,skins,starterId} from '../src/garage/looks.ts'

const memory=()=>{
  const data=new Map()
  return {getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)}
}
const card=(more={})=>({version:2,name:'塑膠肥鴿',description:'你是共我當做\n塑膠做的喔？',model:'duck',skin:{id:starterId('duck')},...more})
const worn=defaultPaint('duck',starterId('duck'))

test('a story is one line and at most 50 characters, without splitting an emoji',()=>{
  assert.deepEqual(readStory({name:' 鵝了麼 ',about:'你鵝了麼?\n那你下來取餐呀。'}),{name:'鵝了麼',about:'你鵝了麼? 那你下來取餐呀。'})
  assert.equal(readStory({name:'車',about:'🦆'.repeat(60)}).about,'🦆'.repeat(50))
  assert.deepEqual(readStory({name:'車',about:'  '}),{name:'車'})
})
test('the raced card is remembered for the skin it put on only',()=>{
  const store=memory()
  assert.equal(rememberedStory(worn,store),undefined)
  rememberStory('a',card(),store)
  assert.deepEqual(rememberedStory(worn,store),{name:'塑膠肥鴿',about:'你是共我當做 塑膠做的喔？'})
  assert.equal(rememberedStory({...worn,skin:'another'},store),undefined)
  assert.equal(rememberedStory(defaultPaint('jeep',starterId('jeep')),store),undefined)
})
test('editing the raced card changes its story, editing another does not',()=>{
  const store=memory()
  rememberStory('a',card(),store)
  refreshStory('b',card({name:'別台'}),store)
  assert.equal(rememberedStory(worn,store).name,'塑膠肥鴿')
  refreshStory('a',card({name:'新名'}),store)
  assert.equal(rememberedStory(worn,store).name,'新名')
})
test('broken storage leaves no story',()=>{
  assert.equal(rememberedStory(worn,{getItem:()=>'{broken'}),undefined)
})
test('the skin speaks where the card says nothing',t=>{
  const skin={...modelLooks.duck,id:'story-duck',model:'duck',name:'薑母鴨',description:'頭上的薑還很辣。'}
  skins.push(skin)
  t.after(()=>skins.splice(skins.indexOf(skin),1))
  const paint={...defaultPaint('duck','story-duck'),rider:'fox'}
  assert.deepEqual(introduce({paint}),{carName:'薑母鴨',about:'頭上的薑還很辣。',riders:['狐狸']})
  assert.deepEqual(introduce({paint,story:{name:'冬令進補'}}),{carName:'冬令進補',about:'頭上的薑還很辣。',skin:'薑母鴨',riders:['狐狸']})
  assert.equal(introduce({paint,story:{name:'冬令進補',about:'補'}}).about,'補')
  assert.equal(introduce({paint:worn}),undefined,'a stock car has nothing to tell')
})
test('animals go by the name on their card, without the version the gallery shows',async()=>{
  const corgi=parseAnimalCard({version:1,kind:'animal',id:'corgi',revision:2,name:'柯基',glb:'H4sI'})
  await installAnimal(corgi,false)
  const seat={position:[0,1,0],scale:1,pose:'seated'}
  const paint={...worn,rider:'pet:corgi@2',passengers:[{rider:'fox',seat},{rider:'pet:nobody@1',seat}]}
  assert.deepEqual(introduce({paint,story:{name:'車'}}).riders,['柯基','狐狸'])
})
