import {test} from 'node:test'
import assert from 'node:assert/strict'
import {parseCarCard,carPaint,hasCarSkin,maxCarBytes} from '../src/garage/carCard.ts'
import {defaultPaint} from '../src/garage/paint.ts'
import {parseSkinCard} from '../src/garage/skinCard.ts'
import {addPreview,discussions,readPost,threadNumber,thumbnail} from '../src/garage/post.ts'

test('v2 cards store only a model and a skin reference alongside metadata',()=>{
  const card={version:2,name:'Sunny',model:'duck',skin:{id:'starter-duck'}}
  assert.deepEqual(parseCarCard({...card,author:' ',description:'',paint:{},definition:{}}),card)
  assert.deepEqual(carPaint(card),defaultPaint('duck','starter-duck'))
  const skin={id:'cloud',name:'Cloud',revision:2}
  const custom=parseCarCard({...card,skin:{...skin,author:'',model:'duck'}})
  assert.deepEqual(custom.skin,skin)
  assert.equal(hasCarSkin(custom),false)
  assert.throws(()=>carPaint(custom))
  for(const bad of [{version:1},{model:'jeep'},{skin:null},{skin:{id:'unknown'}},{skin:{...skin,revision:0}}])
    assert.throws(()=>parseCarCard({...card,...bad}))
})

test('discussion links and Markdown accept only project threads and bounded JSON blocks',()=>{
  assert.equal(threadNumber(discussions+'/42#discussioncomment-1'),42)
  for(const url of [discussions+'/0',discussions+'/new',discussions+'/42/other',discussions.replace('github.com','github.com.example')+'/42'])
    assert.equal(threadNumber(url),undefined)
  const block=data=>['intro','```json',JSON.stringify(data),'```','end'].join('\r\n')
  const raw={name:'城市鴿',description:'test'}
  assert.deepEqual(readPost(block(raw)),raw)
  assert.throws(()=>readPost(JSON.stringify(raw)))
  const exact={...raw,description:'鴿'.repeat(9000)}
  exact.description+='x'.repeat(maxCarBytes-Buffer.byteLength(JSON.stringify(exact)))
  assert.deepEqual(readPost(block(exact)),exact)
  assert.throws(()=>readPost(block({...exact,description:exact.description+'x'})))
  assert.equal(thumbnail('<!-- auto-crash-preview https://example.com/pixel -->'),undefined)
  assert.equal(thumbnail('<!-- auto-crash-preview data:image/webp;base64,AAAA -->'),'data:image/webp;base64,AAAA')
})

test('standalone shell geometry survives a round trip and rejects malformed sections',()=>{
  const part={at:[0,0,0],rotate:[0,0,0],mirror:false,rings:[[0,0,0,0,'body'],[1,0,1,1,'body'],[2,0,0,0,'white']]}
  const raw={name:'Cloud',model:'duck',body:'duck',version:1,revision:1,id:'cloud',shell:[part],
    paintable:['body','rim'],defaults:{body:'#cccccc',rim:'#ffaabb'}}
  const skin=parseSkinCard(raw)
  assert.deepEqual(parseSkinCard(JSON.parse(JSON.stringify(skin))),skin)
  const sled={...raw,model:'agile',body:'agile',shell:[{...part,sides:6}]}
  for(const model of ['standard','agile','jeep']){
    const card=parseSkinCard({...sled,model,body:model})
    assert.deepEqual(parseSkinCard(JSON.parse(JSON.stringify(card))).shell,sled.shell)
    assert.throws(()=>parseSkinCard({...card,body:'duck'}))
  }
  for(const sides of [2,17,4.5,'6',null])assert.throws(()=>parseSkinCard({...sled,shell:[{...part,sides}]}))
  for(const bad of [{shell:[]},{shell:Array(33).fill(part)},{model:'standard'},
    {shell:[{...part,at:[Infinity,0,0]}]},{shell:[{...part,rings:[...part.rings,[1,1,1,1,'bill']]}]}])
    assert.throws(()=>parseSkinCard({...raw,...bad}))
})

test('all models have selectable starter skins and legacy colours become reusable skins',async t=>{
  await import('fake-indexeddb/auto')
  const {asLook,installed,uninstallSkin,restoreSkins}=await import('../src/garage/skinCard.ts')
  const {modelLooks,starterId}=await import('../src/garage/looks.ts')
  const storage=Object.getOwnPropertyDescriptor(globalThis,'localStorage')
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem(){return null}}})
  await restoreSkins()
  t.after(()=>{
    if(storage)Object.defineProperty(globalThis,'localStorage',storage)
    else delete globalThis.localStorage
  })
  for(const model of Object.keys(modelLooks)){
    const old=defaultPaint(model)
    assert.equal((await asLook(old,'test')).skin,starterId(model))
    old.colors.body='#123456'
    const variant=await asLook(old,'test')
    assert.equal((await asLook(old,'another card')).skin,variant.skin)
    assert.equal(installed(variant.skin).body,model)
    assert.deepEqual(defaultPaint(model,variant.skin).colors,old.colors)
    assert.notEqual(defaultPaint(model,starterId(model)).colors.body,'#123456')
    await uninstallSkin(variant.skin)
  }
})
test('a large card gets a smaller picture instead of none',()=>{
  // As long as a picture of that size is.
  const draw=(size,quality)=>'data:image/webp;base64,'+'A'.repeat(Math.round(size*size*quality/10))
  const added=length=>addPreview('x'.repeat(length),draw)
  assert.equal(thumbnail(added(2000)),draw(512,.82))
  // Discussion 82 had 48645 characters and lost its picture.
  for(const length of [48645,58500]){
    const body=added(length)
    assert.ok(thumbnail(body),length+' characters leave no picture')
    assert.ok(body.length<=65000)
  }
  assert.equal(added(64990),'x'.repeat(64990))
  // A browser that cannot write WebP.
  assert.equal(addPreview('x',()=>'data:image/png;base64,AAAA'),'x')
})
