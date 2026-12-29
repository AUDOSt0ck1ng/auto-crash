import test from 'node:test'
import assert from 'node:assert/strict'
import {readdirSync,readFileSync} from 'node:fs'
import {WaitText,readStory,breakLines,failedLines,redoFailedLines} from '../src/commentary/waitText.ts'

const folder=new URL('../src/commentary/stories/',import.meta.url)
const files=readdirSync(folder).filter(f=>f.endsWith('.txt'))
const stories=files.map(f=>readStory(readFileSync(new URL(f,folder),'utf8')))
const named=lines=>lines.map(l=>l.replace(/\{(主播|賽評)\}/g,'阿狗'))
const watch=(text,n)=>Array.from({length:n},()=>{
  const line=text.show()
  text.next()
  return line
})
// The story whose lines come next, read to its end.
function story(text){
  const start=text.show(),found=stories.find(s=>named(s)[0]===start)
  assert.ok(found,start)
  assert.deepEqual(watch(text,found.length),named(found))
  return found
}

test('a story file is one line each, without notes and blank lines',()=>{
  assert.deepEqual(readStory('# 備註\r\n第一句\r\n\r\n  第二句  \n'),['第一句','第二句'])
})
test('every story file has a story of its own',()=>{
  assert.ok(files.length)
  for(const [i,file] of files.entries()){
    assert.match(file,/^[a-z0-9-]+\.txt$/)
    assert.ok(stories[i].length>1,file)
  }
  assert.equal(new Set(stories.map(s=>s[0])).size,files.length,'two stories begin alike')
})
test('the partner goes by name, and a caster on their own is both',()=>{
  const told=[['{賽評}偷吃{主播}的便當，{賽評}不承認']]
  assert.equal(new WaitText('阿狗',told,'小美').show(),'小美偷吃阿狗的便當，小美不承認')
  assert.equal(new WaitText('阿狗',told).show(),'阿狗偷吃阿狗的便當，阿狗不承認')
  assert.equal(new WaitText('',told).show(),'主播偷吃主播的便當，主播不承認')
})
test('without any story, or with an empty one, there is still something to say',()=>{
  assert.equal(new WaitText('阿狗',[[]]).show(),'阿狗準備中')
})
test('stories are told whole, all of them before any comes again',()=>{
  const text=new WaitText('阿狗',stories)
  const seen=stories.map(()=>story(text))
  assert.equal(new Set(seen).size,stories.length)
  story(text)
})
test('a line stays until the next is asked for, with the count beside it',()=>{
  const text=new WaitText('阿狗',stories),line=text.show()
  assert.equal(text.show({done:12,total:39}),line+'（12/39）')
  assert.equal(text.show({done:13,total:39}),line+'（13/39）')
})
test('a break comes only between two stories, and keeps the count',()=>{
  const text=new WaitText('阿狗',stories)
  assert.equal(text.between,false,'not before anything was told')
  const lines=stories.find(s=>named(s)[0]===text.show()).length
  watch(text,lines-1)
  assert.equal(text.between,false)
  watch(text,1)
  assert.equal(text.between,true)
  const line=text.adBreak()
  assert.ok(breakLines.includes(line))
  assert.equal(text.show({done:3,total:9}),line+'（3/9）')
  text.next()
  story(text)
})
test('a failure breaks into the story',()=>{
  const text=new WaitText('阿狗',stories)
  text.show()
  assert.ok(named(failedLines).includes(text.fail(false)))
  assert.ok(named(redoFailedLines).includes(text.fail(true)))
})
test('a card without a name is just the caster',()=>{
  const text=new WaitText('',stories)
  for(const line of watch(text,stories.flat().length))assert.doesNotMatch(line,/[{}]/)
})
