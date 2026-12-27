import test from 'node:test'
import assert from 'node:assert/strict'
import {gzipSync} from 'node:zlib'
import {riders} from '../src/garage/riders.ts'
import {checkAnimal,openAnimal} from '../src/garage/animalModel.ts'
import {animal,editGlb,petBytes} from './animalFixture.mjs'

const rejects=(change,why)=>assert.throws(()=>checkAnimal(editGlb(petBytes(),change)),why)
const body=j=>j.nodes.find(n=>n.name==='body')

test('every built-in animal fits the rules and one card',async()=>{
  assert.equal(Object.keys(riders).length,48)
  for(const id of Object.keys(riders)){
    const card=await animal({id},id)
    assert.deepEqual(Buffer.from(await openAnimal(card)),Buffer.from(petBytes(id)),id)
  }
})
test('a model can neither reach the network nor hang the game',()=>{
  rejects(j=>{j.images[0].uri='https://example.com/a.png'},/貼圖/)
  rejects(j=>{j.images[0].uri='../../x.png'},/貼圖/)
  rejects(j=>{j.images=[{bufferView:0,mimeType:'image/png'}]},/貼圖/)
  rejects(j=>{j.images.push(j.images[0])},/貼圖/)
  rejects(j=>{j.buffers[0].uri='https://example.com/a.bin'},/內嵌/)
  rejects(j=>{j.buffers.push({byteLength:4,uri:'data:,x'})},/內嵌/)
  rejects(j=>{j.extensionsUsed=['KHR_draco_mesh_compression']},/擴充/)
  rejects(j=>{j.extensionsRequired=['EXT_x']},/擴充/)
  rejects(j=>{j.meshes[0].primitives[0].extensions={KHR_draco_mesh_compression:{}}},/擴充/)
  rejects(j=>{body(j).children.push(0)},/節點/)
  rejects(j=>{body(j).children.push(999)},/節點/)
  rejects(j=>{j.scenes[0].nodes.push(1)},/節點/)
  rejects(j=>{for(let i=0;i<30;i++)body(j).children.push(j.nodes.push({name:'x'+i})-1)},/節點/)
  rejects(j=>{j.animations=[{}]},/動畫/)
  rejects(j=>{j.skins=[{}]},/骨架/)
  rejects(j=>{j.cameras=[{}]},/相機/)
  rejects(j=>{j.accessors[0].sparse={}},/sparse/)
})
test('a model has a body, a sane size and data that is really there',()=>{
  rejects(j=>{body(j).name='torso'},/body/)
  rejects(j=>{j.nodes[0].scale=[9,9,9]},/範圍/)
  rejects(j=>{j.nodes[0].translation=[0,1e9,0]},/範圍/)
  rejects(j=>{j.nodes[0].matrix=[9,0,0,0,0,9,0,0,0,0,9,0,0,0,0,1]},/範圍/)
  rejects(j=>{j.accessors[0].count=1e9},/資料/)
  rejects(j=>{j.bufferViews[0].byteLength=1e9},/資料/)
  rejects(j=>{j.accessors[0].bufferView=999},/資料/)
  rejects(j=>{j.meshes[0].primitives[0].mode=0},/三角/)
  rejects(j=>{delete j.meshes},/資料|模型/)
  for(const bytes of [new Uint8Array(),petBytes().slice(0,500),new Uint8Array(100)])assert.throws(()=>checkAnimal(bytes),/GLB/)
})
test('what is drawn counts, however few meshes there are',()=>{
  rejects(j=>{
    const {mesh}=body(j)
    for(let i=0;i<12;i++)body(j).children.push(j.nodes.push({name:'x'+i,mesh})-1)
  },/太複雜/)
})
test('an index past the last vertex is refused',()=>{
  const bytes=petBytes(),file=Buffer.from(bytes),length=file.readUInt32LE(12),j=JSON.parse(file.subarray(20,20+length))
  const accessor=j.accessors[j.meshes[0].primitives[0].indices]
  assert.equal(accessor.componentType,5123)
  file.writeUInt16LE(65535,28+length+j.bufferViews[accessor.bufferView].byteOffset+(accessor.byteOffset??0))
  assert.throws(()=>checkAnimal(new Uint8Array(file)),/資料/)
})
test('a vertex the file lies about is found',()=>{
  const file=Buffer.from(petBytes()),length=file.readUInt32LE(12),j=JSON.parse(file.subarray(20,20+length))
  const accessor=j.accessors[j.meshes[body(j).mesh].primitives[0].attributes.POSITION],at=28+length+j.bufferViews[accessor.bufferView].byteOffset+(accessor.byteOffset??0)
  for(const value of [50,NaN,Infinity]){
    file.writeFloatLE(value,at)
    assert.throws(()=>checkAnimal(new Uint8Array(file)),/範圍/)
  }
})
test('unpacking stops at 256 KB',async()=>{
  const card=await animal()
  await assert.rejects(openAnimal({...card,glb:gzipSync(Buffer.alloc(40*1024*1024)).toString('base64')}),/256 KB/)
  await assert.rejects(openAnimal({...card,glb:'AAAA'}),/壓縮/)
  await assert.rejects(openAnimal({...card,glb:card.glb.slice(0,400)}),/壓縮/)
})
