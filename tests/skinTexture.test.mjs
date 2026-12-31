import {test} from 'node:test'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import {encodeTexture} from '../tools/skinTexture.mjs'
import {parseSkinCard,installSkin,maxSkinBytes} from '../src/garage/skinCard.ts'
import {maxCarBytes,packCar,unpackCar} from '../src/garage/carCard.ts'
import {inspectSkin} from '../src/garage/inspectSkin.ts'
import {buildShell} from '../src/rendering/vehicles/inflatableShell.ts'

const texture={width:2,height:2,palette:['#ff0000','#00ff00',...Array(14).fill('#000000')],pixels:'ARA='}
const panel={at:[0,0,0],rotate:[0,0,0],mirror:true,texture:0,
  rings:[[-1,0,0,0,'body'],[0,0,.4,.5,'rim'],[1,0,0,0,'body']]}
const raw={id:'woven',name:'Woven',model:'standard',body:'standard',revision:1,version:1,
  defaults:{body:'#ffffff',rim:'#abcdef'},paintable:['body','rim'],textures:[texture],shell:[panel]}

test('indexed image survives inspection, sharing, and reimport above the old card limit',async()=>{
  const png=await sharp({create:{width:192,height:200,channels:3,background:'#cc8844'}}).png().toBuffer()
  const large=await encodeTexture(png)
  const json=JSON.stringify({...raw,textures:[large],shell:[{...panel,partId:'a'},{ref:'a',at:[1,0,0]}]})
  const {card}=inspectSkin(json)
  assert.equal(card.shell[1].texture,0)
  assert.ok(Buffer.byteLength(json)>24*1024&&Buffer.byteLength(json)<maxSkinBytes)
  await installSkin(card,false)
  const packed=JSON.stringify(packCar({version:2,name:'Test',model:card.model,skin:{id:card.id,revision:1}}))
  assert.ok(Buffer.byteLength(packed)<maxCarBytes)
  assert.deepEqual(unpackCar(JSON.parse(packed)).skin,card)
})

test('invalid texture dimensions, pixels, references and expanded size are rejected',()=>{
  for(const bad of [{width:3},{height:257},{width:0},{palette:['#ff0000']},{pixels:'AA=='},{pixels:'!!!!'}])
    assert.throws(()=>parseSkinCard({...raw,textures:[{...texture,...bad}]}),/貼圖/)
  for(const index of [-1,1,.5,'0',undefined])
    assert.throws(()=>parseSkinCard({...raw,shell:[{...panel,texture:index}]}),/貼圖/)
  assert.throws(()=>parseSkinCard({...raw,textures:undefined}),/貼圖/)
  const big={...texture,width:256,height:256,pixels:Buffer.alloc(32768).toString('base64')}
  assert.throws(()=>parseSkinCard({...raw,textures:[big,big],shell:[panel,{...panel,texture:1}]}),/48 KiB/)
})

test('UVs cover every vertex across repaints, mirrored shells and moving wheels',()=>{
  const plain={...panel,texture:undefined}
  const skin=parseSkinCard({...raw,shell:[plain,panel,{...panel,motion:{kind:'wheel',radius:.5}}]})
  const car=buildShell(skin.shell,skin.textures)
  assert.equal(car.mesh.material.map,null)
  const maps=new Set()
  for(const body of ['#ff0000','#00ff00']){
    car.repaint({...skin.defaults,body})
    for(const mesh of car.mesh.children){
      const {position,uv}=mesh.geometry.attributes
      assert.equal(uv.itemSize,2)
      assert.equal(uv.count,position.count)
      assert.equal(uv.getY(32)-uv.getY(0),1)
      assert.ok(uv.array.every(Number.isFinite))
      const map=mesh.material.map
      maps.add(map)
      assert.deepEqual([...map.image.data.slice(0,8)],[255,0,0,255,0,255,0,255])
    }
  }
  assert.equal(maps.size,1)
  let released=0
  for(const map of maps)map.addEventListener('dispose',()=>released++)
  car.dispose()
  car.dispose()
  assert.equal(released,1)
})
