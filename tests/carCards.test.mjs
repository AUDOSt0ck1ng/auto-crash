import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,readFileSync,existsSync,rmdirSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {preview} from 'vite'
import {carCardsPlugin} from '../server/carCards.mjs'
import {installSkin,parseSkinCard} from '../src/garage/skinCard.ts'
import {defaultPaint} from '../src/garage/paint.ts'
import {missingAnimals,nameAnimals,packCar,parseCarCard} from '../src/garage/carCard.ts'

test('v2 vehicle cards persist references and reject mismatched starter skins',async t=>{
  const root=mkdtempSync(join(tmpdir(),'auto-crash-cards-'))
  const server=await preview({configFile:false,plugins:[carCardsPlugin(root)],preview:{host:'127.0.0.1',port:0}})
  t.after(async()=>{await server.close();rmdirSync(root)})
  const url=server.resolvedUrls.local[0]+'api/car-cards'
  const card={version:2,name:'流星',author:'A',description:'測試',model:'duck',skin:{id:'starter-duck'}}
  const post=body=>fetch(url,{method:'POST',body:JSON.stringify(body)})
  assert.equal((await post({...card,skin:{}})).status,400)
  const {id}=await (await post(card)).json()
  const file=join(root,id,'card.json')
  assert.deepEqual(JSON.parse(readFileSync(file,'utf8')),card)
  card.name='月光'
  assert.ok((await fetch(url+'/'+id,{method:'PUT',body:JSON.stringify(card)})).ok)
  assert.deepEqual(await (await fetch(url)).json(),[{id,card}])
  const custom={...card,skin:{id:'sunny',name:'Sunny',revision:2,downloadUrl:'https://raw.githubusercontent.com/demo/skins/main/sunny.json'}}
  const update=body=>fetch(url+'/'+id,{method:'PUT',body:JSON.stringify(body)})
  assert.equal((await update(custom)).status,200)
  assert.deepEqual(await (await fetch(url)).json(),[{id,card:custom}])
  assert.deepEqual(JSON.parse(readFileSync(file,'utf8')),custom)
  assert.equal((await update({...custom,skin:{id:'starter-jeep'}})).status,400)
  assert.equal((await update({...custom,version:1})).status,400)
  assert.ok((await fetch(url+'/'+id,{method:'DELETE'})).ok)
  assert.equal(existsSync(file),false)
})

test('skin cards validate public links, body, zones, revision and original colours',()=>{
  const skin={version:1,revision:1,id:'blue',name:'Blue',body:'duck',model:'duck',
    paintable:['body','rim','bill'],defaults:defaultPaint('duck').colors}
  for(const bad of [{downloadUrl:'https://raw.githubusercontent.com.invalid/demo/skins/main/a.json'},
    {sourceUrl:'javascript:alert(1)'},{body:'unknown'},{model:'unknown'},{revision:0},{paintable:['body','rim']},
    {defaults:{...skin.defaults,body:'red'}}])assert.throws(()=>parseSkinCard({...skin,...bad}))
  assert.equal(parseSkinCard(skin).id,'blue')
})

test('pigeon skin cards retain all nine paint zones independently of the duck',()=>{
  const paintable=['body','head','neck','feathers','stripe','tail','blush','beak','rim']
  const defaults=Object.fromEntries(paintable.map(zone=>[zone,'#abcdef']))
  const card={version:1,revision:1,id:'test-pigeon',name:'Test pigeon',model:'duck',body:'duck',paintable,defaults}
  assert.throws(()=>defaultPaint('duck','pigeon'))
  assert.throws(()=>defaultPaint('duck',card.id))
  installSkin(parseSkinCard(card),false)
  assert.deepEqual(defaultPaint('duck',card.id).colors,card.defaults)
  assert.deepEqual(parseSkinCard(card).paintable,paintable)
  assert.throws(()=>parseSkinCard({...card,paintable:paintable.slice(1)}))
  assert.deepEqual(Object.keys(defaultPaint('duck').colors),['body','rim','bill'])
})

test('a car remembers what its custom animals are called',async t=>{
  const corgi='pet:corgi@1',skin={id:'starter-duck'},seat={position:[0,1,0],scale:1,pose:'seated'}
  const plain={version:2,name:'流星',model:'duck',skin}
  const card={...plain,rider:'fox',seat,passengers:[{rider:corgi,seat}]}
  assert.deepEqual(parseCarCard({...card,animalNames:{[corgi]:'柯基','pet:gone@1':'不在車上',fox:'狐'}}),{...card,animalNames:{[corgi]:'柯基'}})
  assert.equal(Object.hasOwn(parseCarCard({...plain,animalNames:{[corgi]:'柯基'}}),'animalNames'),false)
  for(const name of ['',' ','長'.repeat(41),5])assert.throws(()=>parseCarCard({...card,animalNames:{[corgi]:name}}),/動物名稱/)
  assert.throws(()=>parseCarCard({...card,animalNames:[]}),/動物名稱/)

  const {installAnimal,parseAnimalCard,restoreAnimals}=await import('../src/garage/animalCard.ts')
  assert.deepEqual(nameAnimals(card),card)
  assert.deepEqual(missingAnimals(card),['corgi@1'])
  await installAnimal(parseAnimalCard({version:1,kind:'animal',id:'corgi',revision:1,name:'柯基',glb:'H4sI'}),false)
  const named=nameAnimals(card)
  assert.deepEqual([named.animalNames,missingAnimals(named)],[{[corgi]:'柯基'},[]])
  assert.equal(JSON.stringify(packCar(named)).includes('H4sI'),false)
  // The collection is gone, the name stays.
  t.mock.method(console,'warn',()=>{})
  await restoreAnimals()
  assert.deepEqual(nameAnimals(named),named)
  assert.deepEqual(missingAnimals(named),['柯基'])

  const root=mkdtempSync(join(tmpdir(),'auto-crash-cards-'))
  const server=await preview({configFile:false,plugins:[carCardsPlugin(root)],preview:{host:'127.0.0.1',port:0}})
  t.after(async()=>{await server.close();rmdirSync(root)})
  const url=server.resolvedUrls.local[0]+'api/car-cards'
  const {id}=await (await fetch(url,{method:'POST',body:JSON.stringify(named)})).json()
  assert.deepEqual(await (await fetch(url)).json(),[{id,card:named}])
  assert.ok((await fetch(url+'/'+id,{method:'DELETE'})).ok)
})
