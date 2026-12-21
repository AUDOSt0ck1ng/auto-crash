// Live commentary served by the Vite dev and preview servers. The page sends a digest of a race
// it has already simulated; this asks the local coding agent for a script, voices each line with
// the Windows voice or a VoiceStudio backend (through uv) and keeps the result under data/commentary/<race key>/, so replays of the
// same race never ask an agent again. Which programs run is set only in data/commentary.json.
import {spawn,spawnSync} from 'node:child_process'
import {existsSync,mkdirSync,readFileSync,readdirSync,writeFileSync,createReadStream,rmSync,renameSync} from 'node:fs'
import {dirname,isAbsolute,join,resolve} from 'node:path'
import {tmpdir} from 'node:os'
import {schedule,raceKey} from './commentary.ts'
import {zip,unzip} from './zip.ts'

export const defaultFile='data/commentary.json'
export const defaultRoot='data/commentary'
export const defaultPromptFile='data/commentary-prompt.json'
const keyPattern=/^[0-9a-f]{16}$/
const clipPattern=/^(\d{2}|full)\.mp3$/
const maxBody=1<<18
// A race exported with its commentary: record.json and commentary/ holding these files. full.mp3 is
// left out: it is only the clips joined, and is made again on request.
const packPattern=/^(\d{2}\.mp3|script\.json|lines\.json|dub\.json)$/
const maxPack=64<<20

export const defaults={
  agent:'claude',
  agents:{
    claude:{command:'claude',args:['-p','--output-format','text','--tools','','--no-session-persistence']},
    codex:{command:'codex',args:['exec','--skip-git-repo-check','--ephemeral','-s','read-only','-']}
  },
  tts:{command:'uv',args:['run','tools/commentary_tts.py']},
  // 配音: the page picks one of these; each is handed to the tts program as its options.
  dubs:{
    windows:{provider:'windows'},
    voicestudio:{provider:'voicestudio',url:'http://127.0.0.1:3900'}
  },
  voice:'Microsoft Zhiwei',
  rate:'+40%',
  timeoutSec:180
}

// Finds the last JSON array of {t,text} in an agent's answer: answers may wrap it in prose or a
// code fence, and some agents echo the prompt, whose example comes first.
export function extractLines(text){
  const found=[]
  for(let start=text.indexOf('[');start>=0;start=text.indexOf('[',start+1)){
    let depth=0,quoted=false,escaped=false
    for(let i=start;i<text.length;i++){
      const ch=text[i]
      if(quoted){
        if(escaped)escaped=false
        else if(ch==='\\')escaped=true
        else if(ch==='"')quoted=false
      }else if(ch==='"')quoted=true
      else if(ch==='[')depth++
      else if(ch===']' && !--depth){
        try{
          const value=JSON.parse(text.slice(start,i+1))
          if(Array.isArray(value) && value.length && value.every(l=>l && typeof l.t==='number' && typeof l.text==='string'))found.push(value)
        }catch{}
        break
      }
    }
  }
  if(!found.length)throw Error('主播的講稿看不懂')
  return found.at(-1).map(({t,text})=>({t,text}))
}

// t runs from -opening (the opening, before GO) to the last finish.
export const opening=30
export function cleanLines(lines,duration){
  return lines
    .map(({t,text})=>({t:Math.min(duration,Math.max(-opening,Number(t)||0)),text:String(text).trim().slice(0,60)}))
    .filter(l=>l.text)
    .sort((a,b)=>a.t-b.t)
}

