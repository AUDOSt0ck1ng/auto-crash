import test from 'node:test'
import assert from 'node:assert/strict'
import {deflateRawSync} from 'node:zlib'
import {zip,unzip,crc32} from '../src/history/zip.ts'

const bytes=text=>new TextEncoder().encode(text)
const text=data=>new TextDecoder().decode(data)

test('crc32 matches the standard check value',()=>{
  assert.equal(crc32(bytes('123456789')),0xcbf43926)
})

test('unzip reads back what zip wrote, names in UTF-8',async()=>{
  const entries=await unzip(zip([{name:'record.json',data:bytes('{"a":1}')},{name:'commentary/00.mp3',data:new Uint8Array([1,2,3])},{name:'賽道.txt',data:bytes('')}]))
  assert.deepEqual(entries.map(e=>e.name),['record.json','commentary/00.mp3','賽道.txt'])
  assert.equal(text(entries[0].data),'{"a":1}')
  assert.deepEqual([...entries[1].data],[1,2,3])
})

// A pack re-zipped by another tool is usually deflated: rewrite one entry by hand as method 8.
test('unzip inflates deflated entries',async()=>{
  const plain=bytes('hello hello hello hello')
  const packed=deflateRawSync(plain)
  const stored=zip([{name:'a.txt',data:plain}])
  const view=new DataView(stored.buffer)
  const local=new Uint8Array(30+5),centralAt=30+5+plain.length
  local.set(stored.subarray(0,35))
  const l=new DataView(local.buffer)
  l.setUint16(8,8,true);l.setUint32(18,packed.length,true)
  const central=stored.slice(centralAt,centralAt+46+5),c=new DataView(central.buffer)
  c.setUint16(10,8,true);c.setUint32(20,packed.length,true)
  const end=stored.slice(centralAt+51),e=new DataView(end.buffer)
  e.setUint32(16,35+packed.length,true)
  const out=new Uint8Array([...local,...packed,...central,...end])
  assert.equal(view.getUint32(0,true),0x04034b50)
  const [entry]=await unzip(out)
  assert.equal(text(entry.data),'hello hello hello hello')
})

test('unzip refuses damaged data, non-zips and oversized content',async()=>{
  const good=zip([{name:'a.txt',data:bytes('abc')}])
  const bad=good.slice()
  bad[30+5]^=0xff
  await assert.rejects(unzip(bad),/損壞/)
  await assert.rejects(unzip(bytes('{"not":"zip"}')),/不是 zip/)
  await assert.rejects(unzip(good,2),/太大/)
})
