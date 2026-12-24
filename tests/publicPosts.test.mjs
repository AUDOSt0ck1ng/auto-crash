import test from 'node:test'
import assert from 'node:assert/strict'
import {publicPost,publicPosts} from '../src/garage/publicPosts.ts'

const raw=(number,slug='cars')=>({number,title:'T'+number,body:number===2?null:'B'+number,user:number===3?null:{login:'u'+number},
  category:{name:slug,slug,node_id:'id-'+slug}})
const signal=new AbortController().signal
test('public posts come one page at a time',async t=>{
  const asked=[]
  t.mock.method(globalThis,'fetch',async url=>{
    asked.push(url)
    return asked.length>1?Response.json([raw(9)]):Response.json([raw(1),raw(2,'talk'),raw(3)],{headers:{link:'<https://api.github.com/x?page=2>; rel="next", <https://api.github.com/x?page=2>; rel="last"'}})
  })
  const first=await publicPosts(1,signal)
  assert.deepEqual(first.posts,[{number:1,title:'T1',body:'B1',author:{login:'u1'}},{number:2,title:'T2',body:'',author:{login:'u2'}},{number:3,title:'T3',body:'B3'}])
  assert.deepEqual(first.categories.map(c=>c.slug),['cars','talk'])
  assert.ok(first.more)
  assert.equal((await publicPosts(2,signal)).more,false)
  assert.deepEqual(asked.map(url=>new URL(url).searchParams.get('page')),['1','2'])
})
test('one post, a missing one and the hourly limit',async t=>{
  let answer=()=>Response.json(raw(4))
  t.mock.method(globalThis,'fetch',async()=>answer())
  assert.equal((await publicPost(4,signal)).body,'B4')
  answer=()=>new Response('{}',{status:404})
  assert.equal(await publicPost(5,signal),null)
  answer=()=>new Response('{}',{status:403})
  await assert.rejects(publicPost(5,signal),/晚點再試/)
  answer=()=>{throw new TypeError('offline')}
  await assert.rejects(publicPost(5,signal),/檢查網路/)
})
