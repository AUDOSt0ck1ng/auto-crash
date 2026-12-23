import {test} from 'node:test'
import assert from 'node:assert/strict'
import {IDBFactory,IDBObjectStore} from 'fake-indexeddb'
import {modelLooks} from '../src/garage/looks.ts'
import {loadSkins,writeSkin} from '../src/garage/skinStorage.ts'
import {parseSkinCard,restoreSkins,installSkin,installed,stageSkin,savePreview,clearPreview,uninstallSkin} from '../src/garage/skinCard.ts'

const key='auto-crash.skinCards'
const card=id=>parseSkinCard({...modelLooks.duck,id,name:id,model:'duck',version:1,revision:1})
const read=async()=>Array.from(await loadSkins(parseSkinCard))
function setup(data){
  globalThis.indexedDB=new IDBFactory()
  const storage=new Map([[key,JSON.stringify(data)]])
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem:k=>storage.get(k)??null,removeItem:k=>storage.delete(k)
  }})
  return storage
}

test('legacy migration, source updates, preview and deletion survive reopening',async()=>{
  const first=card('first'),second=card('second')
  const storage=setup([first])
  await restoreSkins()
  assert.deepEqual(installed(first.id),first)
  assert.equal(storage.has(key),false)
  stageSkin(second)
  assert.deepEqual(await read(),[first])
  await savePreview()
  clearPreview()
  assert.deepEqual(installed(second.id),second)
  const updated={...first,sourceUrl:'https://github.com/example/skins'}
  await installSkin(updated)
  assert.deepEqual(await read(),[updated,second])
  await assert.rejects(installSkin({...second,name:'different'}))
  await uninstallSkin(first.id)
  assert.deepEqual(await read(),[second])
  assert.equal(storage.has(key),false)
})

test('invalid entries and conflicts retain the backup without restoring deletions',async()=>{
  const valid=card('valid')
  const storage=setup([null,valid,{...valid,name:'conflict'}])
  assert.deepEqual(await read(),[valid])
  assert.ok(storage.has(key))
  await writeSkin(store=>store.delete(valid.id))
  await writeSkin(store=>store.add({id:'broken'}))
  assert.deepEqual(await read(),[])
})

test('aborted migration keeps legacy data readable and retries on startup',async t=>{
  const old=card('old'),storage=setup([old])
  const add=IDBObjectStore.prototype.add
  const mock=t.mock.method(IDBObjectStore.prototype,'add',function(value){
    const request=add.call(this,value)
    this.transaction.abort()
    return request
  })
  t.mock.method(console,'warn',()=>{})
  assert.deepEqual(await read(),[old])
  assert.ok(storage.has(key))
  await assert.rejects(installSkin(card('failed')))
  assert.equal(installed('failed'),undefined)
  mock.mock.restore()
  assert.deepEqual(await read(),[old])
  assert.equal(storage.has(key),false)
})

test('failed writes never publish an import or discard a saved skin',async t=>{
  setup([])
  await restoreSkins()
  const keep=card('keep')
  await installSkin(keep)
  for(const method of ['add','put','delete']){
    const original=IDBObjectStore.prototype[method]
    t.mock.method(IDBObjectStore.prototype,method,function(value){
      const request=original.call(this,value)
      this.transaction.abort()
      return request
    })
  }
  await assert.rejects(installSkin(card('lost')))
  assert.equal(installed('lost'),undefined)
  await assert.rejects(installSkin({...keep,sourceUrl:'https://github.com/example/skins'}))
  assert.equal(installed('keep').sourceUrl,undefined)
  await assert.rejects(uninstallSkin('keep'))
  assert.equal(installed('keep'),keep)
})

test('denied IndexedDB access leaves legacy cards available without reporting successful writes',async t=>{
  const fallback=card('fallback'),storage=setup([fallback])
  t.mock.method(console,'warn',()=>{})
  t.mock.method(globalThis.indexedDB,'open',()=>{throw Error('denied')})
  await restoreSkins()
  assert.deepEqual(installed(fallback.id),fallback)
  await assert.rejects(uninstallSkin(fallback.id))
  assert.ok(storage.has(key))
})

test('malformed legacy JSON stays intact while new cards persist independently',async()=>{
  const storage=setup([])
  storage.set(key,'[')
  assert.deepEqual(await read(),[])
  const fresh=card('fresh')
  await writeSkin(store=>store.add(fresh))
  assert.deepEqual(await read(),[fresh])
  assert.equal(storage.get(key),'[')
})
