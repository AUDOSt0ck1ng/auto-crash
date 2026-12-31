import {test,after} from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {createServer} from 'vite'

const server=await createServer({configFile:false,server:{middlewareMode:true,ws:false,hmr:false,watch:null},optimizeDeps:{noDiscovery:true}})
after(()=>server.close())
const {bodyFactory,stockBodies}=await server.ssrLoadModule('/src/rendering/vehicles/bodyFactory.ts')

// Captured from d936130 plus the undersides, including child order and both initial and repainted buffers.
const expected={
  standard:'e293ec6fc9b969994a8ec19751878d6c5e2837305c37b3ffd927c2ee7e83c316',
  agile:'18f64dc810483499966a4967b54cb0f14cd6deada50308ca362cb344ff7a1d24',
  jeep:'ed19064990da1b2006778783dca5d075a9a4b7b348baeda921946ecaed969b70'
}
for(const model of ['standard','agile','jeep'])test(model+' stock appearance',()=>{
  const factory=bodyFactory('#123456',0,0,()=>({dispose(){}}))
  const visual=factory.select(model)
  const hash=createHash('sha256')
  function snapshot(){
    visual.root.traverse(node=>{
      node.updateMatrix()
      const m=node.material
      hash.update(JSON.stringify([node.name,node.matrix.elements,node.castShadow,node.receiveShadow,
        m?.type,m?.color,m?.side,m?.shininess,m?.specular,m?.vertexColors]))
      if(m){
        for(const attr of Object.values(node.geometry.attributes))hash.update(attr.array)
        if(node.geometry.index)hash.update(node.geometry.index.array)
      }
    })
  }
  snapshot()
  visual.dress(undefined,{body:'#112233',glass:'#667788',roof:'#778899',stripe:'#ccddee',frame:'#aabbcc'})
  snapshot()
  factory.dispose()
  assert.equal(hash.digest('hex'),expected[model])
})


test('all stock sources resolve and use valid section, part and paint data',async()=>{
  const {bodyShell,modelLooks}=await server.ssrLoadModule('/src/garage/looks.ts')
  const {default:base}=await import('../src/rendering/vehicles/bodies/standard.json',{with:{type:'json'}})
  const {default:jeep}=await import('../src/rendering/vehicles/bodies/jeep.json',{with:{type:'json'}})
  const agile=stockBodies.agile.spoiler
  assert.deepEqual(Object.keys(stockBodies).sort(),Object.keys(modelLooks).sort())
  for(const model of ['growth','motorcycle']){
    assert.equal(stockBodies[model].source,bodyShell[model])
    assert.ok(bodyShell[model].length)
  }
  assert.match(stockBodies.duck.source,/duck\.glb/)
  const hex=/^#[0-9a-f]{6}$/
  function tuple(values,n){
    assert.equal(values.length,n)
    assert.ok(values.every(Number.isFinite))
  }
  for(const row of base.profile)tuple(row,5)
  tuple(base.fractions,base.section.length)
  for(const [axis,x,level,y] of base.section){
    assert.ok(['fixed','width','roof'].includes(axis))
    assert.ok(['top','edge','side','bottom','fixed'].includes(level))
    tuple([x,y],2)
  }
  for(const [model,data] of Object.entries({standard:base,agile})){
    for(const [start,end,left,right,slot] of data.finishes){
      assert.ok(0<=start&&start<end&&end<=base.profile.length-1)
      assert.ok(0<=left&&left<=right&&right<base.section.length-1)
      assert.ok(hex.test(slot)||['headlamp','trim'].includes(slot)||modelLooks[model].paintable.includes(slot))
    }
  }
  for(const part of [...agile.supports,...agile.wing,...jeep.parts]){
    tuple(part.at,3)
    tuple(part.size,part.shape==='disc'?2:4)
    assert.ok(part.size.every(n=>n>0))
    if(part.shape){
      assert.ok(['disc','box'].includes(part.shape))
      assert.ok(hex.test(part.finish)||modelLooks.jeep.paintable.includes(part.finish))
    }else{
      if(part.slot)assert.ok(modelLooks.agile.paintable.includes(part.slot))
      if(part.color)assert.match(part.color,hex)
    }
  }
})