// The whole prompt, caster included, lives in the prompt file, never in this program. The caster is
// file.host: {name, persona, gags}, so a caster's gags go with them.
// template is a string or an array of lines; {{name}}, {{persona}}, {{gags}} (the host's gags, a
// string or an array written one per line with a leading dash), {{duration}} (seconds from GO to the
// last finish), {{opening}} (the most seconds of opening before GO, as negative t), {{maxChars}} (a
// speech budget of 3 characters a second) and {{digest}} (the race as JSON) are filled in.
export function renderPrompt(file,digest){
  const template=Array.isArray(file.template)?file.template.join('\n'):String(file.template??'')
  const host=file.host??{}
  const gags=Array.isArray(host.gags)?host.gags.map(g=>'- '+g).join('\n'):String(host.gags??'')
  const values={name:host.name??'',persona:host.persona??'',gags,duration:digest.duration,opening,maxChars:Math.floor(digest.duration*3),digest:JSON.stringify(digest)}
  return template.replace(/\{\{(\w+)\}\}/g,(match,name)=>Object.hasOwn(values,name)?String(values[name]):match)
}

const quote=arg=>/^[\w\-.:\\/=+@%]+$/.test(arg)?arg:`"${arg.replace(/"/g,'\\"')}"`
// Runs a configured program with input on stdin. On Windows it goes through the shell, so npm's
// .cmd shims (codex) work; the whole tree is killed on timeout.
function run({command,args=[]},input,{cwd,timeoutSec}){
  return new Promise((resolve,reject)=>{
    const windows=process.platform==='win32'
    const child=windows?spawn([command,...args].map(quote).join(' '),{cwd,shell:true,windowsHide:true})
      :spawn(command,args,{cwd})
    let out='',err='',done=false
    const finish=(error,value)=>{
      if(done)return
      done=true
      clearTimeout(timer)
      error?reject(error):resolve(value)
    }
    const timer=setTimeout(()=>{
      if(windows)spawnSync('taskkill',['/pid',String(child.pid),'/T','/F'],{windowsHide:true})
      else child.kill('SIGKILL')
      finish(Error(`${command} 逾時（${timeoutSec} 秒）`))
    },timeoutSec*1000)
    child.stdout.setEncoding('utf8').on('data',d=>{out+=d})
    child.stderr.setEncoding('utf8').on('data',d=>{err+=d})
    child.on('error',error=>finish(Error(`${command} 無法執行：${error.message}`)))
    child.on('close',code=>code===0?finish(null,out):finish(Error(`${command} 結束代碼 ${code}：${err.trim().slice(-300)}`)))
    child.stdin.on('error',()=>{})
    child.stdin.end(input,'utf8')
  })
}

function exists(command){
  if(isAbsolute(command) || command.includes('/') || command.includes('\\'))return existsSync(command)
  return spawnSync(process.platform==='win32'?'where':'which',[command],{windowsHide:true}).status===0
}

