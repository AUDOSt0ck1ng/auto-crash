import {test,after} from 'node:test'
import assert from 'node:assert/strict'
import {createServer} from 'vite'
import * as T from 'three'
import {animal,editGlb,petBytes} from './animalFixture.mjs'
import {packAnimal} from '../src/garage/animalModel.ts'

const server=await createServer({configFile:false,server:{middlewareMode:true},appType:'custom',logLevel:'error'})
after(()=>server.close())
const {setRiderSway}=await server.ssrLoadModule('/src/garage/riderSway.ts')
const {crew,animalModel}=await server.ssrLoadModule('/src/rendering/vehicles/rider.ts')
// Node has no pictures, and no server for the built-in animals.
const pictures=[]
T.ImageLoader.prototype.load=(url,done)=>{pictures.push(url);done({width:1,height:1})}
globalThis.self=globalThis
globalThis.Request=class{}
globalThis.ProgressEvent=class{}
globalThis.fetch=async()=>new Response(petBytes('fox'))
const settled=()=>new Promise(resolve=>setTimeout(resolve,150))
const seat={position:[0,1,0],scale:1,pose:'seated'},rider='pet:corgi@1'
const names=group=>group.children.map(root=>root.children[0].name.replace(/_\d+$/,''))

test('an animal card sits in the car with the palette of the game',async()=>{
  const parent=new T.Group(),riders=crew(parent),card=await animal()
  riders.set([{rider,seat,animal:card}])
  await settled()
  assert.deepEqual(names(parent),['animal-shiba'])
  assert.ok(parent.getObjectByName('body')&&parent.getObjectByName('tail'))
  assert.ok(pictures.length&&pictures.every(url=>url==='/pets/Textures/colormap.png'),String(pictures))
  riders.move(1,0,0,true,1)
  assert.ok(parent.getObjectByName('body').rotation.z===0)
})
test('only a card that says so rocks from side to side',async()=>{
  const parent=new T.Group(),riders=crew(parent)
  riders.set([{rider,seat,animal:await animal({sway:true})}])
  await settled()
  riders.move(1,0,0,true,1)
  assert.notEqual(parent.getObjectByName('body').rotation.z,0)
})
test('toggle sway on a mounted rider and respect reduced motion',async()=>{
  const parent=new T.Group(),riders=crew(parent)
  const id='pet:toggle@1'
  riders.set([{rider:id,seat,animal:await animal({id:'toggle',sway:true})}])
  await settled()
  const body=parent.getObjectByName('body')
  setRiderSway(id,false)
  riders.move(1,0,0,true,1)
  assert.equal(body.rotation.z,0)
  setRiderSway(id,true)
  riders.move(1,0,0,true,1)
  assert.notEqual(body.rotation.z,0)
  riders.move(1,0,0,true)
  assert.equal(body.rotation.z,0)
})
test('the last choice wins, however the models arrive',async()=>{
  const parent=new T.Group(),riders=crew(parent),card=await animal(),cat=await animal({id:'cat'},'cat')
  riders.set([{rider,seat,animal:card}])
  riders.set([{rider:'pet:cat@1',seat,animal:cat}])
  await settled()
  assert.deepEqual(names(parent),['animal-cat'])
  riders.set([{rider,seat,animal:await animal({name:'新'},'bee')}])
  riders.set([])
  await settled()
  assert.equal(parent.children.length,0)
})
test('the same ID with another model is another animal',async()=>{
  const parent=new T.Group(),riders=crew(parent)
  riders.set([{rider,seat,animal:await animal()}])
  await settled()
  riders.set([{rider,seat,animal:await animal({},'cat')}])
  await settled()
  assert.deepEqual(names(parent),['animal-cat'])
})
test('a missing or damaged animal leaves its seat empty and the others in theirs',async t=>{
  t.mock.method(console,'warn',()=>{})
  const parent=new T.Group(),riders=crew(parent),card=await animal()
  riders.set([{rider,seat},{rider:'fox',seat},{rider:'pet:bad@1',seat,animal:{...card,glb:'AAAA'}}])
  await settled()
  assert.deepEqual(names(parent),['animal-fox'])
  riders.move(1,0,0,true,1)
  // The animal is imported while the car is on show.
  riders.set([{rider,seat,animal:card},{rider:'fox',seat}])
  await settled()
  assert.deepEqual(names(parent).sort(),['animal-fox','animal-shiba'])
})
const variant=(card,i)=>packAnimal(editGlb(petBytes(),j=>{j.asset.generator='v'+i}),card)
const freed=model=>{
  const gone=new Set()
  model.traverse(o=>o.isMesh&&[o.geometry,o.material,o.material.map].forEach(part=>part.addEventListener('dispose',()=>gone.add(part))))
  return gone
}
test('all animals share one palette on the graphics card',async()=>{
  const card=await animal(),maps=new Set()
  for(let i=0;i<3;i++)(await animalModel(await variant(card,'p'+i))).traverse(o=>o.isMesh&&maps.add(o.material.map.source))
  assert.equal(maps.size,1)
})
test('animals on show are kept, and freed once they are gone',async()=>{
  const riders=Array.from({length:8},()=>crew(new T.Group())),card=await animal(),cards=[]
  // More different ones at once than are remembered.
  for(let i=0;i<32;i++)cards.push(await variant(card,'s'+i))
  riders.forEach((car,i)=>car.set(cards.slice(i*4,i*4+4).map(animal=>({rider,seat,animal}))))
  await settled()
  const first=await animalModel(cards[0]),gone=freed(first)
  for(let i=0;i<30;i++)await animalModel(await variant(card,'t'+i))
  assert.equal(gone.size,0)
  assert.equal(await animalModel(cards[0]),first)
  for(const car of riders)car.set([])
  for(let i=0;i<30;i++)await animalModel(await variant(card,'u'+i))
  const parts=new Set()
  first.traverse(o=>o.isMesh&&[o.geometry,o.material,o.material.map].forEach(part=>parts.add(part)))
  assert.deepEqual(gone,parts)
})
test('models of strangers do not pile up',async()=>{
  const first=await variant(await animal(),'first'),model=await animalModel(first)
  let freed=0
  model.traverse(o=>o.isMesh&&o.geometry.addEventListener('dispose',()=>freed++))
  for(let i=0;i<24;i++)await animalModel(await packAnimal(editGlb(petBytes(),j=>{j.asset.generator='n'+i}),first))
  assert.ok(freed>0)
  assert.notEqual(await animalModel(first),model)
})
