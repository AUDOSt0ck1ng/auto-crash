import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {riders,ridersOf} from '../src/garage/riders.ts'
import {modelLooks} from '../src/garage/looks.ts'
import {parseSkinCard,installSkin} from '../src/garage/skinCard.ts'
import {parseCarCard,carPaint,packCar,unpackCar} from '../src/garage/carCard.ts'
import {defaultPaint,parsePaint} from '../src/garage/paint.ts'

const base={...modelLooks.agile,model:'agile',id:'test-seat',version:1,revision:1,name:'座位'}
const seat={position:[0,1.2,-.3],pose:'motorcycle',scale:1}

test('driver seat belongs to the skin, animal belongs to the car and replay',()=>{
  const skin=parseSkinCard({...base,rider:seat})
  installSkin(skin,false)
  const plain=parseCarCard({version:2,model:'agile',name:'空車',skin})
  const fox=parseCarCard({...plain,rider:'fox'})
  assert.deepEqual(unpackCar(JSON.parse(JSON.stringify(packCar(fox)))),{skin,card:fox})
  assert.deepEqual(packCar(plain).skin.rider,seat)
  assert.equal(Object.hasOwn(carPaint(plain),'rider'),false)
  assert.deepEqual(parsePaint(carPaint(fox)),{...carPaint(plain),rider:'fox'})
  assert.equal(Object.hasOwn(parseSkinCard(base),'rider'),false)
})

test('seat values are bounded and animal IDs cannot supply asset URLs',()=>{
  for(const value of [null,{scale:0},{position:[0,5,0]},{position:[1,2]},{pose:'jump'},{scale:Infinity},{scale:4.1},{facing:'left'}]){
    assert.throws(()=>parseSkinCard({...base,rider:value&&{...seat,...value}}))
  }
  for(const rider of ['../kit','constructor','__proto__',{},null]){
    assert.throws(()=>parseCarCard({version:2,model:'agile',name:'車',skin:base,rider}),/駕駛/)
  }
})

test('a seat can face backwards and hold an animal as wide as a truck bed',()=>{
  const wide={...seat,scale:3.1,facing:'back'}
  assert.deepEqual(parseSkinCard({...base,rider:wide}).rider,wide)
  assert.equal(Object.hasOwn(parseSkinCard({...base,rider:seat}).rider,'facing'),false)
})

test('a car can move its seat without changing the skin',()=>{
  const skin=parseSkinCard({...base,id:'own-seat',rider:seat})
  installSkin(skin,false)
  const own={position:[0,1.4,-1],scale:2.5,pose:'seated',facing:'back'}
  const card=parseCarCard({version:2,model:'agile',name:'大狐狸',skin,rider:'fox',seat:own})
  assert.deepEqual(card.seat,own)
  assert.deepEqual(carPaint(card).seat,own)
  assert.deepEqual(parsePaint(carPaint(card)),carPaint(card))
  const {card:back,skin:shared}=unpackCar(JSON.parse(JSON.stringify(packCar(card))))
  assert.deepEqual([back.seat,shared.rider],[own,seat])
  // Nobody sits in an empty car, so it keeps no seat.
  assert.equal(Object.hasOwn(parseCarCard({...card,rider:undefined}),'seat'),false)
  assert.throws(()=>parseCarCard({...card,seat:{...own,scale:9}}),/駕駛座/)
  assert.throws(()=>parsePaint({...carPaint(card),seat:{...own,facing:'up'}}),/駕駛座/)
})

test('a car carries up to four animals, each in a seat of its own',()=>{
  const skin=parseSkinCard({...base,id:'crew-seat',rider:seat})
  installSkin(skin,false)
  const passenger=rider=>({rider,seat:{position:[0,2,-1],scale:1,pose:'seated'}})
  const passengers=['cat','fox','fox'].map(passenger)
  const card=parseCarCard({version:2,model:'agile',name:'滿座',skin,rider:'shiba',passengers})
  assert.deepEqual(card.passengers,passengers)
  assert.deepEqual(parsePaint(carPaint(card)),carPaint(card))
  assert.deepEqual(carPaint(card).passengers,passengers)
  assert.deepEqual(unpackCar(JSON.parse(JSON.stringify(packCar(card)))).card,card)
  for(const bad of [[],[...passengers,passenger('cat')],[{rider:'cat'}],[{seat}],[null],'cat',[passenger('../kit')]]){
    assert.throws(()=>parseCarCard({...card,passengers:bad}))
  }
})

test('each selectable pet ships with a body and a local palette',()=>{
  for(const id of Object.keys(riders)){
    const bytes=readFileSync(new URL('../public/pets/'+id+'.glb',import.meta.url))
    const data=JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)))
    assert.ok(data.nodes.some(n=>n.name==='body'),id)
    assert.equal(data.images[0].uri,'Textures/colormap.png')
    assert.equal(bytes.readUInt32LE(8),bytes.length)
  }
})

test('a car keeps a custom animal this browser does not have',()=>{
  const card=parseCarCard({version:2,model:'agile',name:'車',skin:{id:'starter-agile'},rider:'pet:corgi@1',passengers:[{rider:'pet:cat-2@12',seat}]})
  assert.deepEqual(ridersOf(card),['pet:corgi@1','pet:cat-2@12'])
  assert.deepEqual(ridersOf({}),[])
  assert.equal(parsePaint({...defaultPaint('agile'),rider:'pet:corgi@1'}).rider,'pet:corgi@1')
  for(const rider of ['pet:','pet:corgi','pet:corgi@0','pet:corgi@01','pet:Corgi@1','pet:../x@1','pet:corgi@1/x','pet:corgi@1\n','pet:corgi@99999999999999999999'])
    assert.throws(()=>parseCarCard({...card,rider}),/駕駛/)
})
