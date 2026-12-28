import {test} from 'node:test'
import assert from 'node:assert/strict'
import {carMatches,modelCounts,noFilter} from '../src/garage/carFilter.ts'
import {readFavorites,toggleFavorite} from '../src/garage/favoriteCars.ts'

const car=(id,name,model,more={})=>({id,card:{version:2,name,model,skin:{id:'starter-'+model},...more}})
const cars=[
  car('a','Papaya 外送','motorcycle',{rider:'fox',author:'小明'}),
  car('b','塑膠肥鴿','duck',{description:'城市之王'}),
  car('c','霜莓','duck',{rider:'pet:corgi@1',animalNames:{'pet:corgi@1':'柯基'}})
]
const found=(filter,favorites=new Set())=>cars.filter(c=>carMatches(c,{...noFilter,...filter},favorites)).map(c=>c.id).join('')

test('the car catalogue filters by model, driver, favourite and words',()=>{
  assert.equal(found({}),'abc')
  assert.equal(found({model:'duck'}),'bc')
  assert.equal(found({crew:'with'}),'ac')
  assert.equal(found({crew:'without'}),'b')
  assert.equal(found({favorite:true},new Set(['b','gone'])),'b')
  assert.equal(found({model:'duck',crew:'with'}),'c')
  // Name, author, description, model and animals, whatever the case. Every word has to be there.
  assert.equal(found({text:' papaya '}),'a')
  assert.equal(found({text:'小明'}),'a')
  assert.equal(found({text:'城市'}),'b')
  assert.equal(found({text:'橡皮鴨'}),'bc')
  assert.equal(found({text:'狐狸'}),'a')
  assert.equal(found({text:'柯基'}),'c')
  assert.equal(found({text:'橡皮鴨 霜莓'}),'c')
  assert.equal(found({text:'沒有這台'}),'')
})
test('the numbers beside the models follow the other filters but not the chosen model',()=>{
  const counts=filter=>Object.fromEntries(modelCounts(cars,{...noFilter,...filter},new Set()))
  assert.deepEqual(counts({}),{motorcycle:1,duck:2})
  assert.deepEqual(counts({model:'duck'}),{motorcycle:1,duck:2})
  // A model that is in the collection stays in the list, so the buttons do not jump about.
  assert.deepEqual(counts({crew:'without'}),{motorcycle:0,duck:1})
})
test('favourite cars are kept in the browser and survive damaged data',t=>{
  const stored=new Map(),before=globalThis.localStorage
  let full=false
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem:key=>stored.get(key)??null,
    setItem(key,value){if(full)throw Error('full');stored.set(key,value)}
  }})
  t.after(()=>Object.defineProperty(globalThis,'localStorage',{configurable:true,value:before}))
  assert.equal(readFavorites().size,0)
  assert.equal(toggleFavorite('a'),true)
  assert.equal(toggleFavorite('b'),true)
  assert.deepEqual([...readFavorites()],['a','b'])
  assert.equal(toggleFavorite('a'),false)
  assert.deepEqual([...readFavorites()],['b'])
  full=true
  assert.throws(()=>toggleFavorite('a'))
  for(const bad of ['{','null','{"a":1}','[1,"b"]']){
    stored.set('auto-crash.favoriteCars',bad)
    assert.deepEqual([...readFavorites()],bad==='[1,"b"]'?['b']:[])
  }
})
