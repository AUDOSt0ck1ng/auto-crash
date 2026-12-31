import test from 'node:test'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import {encodePet} from '../tools/pets/petParts.mjs'
import {humanoidParts} from '../tools/pets/humanoidParts.mjs'
import {openAnimal,packAnimal} from '../src/garage/animalModel.ts'

for(const outfit of ['hoodie','penguin'])test('printed face survives packing a '+outfit,async()=>{
  const png=await sharp({create:{width:32,height:32,channels:3,background:'#fedcba'}}).png().toBuffer()
  const glb=encodePet('sample',humanoidParts(png,{outfit,color:'mist'}))
  const card=await packAnimal(glb,{id:'sample',revision:1,name:'sample',author:'',description:''})
  const bytes=Buffer.from(await openAnimal(card))
  assert.deepEqual(bytes,glb)
  const end=20+bytes.readUInt32LE(12)
  const model=JSON.parse(bytes.subarray(20,end))
  const print=model.nodes.find(n=>n.name==='print')
  const material=model.meshes[print.mesh].primitives[0].material
  const index=model.materials[material].pbrMetallicRoughness.baseColorTexture.index
  const image=model.images[model.textures[index].source]
  const view=model.bufferViews[image.bufferView],start=end+8+view.byteOffset
  assert.deepEqual(bytes.subarray(start,start+view.byteLength),png)
})
