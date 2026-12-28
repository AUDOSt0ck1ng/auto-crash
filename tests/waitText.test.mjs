import test from 'node:test'
import assert from 'node:assert/strict'
import {WaitText,dramas,skits,stageOf} from '../src/commentary/waitText.ts'

const named=lines=>lines.map(l=>l.replaceAll('{主播}','阿狗'))
// The next n lines while the making stays at one stage.
const watch=(text,stage,n)=>Array.from({length:n},()=>{
  const line=text.show(stage)
  text.next()
  return line
})
// Always the first drama and the skits in a fixed order.
const first=()=>new WaitText('阿狗',()=>0)

test('each step of making a commentary has its own part of the drama',()=>{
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
test('one drama is told in order from step to step',()=>{
  const text=first(),{find,write,voice,fill}=dramas[0]
  for(const [stage,part] of Object.entries({find,write,voice,fill}))assert.deepEqual(watch(text,stage,part.length),named(part))
})
test('a part is told to its end before the next step takes over',()=>{
  const text=first(),{find,write}=dramas[0]
  text.show('find')
  assert.equal(text.show('write'),named(find)[0],'the line on screen stays')
  text.next()
  assert.deepEqual(watch(text,'write',find.length-1+write.length),named([...find.slice(1),...write]))
})
test('a long wait goes on with whole skits, all of them before any comes again',()=>{
  const text=first()
  watch(text,'write',dramas[0].write.length)
  const lines=watch(text,'write',skits.flat().length)
  const seen=[]
  while(lines.length){
    const skit=skits.find(s=>named(s)[0]===lines[0])
    assert.ok(skit,lines[0])
    assert.deepEqual(lines.splice(0,skit.length),named(skit))
    seen.push(skit)
  }
  assert.equal(new Set(seen).size,skits.length)
})
test('a failure cuts the drama short',()=>{
  const text=first()
  text.show('write')
  assert.equal(text.cut('failed'),named(dramas[0].failed)[0])
})
test('voicing keeps its count beside the line',()=>{
  const text=first()
  const line=text.show('voice',{done:12,total:39})
  assert.match(line,/（12\/39）$/)
  assert.equal(text.show('voice',{done:13,total:39}),line.replace('12/39','13/39'))
})
test('every drama has every part, and no line shows a placeholder',()=>{
  for(let i=0;i<dramas.length;i++){
    const text=new WaitText('',()=>i/dramas.length)
    for(const stage of Object.keys(dramas[0])){
      assert.ok(dramas[i][stage].length,stage)
      for(const line of watch(text,stage,dramas[i][stage].length))assert.doesNotMatch(line,/[{}]/)
    }
  }
})
