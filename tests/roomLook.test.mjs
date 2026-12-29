import test from 'node:test'
import assert from 'node:assert/strict'
import {installAnimal,parseAnimalCard} from '../src/garage/animalCard.ts'
import {defaultPaint} from '../src/garage/paint.ts'
import {starterId} from '../src/garage/looks.ts'
import {readLook} from '../src/game/lineup.ts'
import {limits,protocolVersion} from '../src/room/protocol.ts'
import {sharedLook} from '../src/room/look.ts'

const seat={position:[0,1,0],scale:1,pose:'seated'},paint=defaultPaint('jeep',starterId('jeep'))
const size=value=>Buffer.byteLength(JSON.stringify(value))
// As heavy as a card can be.
const heavy=i=>{
  const bare=parseAnimalCard({version:1,kind:'animal',id:'pet-'+i,revision:1,name:'重',glb:'A'})
  return parseAnimalCard({...bare,glb:'A'.repeat(80*1024-size(bare)+1)})
}

test('a look brings each of its animals once',async()=>{
  await installAnimal(parseAnimalCard({version:1,kind:'animal',id:'corgi',revision:1,name:'柯基',glb:'H4sI'}),false)
  const rider='pet:corgi@1',two={...paint,rider,passengers:[{rider,seat},{rider:'fox',seat},{rider:'pet:gone@1',seat}]}
  const {look,dropped}=sharedLook(two)
  assert.equal(dropped,undefined)
  assert.deepEqual(look.animals.map(a=>a.id),['corgi'])
  assert.deepEqual(readLook(JSON.parse(JSON.stringify(look)),'jeep').paint,two)
  // Cars without one send what they always did.
  assert.deepEqual(sharedLook(paint),{look:{paint}})
})
test('four of the heaviest fit, and animals go before the look does',async()=>{
  const cards=[0,1,2,3].map(heavy)
  assert.ok(cards.every(card=>size(card)===80*1024))
  for(const card of cards)await installAnimal(card,false)
  const [rider,...others]=cards.map(card=>`pet:${card.id}@1`),full={...paint,rider,passengers:others.map(rider=>({rider,seat}))}
  const skin={note:'x'.repeat(16*1024)}
  const {look,dropped}=sharedLook(full,skin)
  assert.equal(dropped,undefined)
  assert.equal(look.animals.length,4)
  assert.ok(size(look)<limits.look)
  assert.deepEqual(sharedLook(full,skin,20*1024),{look:{paint:full,card:skin},dropped:'animals'})
  assert.deepEqual(sharedLook(full,skin,1024),{dropped:'look'})
  assert.deepEqual(sharedLook(paint,skin,1024),{dropped:'look'})
})
test('older pages, which drop animals or driving strategies, are told to reload',()=>assert.equal(protocolVersion,4))
