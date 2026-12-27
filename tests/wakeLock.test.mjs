import test from 'node:test'
import assert from 'node:assert/strict'
import {keepAwake} from '../src/ui/wakeLock.ts'

const settle=()=>new Promise(done=>setImmediate(done))
// A page that can be hidden and shown, and a lock the system drops when the page is hidden.
function fakes(request){
  const listeners=[],doc={
    visibilityState:'visible',
    addEventListener:(type,listener)=>listeners.push({type,listener}),
    show(state){
      this.visibilityState=state
      for(const {type,listener} of listeners)if(type==='visibilitychange')listener()
    }
  }
  const locks=[],nav={wakeLock:{request:request??(async type=>{
    const lock={type,released:false}
    locks.push(lock)
    return lock
  })}}
  return {doc,nav,locks}
}

test('the screen is kept awake from the start',async()=>{
  const {doc,nav,locks}=fakes()
  keepAwake(nav,doc)
  await settle()
  assert.equal(locks.length,1)
  assert.equal(locks[0].type,'screen')
})

test('the lock is taken again when the page is shown after the system dropped it',async()=>{
  const {doc,nav,locks}=fakes()
  keepAwake(nav,doc)
  await settle()
  locks[0].released=true
  doc.show('hidden')
  await settle()
  assert.equal(locks.length,1,'not while hidden')
  doc.show('visible')
  await settle()
  assert.equal(locks.length,2)
  doc.show('visible')
  await settle()
  assert.equal(locks.length,2,'not while still held')
})

test('no wake lock, or one that is refused, is passed over quietly',async()=>{
  const errors=[],error=console.error
  console.error=(...args)=>errors.push(args)
  try{
    const bare=fakes()
    assert.doesNotThrow(()=>keepAwake({},bare.doc))
    bare.doc.show('visible')
    const refused=fakes(async()=>{throw new DOMException('denied','NotAllowedError')})
    assert.doesNotThrow(()=>keepAwake(refused.nav,refused.doc))
    const thrown=fakes(()=>{throw new TypeError('nope')})
    assert.doesNotThrow(()=>keepAwake(thrown.nav,thrown.doc))
    await settle()
    refused.doc.show('visible')
    thrown.doc.show('visible')
    await settle()
  }finally{console.error=error}
  assert.deepEqual(errors,[])
})
