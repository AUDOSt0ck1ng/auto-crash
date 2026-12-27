import test from 'node:test'
import assert from 'node:assert/strict'
import {animalPost,readAnimalPost} from '../src/garage/animalPost.ts'
import {readPost,thumbnail} from '../src/garage/post.ts'
import {animal} from './animalFixture.mjs'

test('a published animal survives copying and keeps its thumbnail',async()=>{
  const card=await animal({name:'test',description:'@test',sway:true})
  const image='data:image/webp;base64,AAAA'
  const post=animalPost(card,image)
  assert.equal(thumbnail(post),image)
  assert.deepEqual(readAnimalPost(post.replaceAll('\n','\r\n')),card)
})
test('large animal posts fit in one discussion without raising the car limit',async()=>{
  const card={...await animal(),glb:Buffer.alloc(60500,255).toString('base64')}
  const post=animalPost(card,'data:image/webp;base64,'+'A'.repeat(14000))
  assert.ok(post.length<=64000)
  assert.deepEqual(readAnimalPost(post),card)
  assert.throws(()=>readPost(post))
  assert.throws(()=>readAnimalPost(post.replace(card.name,'x'.repeat(82000))))
})
