import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,readFileSync,existsSync,rmdirSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {preview} from 'vite'
import {carCardsPlugin} from '../server/carCards.mjs'
import {parseSkinCard} from '../src/garage/skinCard.ts'
import {defaultPaint} from '../src/garage/paint.ts'

test('vehicle cards persist independently and reject invalid paint',async t=>{
  const root=mkdtempSync(join(tmpdir(),'auto-crash-cards-'))
  const server=await preview({configFile:false,plugins:[carCardsPlugin(root)],preview:{host:'127.0.0.1',port:0}})
  t.after(async()=>{await server.close();rmdirSync(root)})
  const url=server.resolvedUrls.local[0]+'api/car-cards'
  const card={version:1,name:'流星',author:'A',description:'原廠',paint:defaultPaint('duck')}
  const post=body=>fetch(url,{method:'POST',body:JSON.stringify(body)})
  assert.equal((await post({...card,paint:{}})).status,400)
  const {id}=await (await post(card)).json()
  const file=join(root,id,'card.json')
  assert.deepEqual(JSON.parse(readFileSync(file,'utf8')),card)
  card.name='月光'
  assert.ok((await fetch(url+'/'+id,{method:'PUT',body:JSON.stringify(card)})).ok)
  assert.deepEqual(await (await fetch(url)).json(),[{id,card}])
  const definition=parseSkinCard({version:1,revision:2,id:'sunny',name:'Sunny',model:'duck',body:'duck',
    paintable:['body','rim','bill'],defaults:card.paint.colors,downloadUrl:'https://raw.githubusercontent.com/demo/skins/main/sunny.json'})
  const custom={...card,definition,applied:true,special:{...card.paint,skin:'sunny'}}
  const update=body=>fetch(url+'/'+id,{method:'PUT',body:JSON.stringify(body)})
  assert.equal((await update(custom)).status,200)
  assert.deepEqual(await (await fetch(url)).json(),JSON.parse(JSON.stringify([{id,card:custom}])))
  assert.equal((await update({...custom,special:{...custom.special,skin:'other'}})).status,400)
  assert.ok((await fetch(url+'/'+id,{method:'DELETE'})).ok)
  assert.equal(existsSync(file),false)
})

test('skin cards validate public links, body, zones, revision and original colours',()=>{
  const skin={version:1,revision:1,id:'blue',name:'Blue',body:'duck',model:'duck',
    paintable:['body','rim','bill'],defaults:defaultPaint('duck').colors}
  for(const bad of [{downloadUrl:'https://raw.githubusercontent.com.invalid/demo/skins/main/a.json'},
    {sourceUrl:'javascript:alert(1)'},{body:'unknown'},{model:'unknown'},{revision:0},{paintable:['body','rim']},
    {defaults:{...skin.defaults,body:'red'}}])assert.throws(()=>parseSkinCard({...skin,...bad}))
  assert.equal(parseSkinCard(skin).id,'blue')
})
