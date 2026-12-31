import {test,after} from 'node:test'
import assert from 'node:assert/strict'
import {createServer} from 'vite'
import * as T from 'three'
import {sharedAsset,visualSlot} from '../src/rendering/vehicles/vehicleVisual.ts'

const server=await createServer({configFile:false,server:{middlewareMode:true,hmr:false,watch:null},optimizeDeps:{noDiscovery:true}})
after(()=>server.close())
const {bodyFactory,duckAsset}=await server.ssrLoadModule('/src/rendering/vehicles/bodyFactory.ts')
const {growthShell}=await server.ssrLoadModule('/src/garage/looks.ts')
const red={body:'#ff0000',frame:'#000000',roof:'#000000',stripe:'#ffffff'}
const blue={...red,body:'#0000ff'}

test('stock creation is lazy, per car, and never disposes shared jeep geometry',()=>{
  let created=0,released=0
  function makeSpare(){
    created++
    return {dispose(){released++}}
  }
  const a=bodyFactory(red.body,0,0,makeSpare),b=bodyFactory(blue.body,1,0,makeSpare)
  assert.equal(a.select('standard'),a.select('standard'))
  assert.equal(a.select('jeep',growthShell),a.select('growth'))
  assert.equal(created,0)
  const one=a.select('jeep'),two=b.select('jeep')
  assert.equal(one,a.select('jeep'))
  assert.equal(created,2)
  const x=one.root.children[0],y=two.root.children[0]
  assert.equal(x.geometry,y.geometry)
  assert.notEqual(x.material,y.material)
  x.geometry.addEventListener('dispose',()=>assert.fail('shared geometry released'))
  a.dispose()
  a.dispose()
  assert.equal(released,1)
  two.dress(undefined,blue)
  b.dispose()
  assert.equal(released,2)
})

test('road cars of one model share an underside that outlives each car',()=>{
  const a=bodyFactory(red.body,0,0,()=>assert.fail()),b=bodyFactory(blue.body,1,0,()=>assert.fail())
  for(const model of ['standard','agile']){
    const [x,y]=[a,b].map(factory=>factory.select(model).root.children.at(-1))
    assert.equal(x.geometry,y.geometry)
    assert.equal(x.material,y.material)
    for(const resource of [x.geometry,x.material])resource.addEventListener('dispose',()=>assert.fail('shared underside released'))
  }
  a.dispose()
  b.dispose()
})

test('JSON and replacement shells reuse a mount and release it when switching to stock',()=>{
  const factory=bodyFactory(red.body,0,0,()=>assert.fail())
  const mount=visualSlot(),shell=factory.select('growth')
  const bounds=mount(shell,growthShell,red)
  assert.ok(!bounds.isEmpty())
  const root=shell.root
  new T.Group().add(root)
  mount(factory.select('agile',growthShell),growthShell,blue)
  assert.equal(root,shell.root)
  mount(factory.select('standard'),undefined,red)
  assert.equal(root.parent,null)
  assert.equal(shell.root,undefined)
  factory.dispose()
})

test('a late GLB cannot remount an old duck and uses the latest paint on another car',async t=>{
  const request=Promise.withResolvers()
  let count=0
  const asset=sharedAsset(()=>{count++;return request.promise})
  t.mock.method(duckAsset,'load',asset.load)
  t.mock.getter(duckAsset,'current',()=>asset.current)
  const a=bodyFactory(red.body,0,0,()=>assert.fail()),b=bodyFactory(blue.body,1,0,()=>assert.fail())
  const first=a.select('duck'),second=b.select('duck')
  const mount=visualSlot()
  mount(first,growthShell,red)
  assert.equal(count,0)
  mount(first,undefined,red)
  second.dress(undefined,red)
  second.dress(undefined,blue)
  assert.equal(count,1)
  mount(a.select('standard'),undefined,red)
  const template=new T.Group()
  const mesh=new T.Mesh(new T.BoxGeometry(),new T.MeshLambertMaterial({name:'Body'}))
  mesh.name='stock'
  template.add(mesh)
  request.resolve(template)
  await asset.load()
  assert.equal(first.root.getObjectByName('stock'),undefined)
  const clone=second.root.getObjectByName('stock')
  assert.equal(clone.material.color.getHexString(),'0000ff')
  assert.equal(clone.geometry,mesh.geometry)
  mount(first,undefined,red)
  assert.equal(first.root.getObjectByName('stock').material.color.getHexString(),'ff0000')
  a.dispose()
  b.dispose()
})

test('a failed load is retryable',async()=>{
  let count=0
  const asset=sharedAsset(async()=>{
    if(!count++)throw new Error('offline')
    return 'ready'
  })
  await assert.rejects(asset.load(),/offline/)
  assert.equal(await asset.load(),'ready')
  assert.equal(asset.current,'ready')
})

test('an embedded duck loads alongside its shell, leaks and resets on switching skins',async t=>{
  const template=new T.Group()
  template.name='duck'
  template.add(new T.Mesh(new T.BoxGeometry(),new T.MeshLambertMaterial({name:'Body'})))
  const asset=sharedAsset(async()=>template)
  t.mock.method(duckAsset,'load',asset.load)
  t.mock.getter(duckAsset,'current',()=>asset.current)
  const factory=bodyFactory(red.body,0,0,()=>assert.fail()),duck=factory.select('duck')
  const parts=[{at:[0,1,0],rotate:[0,0,0],mirror:false,leak:'fixed',
    rings:[[-1,0,0,0,'body'],[0,0,1,1,'body'],[1,0,0,0,'body']]}]
  const full={at:[0,.5,0],rotate:[0,0,0],scale:[.7,.7,.6]}
  const empty={at:[0,1,0],rotate:[-.2,0,0],scale:[.7,.7,.4]}
  visualSlot()(duck,parts,red,undefined,{full,empty})
  const shell=duck.root.children[0].children[0]
  await asset.load()
  const bird=duck.root.getObjectByName('duck')
  assert.equal(shell.parent,bird.parent)
  assert.deepEqual(bird.scale.toArray(),full.scale)
  duck.update({size:.4,leakTick:0,gust:0,v:0,acceleration:0,vx:0},10000,0,0,0)
  assert.equal(bird.rotation.x,-.2)
  assert.deepEqual(bird.position.toArray(),empty.at)
  duck.dress(parts,blue)
  assert.equal(bird.visible,false)
  duck.dress(undefined,red)
  assert.equal(bird.visible,true)
  assert.deepEqual(bird.scale.toArray(),[1,1,1])
  assert.equal(bird.rotation.x,0)
  factory.dispose()
})
