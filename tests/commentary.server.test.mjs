import test from 'node:test'
import assert from 'node:assert/strict'
import {createServer,request} from 'node:http'
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,existsSync,unlinkSync,readdirSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {openCommentary,defaultPromptTemplate,handle,extractLines,cleanLines,renderPrompt,breathing,imageType} from '../server/commentary.mjs'
import {schedule,raceKey} from '../src/commentary/commentary.ts'
import {zip,unzip} from '../src/history/zip.ts'

const node=process.execPath
const agent=(...extra)=>({command:node,args:[join(import.meta.dirname,'fixtures/fake-agent.mjs'),...extra]})
const digest={laps:2,trackLength:400,duration:10,cars:[],events:[],lapOrder:[],results:[]}
const key='0123456789abcdef'

// A caster card as the store takes it: who calls the race and with which agent and voice.
const c=(agent='fake',dub='windows',voice=null,simplify=null)=>({id:'t',name:'測試',persona:'測試主播',gags:[],agent,dub,voice,simplify})
const testPrompt={host:{persona:'測試主播'},template:['人設：{{persona}}','只輸出 JSON 陣列，t 不超過 {{duration}}','{{digest}}']}
function setup(config={},prompt=testPrompt,promptTemplate='missing.json'){
  const dir=mkdtempSync(join(tmpdir(),'commentary-'))
  const file=join(dir,'commentary.json')
  const promptFile=join(dir,'commentary-prompt.json')
  if(prompt)writeFileSync(promptFile,JSON.stringify(prompt))
  const count=join(dir,'count')
  process.env.FAKE_AGENT_COUNT=count
  writeFileSync(file,JSON.stringify({agent:'fake',agents:{fake:agent()},
    tts:{command:node,args:[join(import.meta.dirname,'fixtures/fake-tts.mjs')]},...config}))
  return {dir,file,count,promptFile,store:openCommentary({file,promptFile,promptTemplate,root:join(dir,'cache'),casters:join(dir,'casters')}),calls:()=>existsSync(count)?readFileSync(count,'utf8').length:0}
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
  // Which agent and voice to use is up to each card, not the config.
  assert.equal('agent' in config,false)
  assert.equal('voice' in config,false)
  assert.equal('pitch' in config,false)
  assert.equal(config.rate,'+40%')
  assert.equal(config.timeoutSec,180)
  assert.deepEqual(Object.keys(config.agents),['claude','codex'])
  assert.equal('persona' in config,false)
})
test('renderPrompt fills the template from the prompt file',()=>{
  const prompt=renderPrompt({host:{persona:'冷面吐槽'},template:['人設 {{persona}}','上限 {{duration}} 秒 {{maxChars}} 字','{{digest}}']},digest)
  assert.equal(prompt,'人設 冷面吐槽\n上限 10 秒 34 字\n'+JSON.stringify(digest))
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
  await assert.rejects(store.generate(key,digest,c('fake')),/提示詞/)
  assert.equal(calls(),0)
})
test('a missing prompt file is made from the shipped template, and an existing one is kept',async()=>{
  const {store,promptFile,calls}=setup({},null,defaultPromptTemplate)
  assert.equal((await store.status()).prompt,true)
  const made=JSON.parse(readFileSync(promptFile,'utf8'))
  assert.equal(made.host,undefined,'no caster of its own')
  const text=renderPrompt(made,digest,c())
  assert.ok(text.includes(JSON.stringify(digest)) && text.includes('測試主播'))
  assert.ok(!/\{\{\w+\}\}/.test(text),'every placeholder is filled')
  await store.generate(key,digest,c('fake'))
  assert.equal(calls(),2,'the script, then lines for its silences')
  const own=setup({},testPrompt,defaultPromptTemplate)
  await own.store.status()
  assert.deepEqual(JSON.parse(readFileSync(own.promptFile,'utf8')).template,testPrompt.template)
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
  assert.equal(cleanLines([{t:0,text:'長'.repeat(200)}],10)[0].text.length,120)
})
test('a line that only counts down is dropped: the game counts by itself',()=>{
  const kept=texts=>cleanLines(texts.map((text,t)=>({t,text})),20).map(l=>l.text)
  assert.deepEqual(kept(['3、2、1！','三、二、一，出發！','3 2 1 go!','3…2…1…']),[])
  const real=['3 號車撞了 2 號車 1 次','最後 3 圈','第 3、第 2、第 1 都換人了']
  assert.deepEqual(kept(real),real)
})
test('voicing a script from before leaves out its countdown',async()=>{
  const {store,dir}=setup()
  await store.generate(key,digest,c('fake'))
  writeFileSync(join(dir,'cache',key,'lines.json'),JSON.stringify([{t:-3,text:'3、2、1！'},{t:1,text:'衝啊'}]))
  assert.deepEqual((await store.redo(key,'voice',digest,c('fake'))).map(l=>l.text),['衝啊'])
})
test('generate caches and shares in-flight calls',async()=>{
  const {store,calls,dir}=setup()
  const [a,b]=await Promise.all([store.generate(key,digest,c('fake')),store.generate(key,digest,c('fake'))])
  const again=await store.generate(key,digest,c('fake'))
  assert.equal(calls(),1)
  assert.deepEqual(a,b)
  assert.deepEqual(a,again)
  assert.deepEqual(a.map(l=>l.text),['x','起跑！'])
  assert.ok(existsSync(join(dir,'cache',key,'script.json')))
})
// The fake script speaks at -5 and 1, a second each: quiet from 2 to the finish at 10.
const fillPrompt={...testPrompt,fill:['補空檔，只輸出 JSON 陣列','{{gaps}}','{{script}}']}
async function filling(answer,run,prompt=fillPrompt,template){
  if(answer!==undefined)process.env.FAKE_AGENT_FILL=answer
  try{await run(setup({},prompt,template))}finally{delete process.env.FAKE_AGENT_FILL}
}
const fillers=JSON.stringify([{t:4,text:'閒聊'},{t:1.5,text:'插嘴'},{t:7,text:'吐槽'}])
test('silences are filled with new lines, voiced on their own',()=>filling(fillers,async({store,calls,dir})=>{
  const clips=await store.generate(key,digest,c('fake'))
  assert.equal(calls(),2)
  assert.deepEqual(clips.map(({t,text,file})=>[t,text,file]),[[-5,'x','00.mp3'],[1,'起跑！','01.mp3'],[4,'閒聊','02.mp3'],[7,'吐槽','03.mp3']])
  const cache=join(dir,'cache',key)
  assert.deepEqual(readdirSync(cache).sort(),['00.mp3','01.mp3','02.mp3','03.mp3','dub.json','lines.json','script.json','speak-input.json'])
  assert.deepEqual(JSON.parse(readFileSync(join(cache,'script.json'),'utf8')),clips)
  // Voicing it again keeps the added lines and asks no agent.
  assert.deepEqual((await store.redo(key,'voice',digest,c('fake'))).map(l=>l.text),['x','起跑！','閒聊','吐槽'])
  assert.equal(calls(),2)
}))
test('English is lower case in the voice and the subtitle, also in a script from before',async()=>{
  const {store,dir}=setup()
  await store.generate(key,digest,c('fake'))
  writeFileSync(join(dir,'cache',key,'lines.json'),JSON.stringify([{t:1,text:'歡迎收看 Auto Crash，GO！'}]))
  const clips=await store.redo(key,'voice',digest,c('fake'))
  assert.equal(clips[0].text,'歡迎收看 auto crash，go！')
  assert.equal(JSON.parse(readFileSync(join(dir,'cache',key,'speak-input.json'),'utf8')).lines[0].text,'歡迎收看 auto crash，go！')
})
test('a script without silences is not asked about',()=>filling(fillers,async({store,calls})=>{
  // Only the countdown lies between the opening and the next line at .9.
  await store.generate(key,{...digest,duration:.9},c('fake'))
  assert.equal(calls(),1)
}))
test('a script is written to the speed its voice spoke before',async()=>{
  const {store,dir}=setup({},{...testPrompt,template:['只輸出','速度 {{speed}}。']})
  const log=join(dir,'prompt')
  process.env.FAKE_AGENT_LOG=log
  try{
    await store.generate(key,digest,c('fake'))
    const script=join(dir,'cache',key,'script.json')
    writeFileSync(script,JSON.stringify([{t:0,text:'一二三四五六七八九十一二三',file:'00.mp3',duration:2}]))
    await store.generate('1123456789abcdef',digest,c('fake'))
    await store.generate('2123456789abcdef',digest,c('fake','windows','MSTTS_V110_zhTW_YatingM'))
  }finally{delete process.env.FAKE_AGENT_LOG}
  assert.deepEqual(readFileSync(log,'utf8').match(/速度 [\d.]+/g),['速度 4','速度 6.5','速度 4'],'another voice starts from the default')
})
test('VoiceStudio is told where to breathe, and the subtitle does not show it',async()=>{
  assert.equal(breathing('欸！赤焰衝出去了。你看！撞上了？好痛！'),'欸！赤焰衝出去了。 [pause 350ms] 你看！撞上了？好痛！')
  assert.equal(breathing('只有一句話！'),'只有一句話！')
  assert.equal(breathing('他真的撞下去……保險公司哭了'),'他真的撞下去…… [pause 500ms] 保險公司哭了')
  const {store,dir}=setup({dubs:{windows:{provider:'windows'},studio:{provider:'voicestudio',url:'http://127.0.0.1:1'}}})
  const input=()=>JSON.parse(readFileSync(join(dir,'cache',key,'speak-input.json'),'utf8')).lines
  const text='巨獸衝出去了！鴨子還在睡覺。'
  await store.generate(key,digest,c('fake'))
  writeFileSync(join(dir,'cache',key,'lines.json'),JSON.stringify([{t:1,text}]))
  await store.redo(key,'voice',digest,c('fake'))
  assert.equal(input()[0].spoken,undefined,'Windows voices pause by themselves')
  const clips=await store.redo(key,'voice',digest,c('fake','studio','abc'))
  assert.equal(input()[0].spoken,'巨獸衝出去了！ [pause 250ms] 鴨子還在睡覺。')
  assert.equal(clips[0].text,text)
})
const duoScript=JSON.stringify([{t:0,by:'主播',text:'撞牆了'},{t:2,by:'賽評',text:'牆沒動'},{t:4,by:'虎哥',text:'胎磨光了'},{t:6,text:'衝線'}])
const partner={...c('fake','studio','tiger'),id:'p',name:'虎哥',persona:'冷面賽評',gags:['導播不要笑']}
const twoDubs={dubs:{windows:{provider:'windows'},studio:{provider:'voicestudio'}}}
async function duo(run,script=duoScript,prompt={...testPrompt,duo:['雙人：{{name}}和{{partner}}，{{partnerPersona}}','{{partnerGags}}','{{partnerSpeed}}']}){
  const made=setup(twoDubs,prompt),jobs=join(made.dir,'jobs'),asked=join(made.dir,'asked')
  Object.assign(process.env,{FAKE_AGENT_SCRIPT:script,FAKE_TTS_LOG:jobs,FAKE_AGENT_LOG:asked})
  try{await run({...made,asked:()=>readFileSync(asked,'utf8'),jobs:()=>readFileSync(jobs,'utf8').trim().split('\n').map(l=>JSON.parse(l))})}
  finally{for(const name of ['FAKE_AGENT_SCRIPT','FAKE_TTS_LOG','FAKE_AGENT_LOG'])delete process.env[name]}
}
test('two people share one script, each with their own voice',()=>duo(async({store,calls,jobs,asked,dir})=>{
  const clips=await store.generate(key,digest,c('fake'),partner)
  assert.equal(calls(),1,'one agent writes for both')
  assert.match(asked(),/雙人：測試和虎哥，冷面賽評\n- 導播不要笑\n5\.5/)
  assert.deepEqual(clips.map(({text,by,file})=>[text,by,file]),[['撞牆了',undefined,'00.mp3'],['牆沒動','side','01.mp3'],['胎磨光了','side','02.mp3'],['衝線',undefined,'03.mp3']])
  assert.deepEqual(jobs().map(j=>[j.options.provider,j.options.profile_id,j.lines.map(l=>l.text)]),
    [['windows',undefined,['撞牆了','衝線']],['voicestudio','tiger',['牆沒動','胎磨光了']]])
  assert.deepEqual([store.callerOf(key),store.partnerOf(key)],[{id:'t',name:'測試'},{id:'p',name:'虎哥'}])
  // Voiced again, everybody keeps their lines; one person cannot take over both parts.
  await assert.rejects(store.redo(key,'voice',digest,c('fake')),/賽評/)
  assert.deepEqual((await store.redo(key,'voice',digest,c('fake'),partner)).map(l=>l.by),clips.map(l=>l.by))
  assert.equal(calls(),1)
  // Each voice has its own speed: these clips are a second long whatever they say.
  writeFileSync(join(dir,'cache',key,'script.json'),JSON.stringify([{t:0,text:'一二三四',duration:1},{t:2,by:'side',text:'一二三四五六七',duration:1}]))
  await store.generate('1123456789abcdef',digest,c('fake'),partner)
  assert.match(asked(),/導播不要笑\n7\n/)
  await store.redo(key,'script',digest,c('fake'))
  assert.equal(store.partnerOf(key),null)
}))
test('a script that leaves one of the two silent is asked for once more, then taken',()=>duo(async({store,calls})=>{
  assert.equal((await store.generate(key,digest,c('fake'),partner)).length,1)
  assert.equal(calls(),2)
  assert.equal(store.partnerOf(key),null)
},'[{"t":0,"by":"主播","text":"只有我"}]'))
test('the fill question tells who said what, and its lines keep their speaker',()=>duo(async({store,asked})=>{
  process.env.FAKE_AGENT_FILL='[{"t":7.5,"by":"賽評","text":"補一句"}]'
  try{
    const clips=await store.generate(key,{...digest,duration:20},c('fake'),partner)
    assert.deepEqual(clips.filter(l=>l.text==='補一句').map(l=>l.by),['side'])
    assert.match(asked(),/"by":"賽評","text":"牆沒動"/)
  }finally{delete process.env.FAKE_AGENT_FILL}
},duoScript,{...fillPrompt,duo:['雙人']}))
test('the shipped rules for two have every placeholder filled, and stay out of a solo race',()=>{
  const shipped=JSON.parse(readFileSync(defaultPromptTemplate,'utf8'))
  const text=renderPrompt(shipped,digest,c(),{partner,partnerSpeed:6})
  assert.ok(text.includes('冷面賽評') && text.includes('- 導播不要笑') && !/\{\{\w+\}\}/.test(text))
  assert.ok(!renderPrompt(shipped,digest,c()).includes('雙人轉播'))
})
test('a partner over http must be another card that exists',()=>duo(async({store})=>{
  await serve(store,async base=>{
    await post(`${base}/cards`,{name:'虎哥',agent:'fake',dub:'windows'})
    for(const bad of ['caster-1','ghost','../x',7])assert.equal((await post(base,{key,digest,caster:'caster-1',partner:bad})).status,400)
    const made=await (await post(base,{key,digest,caster:'caster-1',partner:'caster-2'})).json()
    assert.equal(made.partner.name,'虎哥')
    assert.equal((await (await fetch(`${base}/${key}`)).json()).partner.id,'caster-2')
  })
}))
test('no answer for the silences leaves the commentary as written',()=>filling(undefined,async({store,calls})=>{
  assert.deepEqual((await store.generate(key,digest,c('fake'))).map(l=>l.text),['x','起跑！'])
  assert.equal(calls(),2)
  assert.equal(store.cached(key),true)
}))
test('a prompt file from before the silences uses the shipped fill, and an empty fill turns it off',async()=>{
  await filling(fillers,async({store})=>{
    assert.equal((await store.generate(key,digest,c('fake'))).length,4)
  },testPrompt,defaultPromptTemplate)
  await filling(fillers,async({store,calls})=>{
    assert.equal((await store.generate(key,digest,c('fake'))).length,2)
    assert.equal(calls(),1)
  },{...testPrompt,fill:''},defaultPromptTemplate)
})
test('a chaos race brings its rules along with the data, in both questions',async()=>{
  const chaos={...digest,mode:'chaos'},file={template:['稿','{{digest}}'],chaos:['惡搞規則']}
  assert.equal(renderPrompt(file,chaos),'稿\n惡搞規則\n'+JSON.stringify(chaos))
  assert.equal(renderPrompt(file,digest),'稿\n'+JSON.stringify(digest),'racing does not need them')
  const shipped=JSON.parse(readFileSync(defaultPromptTemplate,'utf8'))
  assert.match(renderPrompt({...shipped,template:shipped.fill},chaos),/「藍方」和「紅方」/)
  // A prompt file from before chaos commentary takes the shipped rules.
  const {store,dir}=setup({},testPrompt,defaultPromptTemplate)
  process.env.FAKE_AGENT_LOG=join(dir,'prompt')
  try{await store.generate(key,chaos,c('fake'))}finally{delete process.env.FAKE_AGENT_LOG}
  const asked=readFileSync(join(dir,'prompt'),'utf8')
  assert.equal(asked.split(shipped.chaos[0]).length-1,2)
})
test('a long race may have more than a hundred lines',async()=>{
  const {store,dir}=setup()
  await store.generate(key,digest,c('fake'))
  writeFileSync(join(dir,'cache',key,'lines.json'),JSON.stringify(Array.from({length:101},(_,t)=>({t,text:'句'+t}))))
  const clips=await store.redo(key,'voice',digest,c('fake'))
  assert.equal(clips.at(-1).file,'100.mp3')
  assert.ok(store.file(key,'100.mp3'))
})
test('the shipped fill has every placeholder filled',()=>{
  const {fill}=JSON.parse(readFileSync(defaultPromptTemplate,'utf8'))
  const text=renderPrompt({template:fill},digest,c(),{gaps:'[空檔]',script:'[講稿]'})
  assert.ok(text.includes('[空檔]') && text.includes('[講稿]') && text.includes(JSON.stringify(digest)))
  assert.ok(!/\{\{\w+\}\}/.test(text))
})
test('the picked dub reaches the voice program',async()=>{
  const studio={provider:'voicestudio',speed:1.3}
  const {store,dir}=setup({dubs:{windows:{provider:'windows'},studio}})
  await store.generate(key,digest,c('fake','studio','c42da014'))
  const job=JSON.parse(readFileSync(join(dir,'cache',key,'speak-input.json'),'utf8'))
  assert.deepEqual(job.options,{...studio,profile_id:'c42da014',simplify:false})
})
test('a called race keeps its commentary whatever card is picked now',async()=>{
  const {store,calls,dir}=setup({dubs:{windows:{provider:'windows'},studio:{provider:'voicestudio'}}})
  const first=await store.generate(key,digest,c('fake'))
  unlinkSync(join(dir,'cache',key,'speak-input.json'))
  assert.deepEqual(await store.generate(key,digest,{...c('fake','studio','bbb',true),id:'other',name:'別人'}),first)
  assert.equal(existsSync(join(dir,'cache',key,'speak-input.json')),false)
  assert.equal(calls(),1)
  assert.deepEqual(JSON.parse(readFileSync(join(dir,'cache',key,'dub.json'),'utf8')).caster,{id:'t',name:'測試'})
})
test('another card voice is used when the race is voiced again',async()=>{
  const {store,calls,dir}=setup({dubs:{studio:{provider:'voicestudio'}}})
  const options=()=>JSON.parse(readFileSync(join(dir,'cache',key,'speak-input.json'),'utf8')).options
  await store.generate(key,digest,c('fake','studio','aaa'))
  assert.deepEqual(options(),{provider:'voicestudio',profile_id:'aaa',simplify:false})
  await store.redo(key,'voice',digest,c('fake','studio','bbb'))
  assert.deepEqual(options(),{provider:'voicestudio',profile_id:'bbb',simplify:false})
  assert.equal(calls(),1)
})
test('a card switches Simplified on or off',async()=>{
  const {store,dir}=setup({dubs:{studio:{provider:'voicestudio'}}})
  const options=()=>JSON.parse(readFileSync(join(dir,'cache',key,'speak-input.json'),'utf8')).options
  await store.generate(key,digest,c('fake','studio','aaa',true))
  assert.equal(options().simplify,true)
  await store.redo(key,'voice',digest,c('fake','studio','aaa',false))
  assert.equal(options().simplify,false)
})
test('status lists the Windows voices',async()=>{
  const {store}=setup({dubs:{windows:{provider:'windows'}}})
  const {dubs}=await store.status()
  assert.deepEqual(dubs[0].voices,[
    {id:'MSTTS_V110_zhTW_ZhiweiM',name:'Microsoft Zhiwei',language:'zh-TW',gender:'male'},
    {id:'MSTTS_V110_zhTW_YatingM',name:'Microsoft Yating',language:'zh-TW',gender:'female'}])
})
test('a card Windows voice is spoken',async()=>{
  const {store,dir}=setup({dubs:{windows:{provider:'windows'}}})
  const job=()=>JSON.parse(readFileSync(join(dir,'cache',key,'speak-input.json'),'utf8'))
  await store.generate(key,digest,c('fake','windows','MSTTS_V110_zhTW_ZhiweiM'))
  assert.equal(job().voice,'MSTTS_V110_zhTW_ZhiweiM')
  await store.redo(key,'voice',digest,c('fake','windows','MSTTS_V110_zhTW_YatingM'))
  assert.equal(job().voice,'MSTTS_V110_zhTW_YatingM')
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
    const {store}=setup({dubs:{studio:{provider:'voicestudio',url},gone:{provider:'voicestudio',url:'http://127.0.0.1:1'},
      fixed:{provider:'voicestudio',url,engine:'omnivoice'},windows:{provider:'windows'}}})
    const {dubs}=await store.status()
    assert.deepEqual(dubs[0],{name:'studio',provider:'voicestudio',found:true,model:{id:'cosyvoice',name:'CosyVoice 3'},
      voices:[{id:'3e2f195e',name:'狗狗工程師',language:'zh'}]})
    assert.deepEqual(dubs[1],{name:'gone',provider:'voicestudio',found:false,model:null,voices:[]})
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
    saved.dubs.studio.speed=2
    writeFileSync(file,JSON.stringify(saved))
    await store.status()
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
const put=(url,body)=>fetch(url,{method:'PUT',headers:{'content-type':'application/json'},body:JSON.stringify(body)})
test('avatar framing survives other card edits and stays within the photo',async()=>{
  const {store}=setup()
  await serve(store,async base=>{
    const url=base+'/cards/caster-1'
    const framing={zoom:.65,x:0,y:85}
    const response=await put(url,{agent:'fake',dub:'windows',framing})
    assert.equal(response.status,200)
    assert.deepEqual((await put(url,{name:'Test'}).then(r=>r.json())).framing,framing)
    for(const bad of [{zoom:0},{zoom:4},{x:-1},{y:101},{x:'50'}]){
      assert.equal((await put(url,{framing:{...framing,...bad}})).status,400)
    }
    assert.deepEqual(store.card('caster-1').framing,framing)
  })
})
test('a card is saved only with a configured agent, dub and a sane voice',async()=>{
  const {store,dir}=setup()
  await serve(store,async base=>{
    assert.equal((await put(`${base}/cards/caster-1`,{agent:'fake',dub:'nope'})).status,400)
    assert.equal((await put(`${base}/cards/caster-1`,{agent:'fake',dub:'windows',voice:'../x'})).status,400)
    assert.equal((await put(`${base}/cards/caster-1`,{agent:'fake',dub:'windows',simplify:'yes'})).status,400)
    assert.equal((await put(`${base}/cards/ghost`,{agent:'fake',dub:'windows'})).status,404)
    const saved=await (await put(`${base}/cards/caster-1`,{agent:'fake',dub:'voicestudio',voice:'abc',simplify:true})).json()
    assert.equal(saved.voice,'abc')
    // Who the caster is stays as written in the card.
    const card=JSON.parse(readFileSync(join(dir,'casters','caster-1','card.json'),'utf8'))
    assert.equal(card.persona,'測試主播')
    assert.equal(card.dub,'voicestudio')
  })
})
test('the prompt file host becomes the first card, and leaves the prompt file',async()=>{
  const {store,dir}=setup()
  const [card]=(await store.status()).cards
  assert.equal(card.id,'caster-1')
  assert.equal(card.persona,'測試主播')
  assert.equal(card.agent,'fake')
  assert.equal(JSON.parse(readFileSync(join(dir,'commentary-prompt.json'),'utf8')).host,undefined)
})
test('a failed voice keeps the script so the agent is not asked again',async()=>{
  const {store,calls,dir}=setup()
  const fail=join(dir,'fail')
  writeFileSync(fail,'')
  process.env.FAKE_TTS_FAIL=fail
  try{
    await assert.rejects(store.generate(key,digest,c('fake')))
    const clips=await store.generate(key,digest,c('fake'))
    assert.equal(clips.length,2)
    assert.equal(calls(),1)
  }finally{delete process.env.FAKE_TTS_FAIL}
})
test('rejects unknown agent and bad key',async()=>{
  const {store,calls}=setup()
  await serve(store,async base=>{
    assert.equal((await post(base,{key,digest,caster:'../x'})).status,400)
    assert.equal((await post(base,{key,digest,caster:'ghost'})).status,400)
    assert.equal((await post(base,{key:'../x',digest,caster:'caster-1'})).status,400)
    assert.equal((await fetch(`${base}/${key}/..%2Fcommentary.json`)).status,404)
  })
  assert.equal(calls(),0)
})
test('refuses other origins',async()=>{
  const {store}=setup()
  await serve(store,async base=>{
    assert.equal((await post(base,{key,digest,caster:'caster-1'},{origin:'http://evil.test'})).status,403)
  })
})
test('refuses requests whose Host is not this machine',async()=>{
  const {store,calls}=setup()
  await serve(store,async base=>{
    const status=await new Promise((resolve,reject)=>{
      const req=request(base,{method:'POST',headers:{'content-type':'application/json',host:'evil.test'}},res=>{res.resume();resolve(res.statusCode)})
      req.on('error',reject)
      req.end(JSON.stringify({key,digest,caster:'caster-1'}))
    })
    assert.equal(status,403)
  })
  assert.equal(calls(),0)
})
test('runs one agent at a time and turns other races away',async()=>{
  const {store,calls}=setup({agents:{fake:agent('sleep')},timeoutSec:2})
  const first=store.generate(key,digest,c('fake'))
  await assert.rejects(store.generate('fedcba9876543210',digest,c('fake')),/忙線/)
  await assert.rejects(first,/逾時/)
  assert.equal(calls(),1)
})
test('a race nobody waits for any more gives way to the next, and keeps its script',async()=>{
  const {store,dir,calls}=setup()
  const other='fedcba9876543210',left=new AbortController()
  mkdirSync(join(dir,'cache',key),{recursive:true})
  writeFileSync(join(dir,'cache',key,'lines.json'),JSON.stringify(Array.from({length:20},(_,t)=>({t,text:'句'+t}))))
  process.env.FAKE_TTS_SLOW='500'
  try{
    const first=store.generate(key,digest,c('fake'),null,left.signal)
    const stopped=assert.rejects(first,/讓位/)
    await assert.rejects(store.generate(other,digest,c('fake')),/忙/)
    left.abort()
    delete process.env.FAKE_TTS_SLOW
    assert.equal((await store.generate(other,digest,c('fake'))).length,2)
    await stopped
  }finally{delete process.env.FAKE_TTS_SLOW}
  assert.equal(store.cached(key),false)
  assert.equal(store.hasLines(key),true)
  // Asked for again, only its voice is made.
  const asked=calls()
  assert.equal((await store.generate(key,digest,c('fake'))).length,20)
  assert.equal(calls(),asked)
})
test('a page that closes its request stops waiting, and one that comes back waits again',async()=>{
  const {store}=setup()
  process.env.FAKE_TTS_SLOW='700'
  try{await serve(store,async base=>{
    const left=new AbortController(),ask=(key,signal)=>fetch(base,{method:'POST',signal,headers:{'content-type':'application/json'},body:JSON.stringify({key,digest,caster:'caster-1'})})
    const first=assert.rejects(ask(key,left.signal))
    await new Promise(resolve=>setTimeout(resolve,300))
    left.abort()
    await first
    const back=ask(key)
    await new Promise(resolve=>setTimeout(resolve,100))
    const busy=await ask('fedcba9876543210')
    assert.equal(busy.ok,false)
    assert.match((await busy.json()).error,/忙/)
    assert.equal((await back).status,200)
  })}finally{delete process.env.FAKE_TTS_SLOW}
})
test('a script with no usable lines is not cached',async()=>{
  const {store,dir}=setup({agents:{fake:agent('blank')}})
  await assert.rejects(store.generate(key,digest,c('fake')),/沒有台詞/)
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
    const res=await post(base,{key,digest,caster:'caster-1'})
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
    store.saveCard('caster-1',{agent:'ghost',dub:'windows',voice:null,simplify:null})
    const res=await post(base,{key,digest,caster:'caster-1'})
    assert.equal(res.status,502)
    assert.ok((await res.json()).error)
  })
})
test('timeout kills the agent',async()=>{
  const {store}=setup({agents:{fake:agent('sleep')},timeoutSec:1})
  const begin=Date.now()
  await assert.rejects(store.generate(key,digest,c('fake')),/逾時/)
  assert.ok(Date.now()-begin<5000)
})
test('merge writes full.mp3 from schedule, starting at the opening',async()=>{
  const {store,dir}=setup()
  const clips=await store.generate(key,digest,c('fake'))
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

const record={version:1,savedAt:'2026-12-22T00:00:00.000Z',config:{version:'r1',seed:7,laps:2,cars:[{model:'a'}]},results:[]}
const enc=value=>new TextEncoder().encode(typeof value==='string'?value:JSON.stringify(value))
async function voicedRace(store){
  const recordKey=await raceKey(record.config)
  await store.generate(recordKey,digest,c('fake'))
  return recordKey
}

test('a race is packed with its commentary, without full.mp3',async()=>{
  const {store,dir}=setup()
  assert.equal(await store.pack(record),null)
  const recordKey=await voicedRace(store)
  writeFileSync(join(dir,'cache',recordKey,'full.mp3'),'merged')
  const names=(await unzip(await store.pack(record))).map(e=>e.name)
  assert.equal(names[0],'record.json')
  assert.ok(names.includes('commentary/script.json') && names.includes('commentary/lines.json') && names.includes('commentary/dub.json'))
  assert.ok(names.includes('commentary/00.mp3'))
  assert.ok(!names.some(n=>n.endsWith('full.mp3') || n.endsWith('speak-input.json')))
})

test('an imported pack replaces the cache under its record key and keeps its voice',async()=>{
  const from=setup()
  const recordKey=await voicedRace(from.store)
  const pack=await from.store.pack(record)
  const to=setup()
  assert.deepEqual(await to.store.importPack(pack),{key:recordKey,commentary:true})
  assert.ok(to.store.cached(recordKey))
  // Another dub is picked on this machine: the imported voice is still used, and nothing is asked.
  const clips=await to.store.generate(recordKey,digest,c('fake','studio','someone'))
  assert.deepEqual(clips,JSON.parse(readFileSync(join(from.dir,'cache',recordKey,'script.json'),'utf8')))
  assert.equal(to.calls(),0)
})

test('a pack without commentary imports nothing, a broken one is refused',async()=>{
  const {store}=setup()
  assert.equal((await store.importPack(zip([{name:'record.json',data:enc(record)}]))).commentary,false)
  await assert.rejects(store.importPack(zip([{name:'commentary/script.json',data:enc([])}])),/record\.json/)
  const script=[{t:0,text:'GO',file:'00.mp3',duration:1}]
  await assert.rejects(store.importPack(zip([{name:'record.json',data:enc(record)},{name:'commentary/script.json',data:enc(script)}])),/對不起來/)
  // Only the known file names are taken, so a name cannot climb out of the cache.
  const {key:k}=await store.importPack(zip([{name:'record.json',data:enc(record)},{name:'commentary/script.json',data:enc(script)},
    {name:'commentary/00.mp3',data:enc('x')},{name:'commentary/../../evil.mp3',data:enc('x')}]))
  assert.ok(store.cached(k))
})

test('pack and import over http',async()=>{
  const from=setup()
  const recordKey=await voicedRace(from.store)
  await serve(from.store,async base=>{
    assert.deepEqual(await (await fetch(`${base}/${recordKey}`)).json(),{cached:true,lines:true,caster:{id:'t',name:'測試'}})
    const res=await post(`${base}/pack`,{record})
    assert.equal(res.headers.get('content-type'),'application/zip')
    const pack=new Uint8Array(await res.arrayBuffer())
    assert.equal((await post(`${base}/pack`,{record:{...record,config:{...record.config,seed:8}}})).status,404)
    const to=setup()
    await serve(to.store,async other=>{
      const imported=await fetch(`${other}/import`,{method:'POST',headers:{'content-type':'application/zip'},body:pack})
      assert.deepEqual(await imported.json(),{key:recordKey,commentary:true})
      const broken=await fetch(`${other}/import`,{method:'POST',headers:{'content-type':'application/zip'},body:'nope'})
      assert.equal(broken.status,400)
    })
  })
})

const studio={dubs:{windows:{provider:'windows'},studio:{provider:'voicestudio'}}}
const provider=dir=>JSON.parse(readFileSync(join(dir,'cache',key,'speak-input.json'),'utf8')).options.provider

test('redo voice keeps the script and voices it with the dub picked now',async()=>{
  const {store,calls,dir}=setup(studio)
  await store.generate(key,digest,c('fake'))
  writeFileSync(join(dir,'cache',key,'full.mp3'),'old')
  writeFileSync(join(dir,'cache',key,'lines.json'),JSON.stringify([{t:0,text:'改過的稿'}]))
  const clips=await store.redo(key,'voice',digest,c('fake','studio'))
  assert.equal(calls(),1)
  assert.equal(provider(dir),'voicestudio')
  assert.deepEqual(clips.map(c=>c.text),['改過的稿'])
  assert.equal(existsSync(join(dir,'cache',key,'full.mp3')),false)
  assert.equal(existsSync(join(dir,'cache',key+'.redo')),false)
})

test('redo script asks the agent again',async()=>{
  const {store,calls,dir}=setup()
  await store.generate(key,digest,c('fake'))
  writeFileSync(join(dir,'cache',key,'dub.json'),JSON.stringify({dub:'windows',imported:true}))
  writeFileSync(join(dir,'cache',key,'lines.json'),JSON.stringify([{t:0,text:'舊稿'}]))
  const clips=await store.redo(key,'script',digest,c('fake'))
  assert.equal(calls(),2)
  assert.deepEqual(clips.map(c=>c.text),['x','起跑！'])
  assert.equal(JSON.parse(readFileSync(join(dir,'cache',key,'dub.json'),'utf8')).imported,undefined)
})

test('a failed redo keeps the commentary there was',async()=>{
  const {store,dir}=setup()
  const before=await store.generate(key,digest,c('fake'))
  const fail=join(dir,'fail')
  writeFileSync(fail,'')
  process.env.FAKE_TTS_FAIL=fail
  try{await assert.rejects(store.redo(key,'script',digest,c('fake')))}
  finally{delete process.env.FAKE_TTS_FAIL}
  assert.deepEqual(await store.generate(key,digest,c('fake')),before)
  assert.equal(existsSync(join(dir,'cache',key+'.redo')),false)
})

test('redo voice needs a script, and a bad redo is refused over http',async()=>{
  const {store}=setup()
  await assert.rejects(store.redo(key,'voice',digest,c('fake')),/講稿/)
  await serve(store,async base=>{
    assert.equal((await post(base,{key,digest,caster:'caster-1',redo:'all'})).status,400)
    assert.deepEqual(await (await fetch(`${base}/${key}`)).json(),{cached:false,lines:false,caster:null})
  })
})


test('cards are made and rewritten from the page, and must fit',async()=>{
  const {store,dir}=setup()
  await serve(store,async base=>{
    const made=await (await post(`${base}/cards`,{name:' 小貓 ',persona:'冷靜',gags:['喵',' '],agent:'fake',dub:'windows'})).json()
    assert.equal(made.id,'caster-2')
    assert.deepEqual([made.name,made.gags],['小貓',['喵']])
    assert.equal((await post(`${base}/cards`,{name:'',agent:'fake',dub:'windows'})).status,400)
    assert.equal((await post(`${base}/cards`,{name:'x'.repeat(21),agent:'fake',dub:'windows'})).status,400)
    assert.equal((await post(`${base}/cards`,{name:'貓',agent:'nope',dub:'windows'})).status,400)
    const edited=await (await put(`${base}/cards/caster-2`,{persona:'改過'})).json()
    assert.deepEqual([edited.name,edited.persona,edited.agent],['小貓','改過','fake'])
    assert.equal(JSON.parse(readFileSync(join(dir,'casters','caster-2','card.json'),'utf8')).persona,'改過')
  })
})

// The smallest PNG there is: one transparent pixel.
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=','base64')
test('imageType goes by the first bytes',()=>{
  assert.equal(imageType(png),'png')
  assert.equal(imageType(Buffer.from([0xff,0xd8,0xff,0xe0])),'jpg')
  assert.equal(imageType(Buffer.from('RIFF\0\0\0\0WEBPVP8 ')),'webp')
  assert.equal(imageType(Buffer.from('<svg onload=x>')),null)
})
test('a card avatar is uploaded, served, replaced and removed',async()=>{
  const {store,dir}=setup()
  await serve(store,async base=>{
    const upload=body=>fetch(`${base}/cards/caster-1/avatar`,{method:'PUT',headers:{'content-type':'application/octet-stream'},body})
    assert.equal((await upload('<svg/>')).status,400)
    const card=await (await upload(png)).json()
    assert.match(card.avatar,/^\/api\/commentary\/cards\/caster-1\/avatar\?v=\d+$/)
    const got=await fetch(`${base}/cards/caster-1/avatar`)
    assert.equal(got.headers.get('content-type'),'image/png')
    assert.deepEqual(Buffer.from(await got.arrayBuffer()),png)
    await upload(Buffer.from([0xff,0xd8,0xff,0xe0,1,2,3]))
    assert.deepEqual(readdirSync(join(dir,'casters','caster-1')).sort(),['avatar.jpg','card.json'])
    const removed=await (await fetch(`${base}/cards/caster-1/avatar`,{method:'DELETE'})).json()
    assert.equal(removed.avatar,null)
    assert.equal((await fetch(`${base}/cards/caster-1/avatar`)).status,404)
  })
})
test('a deleted card is gone, and the races it called keep their commentary',async()=>{
  const {store,dir}=setup()
  await serve(store,async base=>{
    await post(base,{key,digest,caster:'caster-1'})
    assert.equal((await fetch(`${base}/cards/caster-1`,{method:'DELETE'})).status,200)
    assert.equal(existsSync(join(dir,'casters','caster-1')),false)
    assert.equal((await fetch(`${base}/cards/caster-1`,{method:'DELETE'})).status,404)
    const replay=await post(base,{key,digest,caster:'caster-1'})
    assert.equal(replay.status,200)
  })
})

test('the defaults the config once held move onto the cards, then out of the config',async()=>{
  const {store,dir,file}=setup({voice:'Microsoft Yating',dubs:{windows:{provider:'windows'},studio:{provider:'voicestudio',profile_id:'p1',language:'zh',simplify:true,speed:1}}})
  const write=(id,card)=>{
    mkdirSync(join(dir,'casters',id),{recursive:true})
    writeFileSync(join(dir,'casters',id,'card.json'),JSON.stringify(card))
  }
  write('win',{name:'甲'})
  write('studio',{name:'乙',dub:'studio'})
  write('set',{name:'丙',agent:'fake',dub:'studio',voice:'mine',simplify:false})
  const {cards}=await store.status()
  const kit=id=>{const {agent,dub,voice,simplify}=cards.find(c=>c.id===id);return {agent,dub,voice,simplify}}
  assert.deepEqual(kit('win'),{agent:'fake',dub:'windows',voice:'MSTTS_V110_zhTW_YatingM',simplify:false})
  assert.deepEqual(kit('studio'),{agent:'fake',dub:'studio',voice:'p1',simplify:true})
  assert.deepEqual(kit('set'),{agent:'fake',dub:'studio',voice:'mine',simplify:false})
  const config=JSON.parse(readFileSync(file,'utf8'))
  assert.equal('agent' in config || 'voice' in config,false)
  assert.deepEqual(config.dubs.studio,{provider:'voicestudio',speed:1})
})

test('a voice that keeps making lines is waited for, and its progress is told',async()=>{
  // Each line comes within the timeout, though all of them together take longer.
  const {store,dir}=setup({timeoutSec:1})
  mkdirSync(join(dir,'cache',key),{recursive:true})
  const lines=Array.from({length:5},(_,i)=>({t:i,text:'句'+i}))
  writeFileSync(join(dir,'cache',key,'lines.json'),JSON.stringify(lines))
  process.env.FAKE_TTS_SLOW='400'
  try{
    assert.deepEqual(store.progress(key),{phase:null})
    const made=store.generate(key,digest,c('fake'))
    const seen=[]
    while(seen.at(-1)?.phase!==null){
      await new Promise(resolve=>setTimeout(resolve,150))
      seen.push(store.progress(key))
    }
    assert.equal((await made).length,5)
    const voicing=seen.filter(p=>p.phase==='voice')
    assert.ok(voicing.length>1)
    assert.ok(voicing.every(p=>p.total===5 && p.done<=5))
    assert.ok(voicing.some(p=>p.done>0 && p.done<5))
  }finally{delete process.env.FAKE_TTS_SLOW}
})
test('a voice with no new line for the timeout is stopped',async()=>{
  const {store,dir}=setup({timeoutSec:1})
  mkdirSync(join(dir,'cache',key),{recursive:true})
  writeFileSync(join(dir,'cache',key,'lines.json'),JSON.stringify([{t:0,text:'句'}]))
  process.env.FAKE_TTS_SLOW='3000'
  try{await assert.rejects(store.generate(key,digest,c('fake')),/1 秒沒有進度/)}
  finally{delete process.env.FAKE_TTS_SLOW}
})
