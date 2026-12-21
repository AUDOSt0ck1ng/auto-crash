import test from 'node:test'
import assert from 'node:assert/strict'
import {createServer,request} from 'node:http'
import {mkdtempSync,writeFileSync,readFileSync,existsSync,unlinkSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {openCommentary,handle,extractLines,cleanLines,renderPrompt} from './commentary.mjs'
import {schedule} from './commentary.ts'

const node=process.execPath
const agent=(...extra)=>({command:node,args:[join(import.meta.dirname,'test/fake-agent.mjs'),...extra]})
const digest={laps:2,trackLength:400,duration:10,cars:[],events:[],lapOrder:[],results:[]}
const key='0123456789abcdef'

const testPrompt={host:{persona:'測試主播'},template:['人設：{{persona}}','只輸出 JSON 陣列，t 不超過 {{duration}}','{{digest}}']}
function setup(config={},prompt=testPrompt){
  const dir=mkdtempSync(join(tmpdir(),'commentary-'))
  const file=join(dir,'commentary.json')
  const promptFile=join(dir,'commentary-prompt.json')
  if(prompt)writeFileSync(promptFile,JSON.stringify(prompt))
  const count=join(dir,'count')
  process.env.FAKE_AGENT_COUNT=count
  writeFileSync(file,JSON.stringify({agent:'fake',agents:{fake:agent()},
    tts:{command:node,args:[join(import.meta.dirname,'test/fake-tts.mjs')]},...config}))
  return {dir,file,count,store:openCommentary({file,promptFile,root:join(dir,'cache')}),calls:()=>existsSync(count)?readFileSync(count,'utf8').length:0}
}
async function serve(store,run){
  const server=createServer((req,res)=>{req.url=req.url.replace(/^\/api\/commentary/,'')||'/';void handle(store,req,res)})
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  try{await run(`http://127.0.0.1:${server.address().port}/api/commentary`)}finally{server.close()}
}
const post=(url,body,headers={})=>fetch(url,{method:'POST',headers:{'content-type':'application/json',...headers},body:JSON.stringify(body)})

test('creates default config on first read',()=>{
  const dir=mkdtempSync(join(tmpdir(),'commentary-'))
  const file=join(dir,'nested','commentary.json')
  const config=openCommentary({file,root:join(dir,'cache')}).config()
  assert.ok(existsSync(file))
  assert.equal(config.agent,'claude')
  assert.equal(config.voice,'Microsoft Zhiwei')
  assert.equal('pitch' in config,false)
  assert.equal(config.rate,'+40%')
  assert.equal(config.timeoutSec,180)
  assert.deepEqual(Object.keys(config.agents),['claude','codex'])
  assert.equal('persona' in config,false)
})
test('renderPrompt fills the template from the prompt file',()=>{
  const prompt=renderPrompt({host:{persona:'冷面吐槽'},template:['人設 {{persona}}','上限 {{duration}} 秒 {{maxChars}} 字','{{digest}}']},digest)
  assert.equal(prompt,'人設 冷面吐槽\n上限 10 秒 30 字\n'+JSON.stringify(digest))
  assert.equal(renderPrompt({template:'開場 -{{opening}}'},digest),'開場 -30')
})
test('renderPrompt fills in the host, gags listed one per line',()=>{
  assert.equal(renderPrompt({host:{name:'阿狗',gags:['戰鬥死','巨獸']},template:'{{name}}的梗\n{{gags}}'},digest),'阿狗的梗\n- 戰鬥死\n- 巨獸')
  assert.equal(renderPrompt({template:'梗{{gags}}'},digest),'梗')
})
test('renderPrompt takes a template written as one string',()=>{
  assert.equal(renderPrompt({template:'{{duration}}|{{name}}|{{persona}}'},digest),'10||')
})
test('a missing prompt file stops before the agent is asked',async()=>{
  const {store,calls}=setup({},null)
  const status=await store.status()
  assert.equal(status.prompt,false)
  assert.match(status.promptFile,/commentary-prompt\.json$/)
  await assert.rejects(store.generate(key,digest,'fake'),/提示詞/)
  assert.equal(calls(),0)
})
test('extractLines handles fences and prose',()=>{
  assert.deepEqual(extractLines('好的：\n```json\n[{"t":1,"text":"a"}]\n```'),[{t:1,text:'a'}])
  assert.throws(()=>extractLines('沒有陣列'))
})
test('extractLines takes the last valid array when the prompt is echoed',()=>{
  assert.deepEqual(extractLines('範例 [{"t":0,"text":"範例"}] 以及 [1,2]\n[{"t":3,"text":"真的"}]'),[{t:3,text:'真的'}])
})
test('cleanLines clamps sorts and drops blanks',()=>{
  assert.deepEqual(cleanLines([{t:1,text:'起跑！'},{t:-5,text:'開場'},{t:-99,text:'太早'},{t:2,text:'  '},{t:99,text:'太晚'}],10),
    [{t:-30,text:'太早'},{t:-5,text:'開場'},{t:1,text:'起跑！'},{t:10,text:'太晚'}])
  assert.equal(cleanLines([{t:0,text:'長'.repeat(80)}],10)[0].text.length,60)
})
test('generate caches and shares in-flight calls',async()=>{
  const {store,calls,dir}=setup()
  const [a,b]=await Promise.all([store.generate(key,digest,'fake'),store.generate(key,digest,'fake')])
  const c=await store.generate(key,digest,'fake')
  assert.equal(calls(),1)
  assert.deepEqual(a,b)
  assert.deepEqual(a,c)
  assert.deepEqual(a.map(l=>l.text),['x','起跑！'])
  assert.ok(existsSync(join(dir,'cache',key,'script.json')))
})
test('the picked dub reaches the voice program',async()=>{
  const studio={provider:'voicestudio',profile_id:'c42da014',speed:1.3}
  const {store,dir}=setup({dubs:{windows:{provider:'windows'},studio}})
  await store.generate(key,digest,'fake','studio')
  const job=JSON.parse(readFileSync(join(dir,'cache',key,'speak-input.json'),'utf8'))
  assert.deepEqual(job.options,studio)
  assert.equal(job.voice,'Microsoft Zhiwei')
})
test('another dub re-voices a cached race without asking the agent',async()=>{
  const {store,calls,dir}=setup({dubs:{windows:{provider:'windows'},studio:{provider:'voicestudio'}}})
  const input=()=>JSON.parse(readFileSync(join(dir,'cache',key,'speak-input.json'),'utf8')).options.provider
  await store.generate(key,digest,'fake')
  assert.equal(input(),'windows')
  writeFileSync(join(dir,'cache',key,'full.mp3'),'old')
  await store.generate(key,digest,'fake','studio')
  assert.equal(input(),'voicestudio')
  assert.equal(existsSync(join(dir,'cache',key,'full.mp3')),false)
  unlinkSync(join(dir,'cache',key,'speak-input.json'))
  await store.generate(key,digest,'fake','studio')
  assert.equal(existsSync(join(dir,'cache',key,'speak-input.json')),false)
  assert.equal(calls(),1)
})
test('a picked voice replaces the configured one, and another voice re-voices',async()=>{
  const {store,calls,dir}=setup({dubs:{studio:{provider:'voicestudio',profile_id:'aaa',language:'zh'}}})
  const options=()=>JSON.parse(readFileSync(join(dir,'cache',key,'speak-input.json'),'utf8')).options
  await store.generate(key,digest,'fake','studio')
  assert.deepEqual(options(),{provider:'voicestudio',profile_id:'aaa',language:'zh'})
  await store.generate(key,digest,'fake','studio','bbb')
  assert.deepEqual(options(),{provider:'voicestudio',profile_id:'bbb'})
  unlinkSync(join(dir,'cache',key,'speak-input.json'))
  await store.generate(key,digest,'fake','studio','bbb')
  assert.equal(existsSync(join(dir,'cache',key,'speak-input.json')),false)
  assert.equal(calls(),1)
})
test('the page switches Simplified on or off, and a change re-voices',async()=>{
  const {store,calls,dir}=setup({dubs:{studio:{provider:'voicestudio',simplify:true}}})
  const options=()=>JSON.parse(readFileSync(join(dir,'cache',key,'speak-input.json'),'utf8')).options
  await store.generate(key,digest,'fake','studio')
  assert.equal(options().simplify,true)
  await store.generate(key,digest,'fake','studio',null,false)
  assert.equal(options().simplify,false)
  unlinkSync(join(dir,'cache',key,'speak-input.json'))
  await store.generate(key,digest,'fake','studio',null,false)
  assert.equal(existsSync(join(dir,'cache',key,'speak-input.json')),false)
  assert.equal(calls(),1)
})
test('a race voiced before the switch existed is not re-voiced',async()=>{
  const {store,dir}=setup({dubs:{studio:{provider:'voicestudio',simplify:true}}})
  await store.generate(key,digest,'fake','studio')
  writeFileSync(join(dir,'cache',key,'dub.json'),JSON.stringify({dub:'studio',voice:null}))
  unlinkSync(join(dir,'cache',key,'speak-input.json'))
  await store.generate(key,digest,'fake','studio',null,true)
  assert.equal(existsSync(join(dir,'cache',key,'speak-input.json')),false)
})
test('status lists the Windows voices, with the configured one picked',async()=>{
  const {store}=setup({voice:'Microsoft Zhiwei',dubs:{windows:{provider:'windows'}}})
  const {dubs}=await store.status()
  assert.equal(dubs[0].voice,'MSTTS_V110_zhTW_ZhiweiM')
  assert.deepEqual(dubs[0].voices,[
    {id:'MSTTS_V110_zhTW_ZhiweiM',name:'Microsoft Zhiwei',language:'zh-TW',gender:'male'},
    {id:'MSTTS_V110_zhTW_YatingM',name:'Microsoft Yating',language:'zh-TW',gender:'female'}])
})
test('a picked Windows voice is spoken, and another voice re-voices',async()=>{
  const {store,calls,dir}=setup({voice:'Microsoft Zhiwei',dubs:{windows:{provider:'windows'}}})
  const job=()=>JSON.parse(readFileSync(join(dir,'cache',key,'speak-input.json'),'utf8'))
  await store.generate(key,digest,'fake','windows')
  assert.equal(job().voice,'Microsoft Zhiwei')
  await store.generate(key,digest,'fake','windows','MSTTS_V110_zhTW_YatingM')
  assert.equal(job().voice,'MSTTS_V110_zhTW_YatingM')
  unlinkSync(join(dir,'cache',key,'speak-input.json'))
  await store.generate(key,digest,'fake','windows','MSTTS_V110_zhTW_YatingM')
  assert.equal(existsSync(join(dir,'cache',key,'speak-input.json')),false)
  assert.equal(calls(),1)
})
test('status lists the voices saved in VoiceStudio',async()=>{
  const studio=createServer((req,res)=>{
    res.setHeader('content-type','application/json')
    const engines={active:'cosyvoice',backends:[{id:'cosyvoice',display_name:'CosyVoice 3 (9 langs, zero-shot)'},{id:'omnivoice',display_name:'OmniVoice'}]}
    res.end(req.url==='/profiles'?JSON.stringify([{id:'3e2f195e',name:'狗狗工程師',language:'zh'},{id:'../x',name:'壞'}])
      :req.url==='/engines/tts'?JSON.stringify(engines):'{}')
  })
  await new Promise(resolve=>studio.listen(0,'127.0.0.1',resolve))
  try{
    const url=`http://127.0.0.1:${studio.address().port}`
    const {store}=setup({dubs:{studio:{provider:'voicestudio',url,profile_id:'3e2f195e'},gone:{provider:'voicestudio',url:'http://127.0.0.1:1'},
      fixed:{provider:'voicestudio',url,engine:'omnivoice'},windows:{provider:'windows'}}})
    const {dubs}=await store.status()
    assert.deepEqual(dubs[0],{name:'studio',provider:'voicestudio',found:true,simplify:false,model:{id:'cosyvoice',name:'CosyVoice 3'},
      voice:'3e2f195e',voices:[{id:'3e2f195e',name:'狗狗工程師',language:'zh'}]})
    assert.deepEqual(dubs[1],{name:'gone',provider:'voicestudio',found:false,simplify:false,model:null,voices:[]})
    assert.deepEqual(dubs[2].model,{id:'omnivoice',name:'OmniVoice'})
    assert.equal(dubs[3].provider,'windows')
  }finally{studio.close()}
})
test('status keeps what it found until asked to look again',async()=>{
  let profiles=[{id:'aaa',name:'甲'}],asked=0
  const studio=createServer((req,res)=>{
    res.setHeader('content-type','application/json')
    if(req.url==='/profiles')asked++
    res.end(req.url==='/profiles'?JSON.stringify(profiles):JSON.stringify({active:'cosyvoice',backends:[]}))
  })
  await new Promise(resolve=>studio.listen(0,'127.0.0.1',resolve))
  try{
    const url=`http://127.0.0.1:${studio.address().port}`
    const {store,file}=setup({dubs:{studio:{provider:'voicestudio',url}}})
    const names=async options=>(await store.status(options)).dubs[0].voices.map(v=>v.name)
    assert.deepEqual(await names(),['甲'])
    profiles=[...profiles,{id:'bbb',name:'乙'}]
    assert.deepEqual(await names(),['甲'])
    assert.equal(asked,1)
    assert.deepEqual(await names({refresh:true}),['甲','乙'])
    // Editing the dub in the config file looks again by itself.
    const saved=JSON.parse(readFileSync(file,'utf8'))
    saved.dubs.studio.profile_id='bbb'
    writeFileSync(file,JSON.stringify(saved))
    assert.equal((await store.status()).dubs[0].voice,'bbb')
    assert.equal(asked,3)
    await serve(store,async base=>{
      await fetch(base+'/status?refresh=1')
      assert.equal(asked,4)
    })
  }finally{studio.close()}
})
test('a VoiceStudio that did not answer stays unused until asked to look again',async()=>{
  const studio=createServer((req,res)=>{
    res.setHeader('content-type','application/json')
    res.end(req.url==='/profiles'?JSON.stringify([{id:'aaa',name:'甲'}]):'{}')
  })
  await new Promise(resolve=>studio.listen(0,'127.0.0.1',resolve))
  const port=studio.address().port
  await new Promise(resolve=>studio.close(resolve))
  const {store}=setup({dubs:{studio:{provider:'voicestudio',url:`http://127.0.0.1:${port}`}}})
  assert.equal((await store.status()).dubs[0].found,false)
  await new Promise(resolve=>studio.listen(port,'127.0.0.1',resolve))
  try{
    assert.equal((await store.status()).dubs[0].found,false)
    assert.equal((await store.status({refresh:true})).dubs[0].found,true)
  }finally{studio.close()}
})
test('the Windows voices are listed once until asked to look again',async()=>{
  const {store,dir}=setup({dubs:{windows:{provider:'windows'}}})
  const log=join(dir,'voices-asked')
  process.env.FAKE_TTS_VOICES_LOG=log
  try{
    await store.status()
    await store.status()
    assert.equal(readFileSync(log,'utf8').length,1)
    await store.status({refresh:true})
    assert.equal(readFileSync(log,'utf8').length,2)
  }finally{delete process.env.FAKE_TTS_VOICES_LOG}
})
test('an unknown dub is refused',async()=>{
  const {store}=setup()
  await serve(store,async base=>{
    assert.equal((await post(base,{key,digest,agent:'fake',dub:'nope'})).status,400)
    assert.equal((await post(base,{key,digest,agent:'fake',dub:'windows',voice:'../x'})).status,400)
    assert.equal((await post(base,{key,digest,agent:'fake',dub:'windows',simplify:'yes'})).status,400)
  })
})
test('a failed voice keeps the script so the agent is not asked again',async()=>{
  const {store,calls,dir}=setup()
  const fail=join(dir,'fail')
  writeFileSync(fail,'')
  process.env.FAKE_TTS_FAIL=fail
  try{
    await assert.rejects(store.generate(key,digest,'fake'))
    const clips=await store.generate(key,digest,'fake')
    assert.equal(clips.length,2)
    assert.equal(calls(),1)
  }finally{delete process.env.FAKE_TTS_FAIL}
})
test('rejects unknown agent and bad key',async()=>{
  const {store,calls}=setup()
  await serve(store,async base=>{
    assert.equal((await post(base,{key,digest,agent:'rm'})).status,400)
    assert.equal((await post(base,{key:'../x',digest,agent:'fake'})).status,400)
    assert.equal((await fetch(`${base}/${key}/..%2Fcommentary.json`)).status,404)
  })
  assert.equal(calls(),0)
})
test('refuses other origins',async()=>{
  const {store}=setup()
  await serve(store,async base=>{
    assert.equal((await post(base,{key,digest,agent:'fake'},{origin:'http://evil.test'})).status,403)
  })
})
test('refuses requests whose Host is not this machine',async()=>{
  const {store,calls}=setup()
  await serve(store,async base=>{
    const status=await new Promise((resolve,reject)=>{
      const req=request(base,{method:'POST',headers:{'content-type':'application/json',host:'evil.test'}},res=>{res.resume();resolve(res.statusCode)})
      req.on('error',reject)
      req.end(JSON.stringify({key,digest,agent:'fake'}))
    })
    assert.equal(status,403)
  })
  assert.equal(calls(),0)
})
test('runs one agent at a time and turns other races away',async()=>{
  const {store,calls}=setup({agents:{fake:agent('sleep')},timeoutSec:2})
  const first=store.generate(key,digest,'fake')
  await assert.rejects(store.generate('fedcba9876543210',digest,'fake'),/忙線/)
  await assert.rejects(first,/逾時/)
  assert.equal(calls(),1)
})
test('a script with no usable lines is not cached',async()=>{
  const {store,dir}=setup({agents:{fake:agent('blank')}})
  await assert.rejects(store.generate(key,digest,'fake'),/沒有台詞/)
  assert.equal(existsSync(join(dir,'cache',key,'lines.json')),false)
})
test('a null body is a bad request',async()=>{
  const {store}=setup()
  await serve(store,async base=>{
    assert.equal((await fetch(base,{method:'POST',headers:{'content-type':'application/json'},body:'null'})).status,400)
  })
})
test('serves generated clips over http',async()=>{
  const {store}=setup()
  await serve(store,async base=>{
    const res=await post(base,{key,digest,agent:'fake'})
    assert.equal(res.status,200)
    const {lines}=await res.json()
    assert.equal(lines[0].file,`/api/commentary/${key}/00.mp3`)
    const clip=await fetch(base+lines[0].file.slice('/api/commentary'.length))
    assert.equal(clip.status,200)
    assert.equal(clip.headers.get('content-type'),'audio/mpeg')
  })
})
test('missing agent command is reported',async()=>{
  const {store}=setup({agents:{fake:agent(),ghost:{command:'C:/nope/ghost-agent.exe',args:[]}}})
  const status=await store.status()
  assert.deepEqual(status.agents.find(a=>a.name==='ghost'),{name:'ghost',found:false})
  assert.equal(status.agents.find(a=>a.name==='fake').found,true)
  assert.equal(status.tts,true)
  assert.deepEqual(status.dubs.map(d=>d.name),['windows','voicestudio'])
  await serve(store,async base=>{
    const res=await post(base,{key,digest,agent:'ghost'})
    assert.equal(res.status,502)
    assert.ok((await res.json()).error)
  })
})
test('timeout kills the agent',async()=>{
  const {store}=setup({agents:{fake:agent('sleep')},timeoutSec:1})
  const begin=Date.now()
  await assert.rejects(store.generate(key,digest,'fake'),/逾時/)
  assert.ok(Date.now()-begin<5000)
})
test('merge writes full.mp3 from schedule, starting at the opening',async()=>{
  const {store,dir}=setup()
  const clips=await store.generate(key,digest,'fake')
  await serve(store,async base=>{
    const res=await post(`${base}/${key}/merge`,{})
    assert.equal(res.status,200)
    assert.equal((await res.json()).url,`/api/commentary/${key}/full.mp3`)
  })
  assert.ok(existsSync(join(dir,'cache',key,'full.mp3')))
  const sent=JSON.parse(readFileSync(join(dir,'cache',key,'merge-input.json'),'utf8'))
  // The fake agent opens 5 s before GO, so the track is shifted to start there.
  assert.deepEqual(sent,schedule(clips).map(({file,start})=>({file,start:start+5})))
  assert.equal(sent[0].start,0)
})
