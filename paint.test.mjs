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
