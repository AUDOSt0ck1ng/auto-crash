import {beforeEach,test} from 'node:test'
import assert from 'node:assert/strict'
import {IDBFactory,IDBObjectStore} from 'fake-indexeddb'
import {animals,animalThumbOf,damagedAnimals,findAnimal,hasRider,installAnimal,keepThumb,knownName,parseAnimalCard,restoreAnimals,riderName,uninstallAnimal} from '../src/garage/animalCard.ts'

const card=(fields={})=>parseAnimalCard({version:1,kind:'animal',id:'corgi',revision:1,name:'柯基',glb:'H4sI',...fields})
const corgi='pet:corgi@1'
beforeEach(async()=>{
  globalThis.indexedDB=new IDBFactory()
  await restoreAnimals()
})
// Another tab, or a damaged record.
async function write(record){
  const request=globalThis.indexedDB.open('auto-crash-animals')
  const db=await new Promise(resolve=>{request.onsuccess=()=>resolve(request.result)})
  const tx=db.transaction('animals','readwrite')
  tx.objectStore('animals').put(record)
  await new Promise(resolve=>{tx.oncomplete=resolve})
  db.close()
}

test('imports survive reopening',async()=>{
  assert.equal(await installAnimal(card()),'added')
  await keepThumb(corgi,'data:image/webp;base64,AA==')
  await restoreAnimals()
  assert.deepEqual(findAnimal(corgi),card())
  assert.equal(animalThumbOf(corgi),'data:image/webp;base64,AA==')
  assert.ok(hasRider(corgi)&&hasRider('fox')&&!hasRider('pet:corgi@2'))
  await uninstallAnimal(corgi)
  assert.equal(animalThumbOf(corgi),undefined)
  await restoreAnimals()
  assert.deepEqual(animals(),[])
})
test('the same animal twice is one, a different one with its ID is refused',async()=>{
  await installAnimal(card())
  assert.equal(await installAnimal(card()),'owned')
  await assert.rejects(installAnimal(card({name:'新的',glb:'H4sJ'})),/ID「corgi」已被你收藏的另一隻動物「柯基」使用，請更換動物卡的 ID 再匯入/)
  assert.deepEqual(animals(),[card()])
  assert.equal(await installAnimal(card({revision:2})),'added')
  assert.equal(animals().length,2)
})
test('another tab got there first',async()=>{
  await write({key:corgi,card:card(),thumb:'data:image/webp;base64,AA=='})
  assert.equal(await installAnimal(card()),'owned')
  assert.deepEqual(findAnimal(corgi),card())
  assert.equal(animalThumbOf(corgi),'data:image/webp;base64,AA==')
  await write({key:'pet:cat@1',card:card({id:'cat'})})
  await assert.rejects(installAnimal(card({id:'cat',glb:'H4sJ'})),/ID「cat」.*「柯基」.*請更換/)
  assert.equal(findAnimal('pet:cat@1'),undefined)
})
test('nothing is collected when saving fails',async t=>{
  t.mock.method(IDBObjectStore.prototype,'put',()=>{throw new DOMException('full','QuotaExceededError')})
  await assert.rejects(installAnimal(card()),/沒有收藏成功/)
  assert.equal(findAnimal(corgi),undefined)
})
test('one broken record hides nothing else',async()=>{
  await write({key:'pet:bad@1',card:{version:9}})
  await write({key:'pet:other@1',card:card()})
  await write({key:'pet:cat@1',card:card({id:'cat'})})
  await restoreAnimals()
  assert.deepEqual(animals().map(a=>a.id),['cat'])
})
test('a damaged animal can be deleted, or replaced by importing it again',async()=>{
  const bad='pet:bad@1',broken={...card(),name:'壞掉的',glb:5}
  await write({key:corgi,card:broken})
  await write({key:bad,card:{version:9}})
  await restoreAnimals()
  assert.deepEqual(animals(),[])
  assert.deepEqual([...damagedAnimals()].sort(),[bad,corgi])
  assert.deepEqual([riderName(corgi),riderName(bad),hasRider(corgi)],['壞掉的','bad@1',false])
  await uninstallAnimal(bad)
  assert.equal(await installAnimal(card({glb:'H4sJ'})),'added')
  assert.deepEqual(damagedAnimals(),[])
  await restoreAnimals()
  assert.deepEqual([animals(),damagedAnimals()],[[card({glb:'H4sJ'})],[]])
  // One that can be read is still never replaced.
  await assert.rejects(installAnimal(card()),/請更換動物卡的 ID/)
})
test('a browser without storage still starts',async t=>{
  t.mock.method(console,'warn',()=>{})
  globalThis.indexedDB={open(){throw new Error('blocked')}}
  await restoreAnimals()
  assert.deepEqual(animals(),[])
  await assert.rejects(installAnimal(card()),/沒有收藏成功/)
  assert.equal(findAnimal(corgi),undefined)
})
test('an animal is called by its own name, the one its car remembers, or its ID',async()=>{
  assert.equal(riderName('fox'),'狐狸')
  assert.equal(riderName(corgi),'corgi@1')
  assert.equal(riderName(corgi,{[corgi]:'小短腿'}),'小短腿')
  await installAnimal(card())
  assert.equal(riderName(corgi,{[corgi]:'小短腿'}),'柯基')
  await installAnimal(card({revision:2}))
  assert.equal(riderName('pet:corgi@2'),'柯基（第 2 版）')
})
test('an animal just deleted is still called by its name',async()=>{
  await installAnimal(card())
  await uninstallAnimal(corgi)
  assert.equal(riderName(corgi),'柯基')
  assert.equal(knownName(corgi),'柯基')
  assert.equal(knownName('pet:cat@1'),undefined)
})
