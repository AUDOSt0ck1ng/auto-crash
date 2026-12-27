import test from 'node:test'
import assert from 'node:assert/strict'
import {gzipSync} from 'node:zlib'
import {riders} from '../src/garage/riders.ts'
import {checkAnimal,openAnimal} from '../src/garage/animalModel.ts'
import {animal,editGlb,petBytes} from './animalFixture.mjs'

const rejects=(change,why)=>assert.throws(()=>checkAnimal(editGlb(petBytes(),change)),why)
const body=j=>j.nodes.find(n=>n.name==='body')

test('one embedded static PNG is allowed alongside the palette',()=>{
  const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64')
  const bytes=editGlb(petBytes(),j=>{
    j.images.push({mimeType:'image/png',bufferView:j.bufferViews.length})
    j.bufferViews.push({buffer:0,byteOffset:j.buffers[0].byteLength,byteLength:png.length})
    j.buffers[0].byteLength+=png.length
  })
  const file=Buffer.concat([bytes,png])
  file.writeUInt32LE(file.length,8)
  const lengthAt=20+file.readUInt32LE(12)
  file.writeUInt32LE(file.readUInt32LE(lengthAt)+png.length,lengthAt)
  checkAnimal(file)
  for(const change of [
    j=>{j.images[1].uri='https://example.com/face.png'},
    j=>{j.images.push(j.images[1])},
    j=>{j.bufferViews.at(-1).byteLength--},
    j=>{j.images[1].mimeType='image/svg+xml'}
  ])assert.throws(()=>checkAnimal(editGlb(file,change)),/貼圖/)
  file.writeUInt32BE(513,bytes.length+16)
  assert.throws(()=>checkAnimal(file),/貼圖/)
})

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
test('only the one scene that is checked is in the file',()=>{
  // The loader builds every scene, and room for an accessor without data is made whatever its count.
  rejects(j=>{
    j.accessors.push({componentType:5126,type:'VEC3',count:1e9})
    j.meshes.push({primitives:[{attributes:{POSITION:j.accessors.length-1}}]})
    j.scenes.push({nodes:[j.nodes.push({mesh:j.meshes.length-1})-1]})
  },/節點/)
})
test('the size on the car is the size that is checked',()=>{
  // The seat replaces what the root does to the model.
  for(const change of [{scale:[.001,.001,.001]},{translation:[0,1,0]},{rotation:[0,1,0,0]},{matrix:[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]}])
    rejects(j=>{Object.assign(j.nodes[0],change)},/根節點/)
  // Animals sit on their body and swing around their tail, so neither may be anchored far away.
  rejects(j=>{
    const far=j.nodes.push({name:'tail',translation:[0,0,900]})-1
    j.nodes[0].children.push(far)
  },/範圍/)
})
test('a model has a body, a sane size and data that is really there',()=>{
  rejects(j=>{body(j).name='torso'},/body/)
  rejects(j=>{body(j).scale=[9,9,9]},/範圍/)
  rejects(j=>{body(j).translation=[0,1e9,0]},/範圍/)
  rejects(j=>{delete body(j).translation;body(j).matrix=[9,0,0,0,0,9,0,0,0,0,9,0,0,0,0,1]},/範圍/)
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
test('many tiny pieces are refused, each costs a draw call',()=>{
  rejects(j=>{
    const {attributes}=j.meshes[0].primitives[0],small=j.accessors.push({...j.accessors[attributes.POSITION],count:3})-1
    for(let i=0;i<40;i++)j.meshes[0].primitives.push({attributes:{POSITION:small}})
  },/32 個零件/)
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
