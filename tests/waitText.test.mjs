import test from 'node:test'
import assert from 'node:assert/strict'
import {WaitText,waitLines,stageOf} from '../src/commentary/waitText.ts'

test('each step of making a commentary has its own lines',()=>{
  assert.equal(stageOf(null),'find')
  assert.equal(stageOf('script'),'write')
  assert.equal(stageOf('voice'),'voice')
  assert.equal(stageOf('fill'),'fill')
  assert.equal(stageOf(null,'script'),'rewrite')
  assert.equal(stageOf('script','script'),'rewrite')
  assert.equal(stageOf('voice','script'),'voice')
  assert.equal(stageOf(null,'voice'),'revoice')
  assert.equal(stageOf('voice','voice'),'revoice')
})
test('a line names the caster, and stays until the next is asked for',()=>{
  const text=new WaitText('阿狗')
  const all=waitLines.write.map(l=>l.replaceAll('{主播}','阿狗'))
  const first=text.show('write')
  assert.ok(all.includes(first))
  assert.equal(text.show('write'),first)
  text.next()
  assert.notEqual(text.show('write'),first)
  assert.ok(waitLines.find.map(l=>l.replaceAll('{主播}','阿狗')).includes(text.show('find')),'a new step changes the line at once')
})
test('voicing keeps its count beside the line',()=>{
  const text=new WaitText('阿狗')
  const first=text.show('voice',{done:12,total:39})
  assert.match(first,/（12\/39）$/)
  assert.equal(text.show('voice',{done:13,total:39}),first.replace('12/39','13/39'))
})
test('a card without a name is just the caster',()=>{
  const text=new WaitText('')
  for(const stage of Object.keys(waitLines))for(let i=0;i<waitLines[stage].length;i++){
    assert.doesNotMatch(text.show(stage),/[{}]/)
    text.next()
  }
})