const voicePattern=/^[\w-]{1,64}$/
// Windows voices are there on Windows, listed by the tts program's `voices` command with the
// configured `voice` picked; a VoiceStudio is there when its server answers, and its voices are the
// profiles saved in it (GET /profiles). Either way the page picks a voice without editing files.
async function probe(options,settings,windowsVoices){
  const provider=options.provider??'windows'
  if(provider==='windows'){
    const voices=await windowsVoices().catch(()=>[])
    const wanted=String(settings.voice??'').toLowerCase()
    const voice=voices.find(v=>v.id===settings.voice)??voices.find(v=>wanted && v.name.toLowerCase().includes(wanted))
    return {provider,found:process.platform==='win32',voice:voice?.id??null,voices}
  }
  const simplify=options.simplify===true
  try{
    const profiles=await studioGet(options,'/profiles',1500)
    return {provider,found:true,simplify,model:await studioModel(options),
      voice:options.profile_id??null,
      voices:profiles.filter(p=>voicePattern.test(p?.id))
        .map(p=>({id:p.id,name:String(p.name??p.id),...typeof p.language==='string'&&p.language?{language:p.language}:{}}))}
  }catch{return {provider,found:false,simplify,model:null,voices:[]}}
}
async function studioGet(options,path,ms){
  const headers=options.apiKey?{authorization:`Bearer ${options.apiKey}`}:{}
  const res=await fetch(new URL(path,options.url),{headers,signal:AbortSignal.timeout(ms)})
  if(!res.ok)throw Error(path)
  return res.json()
}
// The model that generates a VoiceStudio voice: the configured engine, else VoiceStudio's active one
// (GET /engines/tts, about 2 s to answer); its name is the display name up to the bracketed details.
async function studioModel(options){
  const engines=await studioGet(options,'/engines/tts',5000).catch(()=>null)
  const id=options.engine??engines?.active??null
  if(!id)return null
  const display=engines?.backends?.find(b=>b?.id===id)?.display_name
  return {id,name:display?String(display).replace(/\s*\(.*$/,''):id}
}
// A voice picked on the page replaces the configured one (Windows: settings.voice; VoiceStudio:
// profile_id), and so does the page's 轉簡體 switch (null keeps the config's simplify). The cache
// records what was used, so a change re-voices the race. A picked VoiceStudio voice's own language
// applies, not the configured one.
function voiced(options,voice,simplify=null){
  if((options.provider??'windows')==='windows')return {options,record:{voice:voice||null},windowsVoice:voice||null}
  if(options.provider!=='voicestudio')return {options,record:{voice:null}}
  let used=options
  if(voice){
    const {language,...rest}=used
    used={...rest,profile_id:voice}
  }
  if(typeof simplify==='boolean')used={...used,simplify}
  return {options:used,record:{voice:voice||null,simplify:used.simplify===true}}
}

export function openCommentary({file=defaultFile,promptFile=defaultPromptFile,root=defaultRoot}={}){
  const pending=new Map()
  // What each dub offers is looked up once (the server starts it; Windows voices take about a second
  // through uv, VoiceStudio's model about two) and kept until the page asks to look again, or the
  // dub's settings change. A VoiceStudio that did not answer counts as unused until then too.
  const probes=new Map()
  function dubStatus(name,options,settings,refresh){
    const key=JSON.stringify([options,settings.voice])
    const kept=probes.get(name)
    if(!refresh && kept?.key===key)return kept.result
    const result=probe(options,settings,windowsVoices)
    probes.set(name,{key,result})
    return result
  }
  // Whether a program is installed (`where`, about 0.1 s each), kept the same way.
  const installed=new Map()
  const found=(command,refresh)=>{
    if(refresh || !installed.has(command))installed.set(command,exists(command))
    return installed.get(command)
  }
  let windowsList=null
  const windowsVoices=()=>{
    const settings=config()
    windowsList??=run({command:settings.tts.command,args:[...settings.tts.args,'voices']},'{}',{cwd:process.cwd(),timeoutSec:30})
      .then(out=>JSON.parse(out.slice(out.indexOf('[')))
        .filter(v=>voicePattern.test(v?.id)).map(v=>({id:v.id,name:String(v.name??v.id),language:String(v.language??''),gender:v.gender})))
      .catch(error=>{windowsList=null;throw error})
    return windowsList
  }
  function config(){
    if(!existsSync(file)){
      mkdirSync(dirname(file),{recursive:true})
      writeFileSync(file,JSON.stringify(defaults,null,2)+'\n')
    }
    const saved=JSON.parse(readFileSync(file,'utf8'))
    return {...defaults,...saved,agents:saved.agents??defaults.agents,tts:saved.tts??defaults.tts,dubs:saved.dubs??defaults.dubs}
  }
  function promptText(digest){
    if(!existsSync(promptFile))throw Error('缺少提示詞檔：'+resolve(promptFile))
    return renderPrompt(JSON.parse(readFileSync(promptFile,'utf8')),digest)
  }
  const folder=key=>join(root,key)
  const scriptFile=key=>join(folder(key),'script.json')
  // Which 配音 voiced the cached clips; races voiced before there was a choice used Windows.
  const dubFile=key=>join(folder(key),'dub.json')
  const dubOf=key=>existsSync(dubFile(key))?JSON.parse(readFileSync(dubFile(key),'utf8')):{dub:'windows'}
  // Races voiced before the 轉簡體 switch have no simplify in dub.json: they keep their clips.
  // An imported race keeps the voice it came with, whatever this machine would voice it with.
  const sameDub=(a,b)=>a.imported===true || a.dub===b.dub && (a.voice??null)===(b.voice??null) && (a.simplify===undefined || a.simplify===b.simplify)
  async function create(key,digest,agent,dub,voice,simplify){
    const settings=config()
    const program=settings.agents[agent]
    if(!program)throw Error('未設定的主播：'+agent)
    if(!settings.dubs[dub])throw Error('未設定的配音：'+dub)
    const {options,record,windowsVoice}=voiced(settings.dubs[dub],voice,simplify)
    const agentRun={cwd:tmpdir(),timeoutSec:settings.timeoutSec}
    const text=promptText(digest)
    const ask=()=>run(program,text,agentRun)
    const read=text=>{
      const lines=cleanLines(extractLines(text),digest.duration)
      if(!lines.length)throw Error('主播沒有台詞')
      return lines
    }
    // Only an answer that cannot be read is asked again; a missing or timed-out agent is not.
    // The script cost tokens: keep it, so a voice failure retries only the voice.
    const linesFile=join(folder(key),'lines.json')
    let lines
    if(existsSync(linesFile))lines=JSON.parse(readFileSync(linesFile,'utf8'))
    else{
      const first=await ask()
      try{lines=read(first)}catch{lines=read(await ask())}
      writeFileSync(linesFile,JSON.stringify(lines))
    }
    const job={voice:windowsVoice??settings.voice,rate:settings.rate,options,lines}
    const speak={command:settings.tts.command,args:[...settings.tts.args,'speak',resolve(folder(key))]}
    const out=await run(speak,JSON.stringify(job),{cwd:process.cwd(),timeoutSec:settings.timeoutSec})
    const clips=JSON.parse(out.slice(out.indexOf('[')))
    writeFileSync(dubFile(key),JSON.stringify({dub,...record}))
    writeFileSync(scriptFile(key),JSON.stringify(clips))
    return clips
  }
  return {
    config,
    async status({refresh=false}={}){
      const settings=config()
      if(refresh){
        windowsList=null
        installed.clear()
      }
      return {enabled:true,agent:settings.agent,
        agents:Object.entries(settings.agents).map(([name,program])=>({name,found:found(program.command)})),
        dubs:await Promise.all(Object.entries(settings.dubs).map(async([name,options])=>({name,...await dubStatus(name,options,settings,refresh)}))),
        tts:found(settings.tts.command),configFile:resolve(file),
        prompt:existsSync(promptFile),promptFile:resolve(promptFile)}
    },
    generate(key,digest,agent,dub='windows',voice=null,simplify=null){
      if(!pending.has(key) && existsSync(scriptFile(key))){
        const wanted={dub,...voiced(config().dubs[dub]??{},voice,simplify).record}
        if(sameDub(dubOf(key),wanted))return Promise.resolve(JSON.parse(readFileSync(scriptFile(key),'utf8')))
        // Another 配音 was picked: voice the kept lines again (lines.json stays, so no agent is asked).
        rmSync(scriptFile(key))
        rmSync(join(folder(key),'full.mp3'),{force:true})
      }
      // One agent at a time: a burst of skipped races must not start a burst of agents.
      if(pending.size && !pending.has(key))return Promise.reject(Error('主播忙線中，這場先不轉播'))
      if(!pending.has(key)){
        mkdirSync(folder(key),{recursive:true})
        pending.set(key,create(key,digest,agent,dub,voice,simplify).finally(()=>pending.delete(key)))
      }
      return pending.get(key)
    },
    async merge(key){
      const out=join(folder(key),'full.mp3')
      if(existsSync(out))return out
      if(!existsSync(scriptFile(key)))throw Error('沒有這場的講稿')
      // The track starts with the first line, which is before GO when there is an opening.
      const scheduled=schedule(JSON.parse(readFileSync(scriptFile(key),'utf8')))
      const first=Math.min(0,...scheduled.map(s=>s.start))
      const slots=scheduled.map(({file,start})=>({file,start:start-first}))
      const settings=config()
      await run({command:settings.tts.command,args:[...settings.tts.args,'merge',resolve(folder(key)),resolve(out)]},JSON.stringify(slots),
        {cwd:process.cwd(),timeoutSec:settings.timeoutSec})
      return out
    },
    cached:key=>existsSync(scriptFile(key)),
    // One file holding the race and its cached commentary, so another machine replays it with the same voice.
    async pack(record){
      const key=await raceKey(record.config)
      if(pending.has(key) || !existsSync(scriptFile(key)))return null
      const files=readdirSync(folder(key)).filter(name=>packPattern.test(name)).sort()
      return zip([{name:'record.json',data:new TextEncoder().encode(JSON.stringify(record,null,2))},
        ...files.map(name=>({name:'commentary/'+name,data:readFileSync(join(folder(key),name))}))])
    },
    // Takes a pack's commentary into the cache under the key of its own record.json, replacing what
    // was there. Returns the key, and whether the pack had commentary.
    async importPack(bytes){
      const entries=await unzip(bytes,maxPack)
      const recordEntry=entries.find(e=>e.name==='record.json')
      if(!recordEntry)throw Error('壓縮檔裡沒有 record.json')
      let record
      try{record=JSON.parse(new TextDecoder().decode(recordEntry.data))}catch{throw Error('record.json 格式錯誤')}
      if(!record?.config || typeof record.config!=='object')throw Error('record.json 缺少比賽設定')
      const key=await raceKey(record.config)
      const files=new Map(entries.filter(e=>e.name.startsWith('commentary/') && packPattern.test(e.name.slice(11))).map(e=>[e.name.slice(11),e.data]))
      if(!files.size)return {key,commentary:false}
      let script
      try{script=JSON.parse(new TextDecoder().decode(files.get('script.json')))}catch{throw Error('實況講稿 script.json 缺少或格式錯誤')}
      if(!Array.isArray(script) || !script.length || !script.every(c=>c && Number.isFinite(c.t) && Number.isFinite(c.duration) && typeof c.text==='string'
        && typeof c.file==='string' && /^\d{2}\.mp3$/.test(c.file) && files.has(c.file)))throw Error('實況講稿和音檔對不起來')
      if(pending.has(key))throw Error('這場的實況正在生成，稍後再匯入')
      let dub={dub:'windows'}
      try{if(files.has('dub.json'))dub=JSON.parse(new TextDecoder().decode(files.get('dub.json')))}catch{}
      files.set('dub.json',new TextEncoder().encode(JSON.stringify({...dub,imported:true})))
      // Written aside first, so a failure leaves the old cache as it was.
      const temp=folder(key)+'.import'
      rmSync(temp,{recursive:true,force:true})
      mkdirSync(temp,{recursive:true})
      for(const [name,data] of files)writeFileSync(join(temp,name),data)
      rmSync(folder(key),{recursive:true,force:true})
      renameSync(temp,folder(key))
      return {key,commentary:true}
    },
    file(key,name){
      const path=join(folder(key),name)
      return keyPattern.test(key) && clipPattern.test(name) && existsSync(path)?path:null
    }
  }
}

function raw(req,limit){
  return new Promise((resolve,reject)=>{
    let size=0
    const chunks=[]
    req.on('data',chunk=>{
      size+=chunk.length
      if(size>limit)reject(Error('too large'))
      else chunks.push(chunk)
    })
    req.on('end',()=>resolve(Buffer.concat(chunks)))
    req.on('error',reject)
  })
}
const body=async(req,limit=maxBody)=>JSON.parse((await raw(req,limit)).toString('utf8')||'{}')
function send(res,status,data){
  res.statusCode=status
  res.setHeader('content-type','application/json; charset=utf-8')
  res.setHeader('cache-control','no-store')
  res.end(JSON.stringify(data))
}
const localHost=host=>['localhost','127.0.0.1','[::1]'].includes(URL.parse('http://'+(host??''))?.hostname)
const url=(key,file)=>`/api/commentary/${key}/${file}`
const validDigest=d=>d && typeof d==='object' && Number.isFinite(d.duration) && d.duration>0

// Handles a request whose URL is relative to /api/commentary.
export async function handle(store,req,res){
  // Only this machine's own page: another site's request, or a rebound DNS name, must not run agents.
  const origin=req.headers.origin
  if(!localHost(req.headers.host) || origin && URL.parse(origin)?.host!==req.headers.host)return send(res,403,{error:'forbidden'})
  const path=(req.url??'/').split('?')[0]
  const parts=path.split('/').filter(Boolean)
  let input
  try{
    // A pack is a zip, not JSON; a pack request carries a whole race record.
    if(req.method==='POST' && path==='/import')input=new Uint8Array(await raw(req,maxPack))
    else if(req.method==='POST')input=await body(req,path==='/pack'?maxPack:maxBody)
  }catch{return send(res,400,{error:'invalid'})}
  try{
    if(req.method==='GET' && parts.length===1 && parts[0]==='status'){
      const refresh=new URLSearchParams((req.url??'').split('?')[1]??'').has('refresh')
      return send(res,200,await store.status({refresh}))
    }
    if(req.method==='POST' && !parts.length){
      const {key,digest,agent,dub='windows',voice=null,simplify=null}=input && typeof input==='object'?input:{}
      const settings=store.config()
      if(!keyPattern.test(key) || !validDigest(digest) || typeof agent!=='string' || !Object.hasOwn(settings.agents,agent)
        || typeof dub!=='string' || !Object.hasOwn(settings.dubs,dub)
        || voice!==null && !(typeof voice==='string' && voicePattern.test(voice))
        || simplify!==null && typeof simplify!=='boolean')return send(res,400,{error:'invalid'})
      const clips=await store.generate(key,digest,agent,dub,voice,simplify)
      return send(res,200,{lines:clips.map(c=>({...c,file:url(key,c.file)}))})
    }
    if(req.method==='GET' && parts.length===1 && keyPattern.test(parts[0]))return send(res,200,{cached:store.cached(parts[0])})
    if(req.method==='POST' && path==='/pack'){
      const record=input?.record
      if(!record || typeof record!=='object' || !record.config || typeof record.config!=='object')return send(res,400,{error:'invalid'})
      const pack=await store.pack(record)
      if(!pack)return send(res,404,{error:'這場沒有實況語音'})
      res.statusCode=200
      res.setHeader('content-type','application/zip')
      res.setHeader('cache-control','no-store')
      return res.end(pack)
    }
    if(req.method==='POST' && path==='/import'){
      try{return send(res,200,await store.importPack(input))}
      catch(error){return send(res,400,{error:error.message})}
    }
    if(req.method==='POST' && parts.length===2 && parts[1]==='merge'){
      if(!keyPattern.test(parts[0]))return send(res,400,{error:'invalid'})
      await store.merge(parts[0])
      return send(res,200,{url:url(parts[0],'full.mp3')})
    }
    if(req.method==='GET' && parts.length===2){
      const file=store.file(parts[0],decodeURIComponent(parts[1]))
      if(!file)return send(res,404,{error:'not found'})
      res.statusCode=200
      res.setHeader('content-type','audio/mpeg')
      res.setHeader('cache-control','no-store')
      return createReadStream(file).pipe(res)
    }
    return send(res,404,{error:'not found'})
  }catch(error){
    return send(res,502,{error:error.message})
  }
}

export function commentaryPlugin(options){
  let store
  const mount=server=>{
    if(!store){
      store=openCommentary(options)
      // Look up the voices now, so the settings dialog never waits for them.
      void store.status().catch(()=>{})
    }
    server.middlewares.use('/api/commentary',(req,res)=>{void handle(store,req,res)})
  }
  return {name:'commentary',configureServer:mount,configurePreviewServer:mount}
}
