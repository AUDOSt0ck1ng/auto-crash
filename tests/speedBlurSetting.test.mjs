import test from 'node:test'
import assert from 'node:assert/strict'

test('speed blur is on by default, even where storage is missing',async()=>{
  const {speedBlur,setSpeedBlur}=await import('../src/ui/speedBlur.ts')
  assert.equal(speedBlur,true)
  setSpeedBlur(false)
  const again=await import('../src/ui/speedBlur.ts')
  assert.equal(again.speedBlur,false)
})
test('speed blur remembers being switched off',async()=>{
  const store=new Map()
  globalThis.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,String(v))}
  try{
    const first=await import('../src/ui/speedBlur.ts?fresh=1')
    assert.equal(first.speedBlur,true)
    first.setSpeedBlur(false)
    const second=await import('../src/ui/speedBlur.ts?fresh=2')
    assert.equal(second.speedBlur,false)
    second.setSpeedBlur(true)
    const third=await import('../src/ui/speedBlur.ts?fresh=3')
    assert.equal(third.speedBlur,true)
  }finally{delete globalThis.localStorage}
})
