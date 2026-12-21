import test from 'node:test'
import assert from 'node:assert/strict'
import {defaultPaint,parsePaint} from './paint.ts'

test('paint packets round trip independently for every model',()=>{
  for(const model of ['standard','agile','duck']){
    const paint=defaultPaint(model)
    paint.colors.body='#112233'
    const packet=JSON.parse(JSON.stringify(paint))
    assert.deepEqual(parsePaint(packet,model),paint)
    assert.notEqual(defaultPaint(model).colors.body,paint.colors.body)
    assert.equal(parsePaint(packet).model,model)
  }
})

test('reject mismatched models, malformed colors, unknown fields and performance changes',()=>{
  const packet=defaultPaint('standard')
  assert.throws(()=>parsePaint(packet,'agile'))
  const colors=packet.colors
  for(const bad of [null,[],{...packet,version:2},{...packet,model:'constructor'},
    {...packet,part:2},{...packet,colors:{...colors,wing:'#123456'}},
    {...packet,colors:{...colors,body:'#12345z'}},{...packet,colors:{...colors,rim:123}},
    {...packet,colors:{...colors,roof:'url(test)'}},{...packet,colors:{}}]){
    assert.throws(()=>parsePaint(bad))
  }
})

test('every model and skin has a valid paintable list of its own',async()=>{
  const {problems,modelLooks,skins}=await import('./looks.ts')
  const {models}=await import('./vehicles.ts')
  assert.deepEqual(problems(),[])
  assert.deepEqual(Object.keys(modelLooks).sort(),Object.keys(models).sort())
  const fake=(over)=>({id:'sample',model:'duck',name:'樣本',body:'duck',paintable:['body','rim'],defaults:{body:'#ffcc08',rim:'#ffffff'},...over})
  assert.deepEqual(problems([fake()]),[])
  for(const bad of [{model:'tank'},{id:'Bad Id'},{paintable:['body']},{defaults:{body:'#ffcc08'}},
    {defaults:{body:'#ffcc08',rim:'#ffffff',wing:'#000000'}},{body:'boat'}])
    assert.notDeepEqual(problems([fake(bad)]),[])
  assert.notDeepEqual(problems([fake(),fake()]),[])
  assert.equal(skins.every(s=>Object.hasOwn(modelLooks,s.model)),true)
})

test('model paint refuses skin colours and skins that belong to another model',async()=>{
  const {fits}=await import('./looks.ts')
  assert.equal(fits('missing','standard'),false)
  const packet=defaultPaint('standard')
  assert.throws(()=>parsePaint({...packet,skin:'missing'}),/造型/)
  assert.throws(()=>defaultPaint('standard','missing'),RangeError)
})
