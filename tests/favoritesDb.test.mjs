import test from 'node:test'
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {openFavorites,handle} from '../server/favoritesDb.mjs'

const entry=(id,memo='')=>({id,name:`auto-crash-${id}`,memo,savedAt:'2026-12-21T07:07:06.638Z'})
// A race from a ruleset this build has never heard of must come back byte for byte.
const future=JSON.stringify({version:1,config:{version:999,seed:5,cars:[]},extra:'新欄位'})

async function serve(run){
  const store=openFavorites(':memory:')
  const server=createServer((req,res)=>{req.url=req.url.replace(/^\/api\/favorites/,'')||'/';void handle(store,req,res)})
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  const base=`http://127.0.0.1:${server.address().port}/api/favorites`
  try{await run(base)}finally{server.close();store.close()}
}
const send=(url,method,body)=>fetch(url,{method,headers:{'content-type':'application/json'},body:JSON.stringify(body)})

test('the list carries names and memos only, newest first, and a re-added race moves up',()=>{
  const store=openFavorites(':memory:')
  store.save(entry('00000001'),future)
  store.save(entry('00000002','第二場'),'{"b":2}')
  assert.deepEqual(store.list().map(e=>e.id),['00000002','00000001'])
  assert.deepEqual(Object.keys(store.list()[0]).sort(),['id','memo','name','savedAt'])
  assert.equal(store.text('00000001'),future)
  store.save(entry('00000001','回來了'),future)
  assert.deepEqual(store.list().map(e=>[e.id,e.memo]),[['00000001','回來了'],['00000002','第二場']])
  assert.ok(store.memo('00000002','改備註'))
  assert.equal(store.memo('0000000f','沒有這場'),false)
  store.remove('00000002')
  assert.equal(store.text('00000002'),null)
  store.close()
})

test('the HTTP API stores, reads, edits and deletes favourites',()=>serve(async base=>{
  assert.deepEqual(await (await fetch(base)).json(),[])
  assert.equal((await send(`${base}/0000000a`,'PUT',{entry:entry('0000000a'),text:future})).status,200)
  assert.equal(await (await fetch(`${base}/0000000a`)).text(),future)
  assert.equal((await send(`${base}/0000000a`,'PATCH',{memo:'鴨子'})).status,200)
  assert.deepEqual((await (await fetch(base)).json()).map(e=>e.memo),['鴨子'])
  assert.equal((await fetch(`${base}/0000000a`,{method:'DELETE'})).status,200)
  assert.equal((await fetch(`${base}/0000000a`)).status,404)
}))

test('the HTTP API refuses bad input and other sites',()=>serve(async base=>{
  for(const [url,body] of [
    [`${base}/0000000b`,{entry:entry('0000000c'),text:'{}'}],
    [`${base}/0000000b`,{entry:entry('0000000b'),text:'not json'}],
    [`${base}/0000000b`,{entry:{...entry('0000000b'),memo:'x'.repeat(201)},text:'{}'}],
    [`${base}/../secret`,{entry:entry('0000000b'),text:'{}'}]
  ])assert.notEqual((await send(url,'PUT',body)).status,200)
  const foreign=await fetch(`${base}/0000000b`,{method:'DELETE',headers:{origin:'https://example.com'}})
  assert.equal(foreign.status,403)
  assert.deepEqual(await (await fetch(base)).json(),[])
}))
