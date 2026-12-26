import test from 'node:test'
import assert from 'node:assert/strict'

test('debug tools are off by default, even where storage is missing',async()=>{
  const {debugTools,setDebugTools}=await import('../src/ui/debugSetting.ts')
  assert.equal(debugTools,false)
  setDebugTools(true)
  const again=await import('../src/ui/debugSetting.ts')
  assert.equal(again.debugTools,true)
})
test('debug tools remember being switched on',async()=>{
  const store=new Map()
  globalThis.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,String(v))}
  try{
    const first=await import('../src/ui/debugSetting.ts?fresh=1')
    assert.equal(first.debugTools,false)
    first.setDebugTools(true)
    assert.equal(store.get('autoCrash.debug'),'on')
    const second=await import('../src/ui/debugSetting.ts?fresh=2')
    assert.equal(second.debugTools,true)
    second.setDebugTools(false)
    const third=await import('../src/ui/debugSetting.ts?fresh=3')
    assert.equal(third.debugTools,false)
  }finally{delete globalThis.localStorage}
})
