import test from 'node:test'
import assert from 'node:assert/strict'
import {defaultPaint,parsePaint} from '../src/garage/paint.ts'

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
  const {problems,modelLooks,skins}=await import('../src/garage/looks.ts')
  const {models}=await import('../src/game/vehicles.ts')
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
  const {fits}=await import('../src/garage/looks.ts')
  assert.equal(fits('missing','standard'),false)
  const packet=defaultPaint('standard')
  assert.throws(()=>parsePaint({...packet,skin:'missing'}),/造型/)
  assert.throws(()=>defaultPaint('standard','missing'),RangeError)
})

test('frame colours round trip and older paints keep dark frames',()=>{
  for(const model of ['standard','agile','jeep']){
    const paint=defaultPaint(model)
    paint.colors.frame='#aabbcc'
    assert.deepEqual(parsePaint(paint,model),paint)
    paint.colors.frame='red'
    assert.throws(()=>parsePaint(paint,model))
    delete paint.colors.frame
    paint.colors.body='#123456'
    const restored=parsePaint(paint,model)
    assert.equal(restored.colors.frame,'#182035')
    assert.equal(restored.colors.body,'#123456')
    delete paint.colors.glass
    assert.throws(()=>parsePaint(paint,model))
  }
  const duck=defaultPaint('duck')
  duck.colors.frame='#abcdef'
  assert.throws(()=>parsePaint(duck))
})

test('agile wing light is independent and optional in older paints',()=>{
  const paint=defaultPaint('agile')
  paint.colors.wing='#123456'
  paint.colors.wingLight='#abcdef'
  assert.deepEqual(parsePaint(paint),paint)
  delete paint.colors.wingLight
  delete paint.colors.frame
  const {colors}=parsePaint(paint)
  assert.equal(colors.wingLight,'#d5ff46')
  assert.equal(colors.wing,'#123456')
  for(const model of ['standard','jeep','duck']){
    const other=defaultPaint(model)
    other.colors.wingLight='#abcdef'
    assert.throws(()=>parsePaint(other))
  }
})

test('vehicle selectors share ruleset order, templates and normalized stats',async()=>{
  const {models,looks}=await import('../src/game/vehicles.ts')
  const {modelIds}=await import('../src/game/modelIds.ts')
  const {modelCatalog,modelLooks,findSkin,starterId,isStarter,statKeys}=await import('../src/garage/looks.ts')
  assert.deepEqual(modelIds,Object.keys(models))
  assert.deepEqual(Object.keys(modelCatalog),modelIds)
  assert.ok(Object.isFrozen(modelIds))
  for(const id of modelIds){
    const entry=modelCatalog[id]
    assert.equal(entry.spec,models[id])
    assert.equal(entry.template,modelLooks[id])
    assert.equal(entry.template.body,looks[id])
    assert.equal(entry.skin,findSkin(starterId(id)))
    assert.ok(isStarter(entry.skin.id))
    assert.ok(entry.note.trim())
    for(const key of statKeys){
      const max=Math.max(...Object.values(models).map(spec=>spec[key]))
      assert.equal(entry.ratios[key],max?models[id][key]/max:0)
    }
  }
})
