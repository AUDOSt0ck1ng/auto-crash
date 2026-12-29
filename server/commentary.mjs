// Live commentary served by the Vite dev and preview servers. The page sends a digest of a race
// it has already simulated; this asks the local coding agent for a script, voices each line with
// the Windows voice or a VoiceStudio backend (through uv) and keeps the result under data/commentary/<race key>/, so replays of the
// same race never ask an agent again. Which programs run is set only in data/commentary.json.
import {spawn,spawnSync} from 'node:child_process'
import {existsSync,mkdirSync,readFileSync,readdirSync,writeFileSync,createReadStream,rmSync,renameSync,copyFileSync,statSync} from 'node:fs'
import {dirname,isAbsolute,join,resolve} from 'node:path'
import {tmpdir} from 'node:os'
import {schedule,silence,silences,gapAt,fillIn,raceKey} from '../src/commentary/commentary.ts'
import {zip,unzip} from '../src/history/zip.ts'

export const defaultFile='data/commentary.json'
export const defaultRoot='data/commentary'
export const defaultPromptFile='data/commentary-prompt.json'
// Copied to the prompt file when there is none yet. An existing prompt file is never touched.
export const defaultPromptTemplate='server/commentary-prompt.default.json'
// One folder per caster card: card.json holds who the caster is (name, persona, gags) and how they
// work (agent, dub, voice, simplify); an avatar picture will sit beside it.
export const defaultCasters='data/casters'
const cardPattern=/^[\w-]{1,32}$/
// A card's picture: avatar.<ext> beside card.json, told apart by its first bytes, not its name.
const avatarTypes={png:'image/png',jpg:'image/jpeg',webp:'image/webp',gif:'image/gif'}
const maxAvatar=4<<20
export function imageType(bytes){
  const ascii=(from,to)=>String.fromCharCode(...bytes.subarray(from,to))
  if(bytes[0]===0x89 && ascii(1,4)==='PNG')return 'png'
  if(bytes[0]===0xff && bytes[1]===0xd8 && bytes[2]===0xff)return 'jpg'
  if(ascii(0,4)==='RIFF' && ascii(8,12)==='WEBP')return 'webp'
  if(ascii(0,4)==='GIF8')return 'gif'
  return null
}
const keyPattern=/^[0-9a-f]{16}$/
const clipPattern=/^(\d{2,3}|full)\.mp3$/
const maxBody=1<<18
// A race exported with its commentary: record.json and commentary/ holding these files. full.mp3 is
// left out: it is only the clips joined, and is made again on request.
const packPattern=/^(\d{2,3}\.mp3|script\.json|lines\.json|dub\.json)$/
const maxPack=64<<20

// How this machine runs the commentary, for every caster: the agents' and the voice program's
// commands, how to reach each dub, and how long to wait. Who calls a race, and with which agent and
// voice, is written only on the caster cards.
export const defaults={
  agents:{
    claude:{command:'claude',args:['-p','--output-format','text','--tools','','--no-session-persistence']},
    codex:{command:'codex',args:['exec','--skip-git-repo-check','--ephemeral','-s','read-only','-']}
  },
  tts:{command:'uv',args:['run','tools/commentary_tts.py']},
  // 配音: a card picks one of these; each is handed to the tts program as its options.
  dubs:{
    windows:{provider:'windows'},
    voicestudio:{provider:'voicestudio',url:'http://127.0.0.1:3900'}
  },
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
  return found.at(-1).map(({t,text,by})=>({t,text,...typeof by==='string'&&{by}}))
}

// A passage is asked to stay under 70 characters; far beyond that the agent lost count.
const maxText=120
// t runs from -opening (the opening, before GO) to the last finish.
export const opening=30
// The screen counts down to GO by itself, and a voice never lands on it exactly.
const isCountdown=text=>/^[^\p{L}\p{N}]*[3三][^\p{L}\p{N}]*[2二兩][^\p{L}\p{N}]*[1一][^\p{L}\p{N}]*((go|出發|起跑|開始)[^\p{L}\p{N}]*)?$/iu.test(text)
// With a partner beside the caster, by:'side' marks the partner's lines; the agent says it as 賽評 or by name.
export function cleanLines(lines,duration,partner){
  const side=by=>!!partner && (by==='賽評' || by===partner.name)
  return lines
    .map(({t,text,by})=>({t:Math.min(duration,Math.max(-opening,Number(t)||0)),text:String(text).trim().slice(0,maxText),...side(by)&&{by:'side'}}))
    .filter(l=>l.text && !isCountdown(l.text))
    .sort((a,b)=>a.t-b.t)
}

// VoiceStudio reads several sentences in one breath, whatever the punctuation, so it is told where to
// breathe: [pause Nms] after a sentence, longer after a thought than after a shout. Each stretch
// between pauses is voiced on its own, so a very short sentence stays with the next one.
const breaths={'。':350,'？':400,'?':400,'！':250,'!':250,'；':250,'…':500}
export function breathing(text){
  let since=0
  return text.replace(/[^。！？!?；…]+|[。！？!?；…]+[」』）~～]*/g,(part,at)=>{
    since+=part.length
    const pause=breaths[part[0]],rest=text.length-at-part.length
    if(!pause || since<6 || rest<4)return part
    since=0
    return `${part} [pause ${pause}ms] `
  })
}

// Characters a second these clips were spoken at, null without any. Rounded down, so a passage
// written to it ends in time.
const defaultSpeed=4
// VoiceStudio with its breaths, measured on a few passages.
const breathingSpeed=5.5
export function speedOf(clips){
  const seconds=clips.reduce((sum,c)=>sum+c.duration,0),chars=clips.reduce((sum,c)=>sum+c.text.length,0)
  return seconds>0?Math.min(8,Math.max(3,Math.floor(chars/seconds*10)/10)):null
}

// The whole prompt lives in the prompt file, never in this program; the caster is host, the picked
// card ({name, persona, gags}), or else file.host from before there were cards.
// template is a string or an array of lines; {{name}}, {{persona}}, {{gags}} (the host's gags, a
// string or an array written one per line with a leading dash), {{duration}} (seconds from GO to the
// last finish), {{opening}} (the most seconds of opening before GO, as negative t), {{maxChars}} (the
// speech budget of the race), {{speed}} (characters the voice speaks a second), {{silence}} (the seconds of quiet that count as a
// silence) and {{digest}} (the race as JSON) are filled in, and so is whatever extra holds.
// The data of a chaos race comes after file.chaos, which explains that mode's rules. With a partner
// (extra.partner, a card), file.duo comes before both: it makes the script one for two people, and may
// also use {{partner}}, {{partnerPersona}}, {{partnerGags}} and {{partnerSpeed}}.
export function renderPrompt(file,digest,host=file.host??{},extra={},speed=defaultSpeed){
  const lines=value=>Array.isArray(value)?value.join('\n'):String(value??'')
  const template=lines(file.template),rules=digest.mode==='chaos'?lines(file.chaos):''
  const listed=({gags})=>Array.isArray(gags)?gags.map(g=>'- '+g).join('\n'):String(gags??'')
  const {partner,partnerSpeed=defaultSpeed,...rest}=extra
  const values={name:host.name??'',persona:host.persona??'',gags:listed(host),duration:digest.duration,opening,maxChars:Math.floor(digest.duration*speed*.85),speed,silence,...rest,
    ...partner&&{partner:partner.name,partnerPersona:partner.persona,partnerGags:listed(partner),partnerSpeed}}
  const put=text=>text.replace(/\{\{(\w+)\}\}/g,(match,name)=>Object.hasOwn(values,name)?String(values[name]):match)
  const duo=partner?put(lines(file.duo)):''
  values.digest=(duo&&duo+'\n')+(rules&&rules+'\n')+JSON.stringify(digest)
  return put(template)
}

const quote=arg=>/^[\w\-.:\\/=+@%]+$/.test(arg)?arg:`"${arg.replace(/"/g,'\\"')}"`
// Runs a configured program with input on stdin. On Windows it goes through the shell, so npm's
// .cmd shims (codex) work; the whole tree is killed on timeout. With progress (a function giving a
// count that grows as work gets done), timeoutSec is how long it may go without progress, not in
// all: a long job that keeps moving is waited for, a stuck one is not.
function run({command,args=[]},input,{cwd,timeoutSec,progress,signal}){
  return new Promise((resolve,reject)=>{
    signal?.throwIfAborted()
    const windows=process.platform==='win32'
    const child=windows?spawn([command,...args].map(quote).join(' '),{cwd,shell:true,windowsHide:true})
      :spawn(command,args,{cwd})
    let out='',err='',done=false
    const finish=(error,value)=>{
      if(done)return
      done=true
      clearInterval(timer)
      signal?.removeEventListener('abort',stop)
      error?reject(error):resolve(value)
    }
    const kill=()=>{
      if(windows)spawnSync('taskkill',['/pid',String(child.pid),'/T','/F'],{windowsHide:true})
      else child.kill('SIGKILL')
    }
    const stop=()=>{
      kill()
      finish(signal.reason)
    }
    signal?.addEventListener('abort',stop)
    let last=progress?.(),deadline=Date.now()+timeoutSec*1000
    const timer=setInterval(()=>{
      const now=progress?.()
      if(now!==last){
        last=now
        deadline=Date.now()+timeoutSec*1000
      }
      if(Date.now()<deadline)return
      kill()
      finish(Error(progress?`${command} 超過 ${timeoutSec} 秒沒有進度`:`${command} 逾時（${timeoutSec} 秒）`))
    },Math.min(500,timeoutSec*1000))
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
// a VoiceStudio is there when its server answers, and its voices are the profiles saved in it
// (GET /profiles). Either way a card picks its voice without editing files.
async function probe(options,windowsVoices){
  const provider=options.provider??'windows'
  if(provider==='windows'){
    const voices=await windowsVoices().catch(()=>[])
    return {provider,found:process.platform==='win32',voices}
  }
  try{
    const profiles=await studioGet(options,'/profiles',1500)
    return {provider,found:true,model:await studioModel(options),
      voices:profiles.filter(p=>voicePattern.test(p?.id))
        .map(p=>({id:p.id,name:String(p.name??p.id),...typeof p.language==='string'&&p.language?{language:p.language}:{}}))}
  }catch{return {provider,found:false,model:null,voices:[]}}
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
// The tts program's options for a card's voice: Windows takes the voice on its own; VoiceStudio
// takes it as profile_id, with the card's 轉簡體. record is what dub.json keeps of it.
function voiced(options,voice,simplify){
  if((options.provider??'windows')==='windows')return {options,record:{voice:voice||null},windowsVoice:voice||null}
  if(options.provider!=='voicestudio')return {options,record:{voice:null}}
  const used={...options,profile_id:voice,simplify:simplify===true}
  return {options:used,record:{voice:voice||null,simplify:used.simplify,breaths:true},breathe:true}
}

export function openCommentary({file=defaultFile,promptFile=defaultPromptFile,promptTemplate=defaultPromptTemplate,root=defaultRoot,casters=defaultCasters}={}){
  // The race being made: its key, and {promise, waiting, stop, stopping}. waiting counts the pages that
  // want it. One nobody waits for still finishes, for the replay, unless another race needs its place.
  const pending=new Map()
  function begin(key,make){
    const stop=new AbortController(),job={waiting:0,stop,stopping:false}
    job.promise=make(stop.signal).finally(()=>pending.delete(key))
    pending.set(key,job)
    return job
  }
  // left is aborted when the page that asked is gone; without it somebody always waits.
  function wait(job,left){
    if(!left?.aborted){
      job.waiting++
      left?.addEventListener('abort',()=>{job.waiting--},{once:true})
    }
    return job.promise
  }
  // Stops the race in the way if nobody waits for it, then calls next; undefined when it must be left alone.
  function takeOver(next){
    const [job]=pending.values()
    if(!job || job.waiting && !job.stopping)return
    if(!job.stopping){
      job.stopping=true
      job.stop.abort(Error('讓位給下一場比賽'))
    }
    return job.promise.then(next,next)
  }
  // What each dub offers is looked up once (the server starts it; Windows voices take about a second
  // through uv, VoiceStudio's model about two) and kept until the page asks to look again, or the
  // dub's settings change. A VoiceStudio that did not answer counts as unused until then too.
  const probes=new Map()
  function dubStatus(name,options,settings,refresh){
    const key=JSON.stringify(options)
    const kept=probes.get(name)
    if(!refresh && kept?.key===key)return kept.result
    const result=probe(options,windowsVoices)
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
  function hasPrompt(){
    if(!existsSync(promptFile) && existsSync(promptTemplate)){
      mkdirSync(dirname(promptFile),{recursive:true})
      copyFileSync(promptTemplate,promptFile)
    }
    return existsSync(promptFile)
  }
  // A card as the page and the agent see it; what a card leaves out takes the config's defaults.
  function readCard(id){
    const path=join(casters,id,'card.json')
    if(!cardPattern.test(id) || !existsSync(path))return null
    const value=JSON.parse(readFileSync(path,'utf8'))
    const gags=Array.isArray(value.gags)?value.gags.map(String):value.gags?[String(value.gags)]:[]
    const avatar=avatarOf(id)
    return {id,...(validFraming(value.framing)?{framing:value.framing}:{}),name:String(value.name??''),persona:String(value.persona??''),gags,
      // The version makes the page fetch a replaced picture again.
      avatar:avatar?`/api/commentary/cards/${id}/avatar?v=${Math.floor(statSync(avatar).mtimeMs)}`:null,
      agent:typeof value.agent==='string'?value.agent:'',dub:typeof value.dub==='string'?value.dub:'',
      voice:typeof value.voice==='string'?value.voice:null,simplify:value.simplify===true}
  }
  function avatarOf(id){
    const name=Object.keys(avatarTypes).map(ext=>`avatar.${ext}`).find(name=>existsSync(join(casters,id,name)))
    return name?join(casters,id,name):null
  }
  function setAvatar(id,bytes){
    migrate()
    if(!readCard(id))throw Error('找不到主播卡')
    const type=bytes && bytes.length<=maxAvatar?imageType(bytes):null
    if(!type)throw Error('頭像要是 4 MB 以內的 PNG、JPG、WebP 或 GIF')
    removeAvatar(id)
    writeFileSync(join(casters,id,`avatar.${type}`),bytes)
    return readCard(id)
  }
  function removeAvatar(id){
    for(const ext of Object.keys(avatarTypes))rmSync(join(casters,id,`avatar.${ext}`),{force:true})
  }
  // Before there were cards the caster was the prompt file's host: it becomes the first card.
  function migrate(){
    if(existsSync(casters) || !existsSync(promptFile))return
    const prompt=JSON.parse(readFileSync(promptFile,'utf8'))
    if(!prompt.host)return
    mkdirSync(join(casters,'caster-1'),{recursive:true})
    writeFileSync(join(casters,'caster-1','card.json'),JSON.stringify({...prompt.host,name:prompt.host.name||'主播'},null,2)+'\n')
    delete prompt.host
    writeFileSync(promptFile,JSON.stringify(prompt,null,2)+'\n')
  }
  // The config once held defaults for what a card leaves out: the agent, the Windows voice (a name),
  // and per dub a VoiceStudio voice, its language and 轉簡體. They are written onto every card that
  // leaves them out, then taken out of the config, so a card says all it uses.
  let settling=null
  const settle=()=>settling??=(async()=>{
    migrate()
    if(!existsSync(file))return
    const saved=JSON.parse(readFileSync(file,'utf8'))
    const dubs=saved.dubs??{}
    const old=[saved.agent,saved.voice,...Object.values(dubs).flatMap(d=>[d?.profile_id,d?.language,d?.simplify])]
    if(old.every(v=>v===undefined))return
    if(existsSync(casters))for(const id of readdirSync(casters)){
      const path=join(casters,id,'card.json')
      if(!existsSync(path))continue
      const card=JSON.parse(readFileSync(path,'utf8'))
      const dub=card.dub??'windows'
      const options=dubs[dub]??{}
      let voice=card.voice??null
      if(!voice && (options.provider??'windows')==='windows' && saved.voice){
        const wanted=String(saved.voice).toLowerCase()
        const list=await windowsVoices().catch(()=>[])
        voice=list.find(v=>v.id===saved.voice || v.name.toLowerCase().includes(wanted))?.id??null
      }else if(!voice)voice=options.profile_id??null
      writeFileSync(path,JSON.stringify({...card,agent:card.agent??saved.agent??Object.keys(saved.agents??defaults.agents)[0],dub,voice,
        simplify:typeof card.simplify==='boolean'?card.simplify:options.simplify===true},null,2)+'\n')
    }
    delete saved.agent
    delete saved.voice
    for(const d of Object.values(dubs))if(d && typeof d==='object'){delete d.profile_id;delete d.language;delete d.simplify}
    writeFileSync(file,JSON.stringify(saved,null,2)+'\n')
    probes.clear()
  })()
  function cards(){
    migrate()
    if(!existsSync(casters))return []
    return readdirSync(casters).sort().flatMap(id=>{try{return readCard(id)??[]}catch{return []}})
  }
  // changes is any of a card's fields, already checked; the rest of card.json stays as it is.
  function saveCard(id,changes){
    migrate()
    const path=join(casters,id,'card.json')
    if(!cardPattern.test(id) || !existsSync(path))throw Error('找不到主播卡')
    const value=JSON.parse(readFileSync(path,'utf8'))
    writeFileSync(path,JSON.stringify({...value,...changes},null,2)+'\n')
    return readCard(id)
  }
  // A new card gets the next free caster-N folder.
  function createCard(fields){
    migrate()
    let n=1
    while(existsSync(join(casters,`caster-${n}`)))n++
    const id=`caster-${n}`
    mkdirSync(join(casters,id),{recursive:true})
    writeFileSync(join(casters,id,'card.json'),JSON.stringify(fields,null,2)+'\n')
    return readCard(id)
  }
  // A prompt file from before there was a `fill`, `chaos` or `duo` takes the shipped ones.
  function prompts(){
    const {fill,chaos,duo}=existsSync(promptTemplate)?JSON.parse(readFileSync(promptTemplate,'utf8')):{}
    return {fill,chaos,duo,...JSON.parse(readFileSync(promptFile,'utf8'))}
  }
  function promptText(digest,card,speed,extra){
    if(!hasPrompt())throw Error('缺少提示詞檔：'+resolve(promptFile))
    return renderPrompt(prompts(),digest,card,extra,speed)
  }
  // The second question, asked when the voiced script leaves silences: `fill` in the prompt file.
  // Empty turns it off.
  function fillText(digest,card,gaps,clips,partner){
    const file=prompts(),template=file.fill
    if(!template?.length)return ''
    const speed=speedOf(clips.filter(c=>!c.by))??defaultSpeed,partnerSpeed=speedOf(clips.filter(c=>c.by))??speed
    return renderPrompt({...file,template},digest,card,{gaps:JSON.stringify(gaps.map(g=>({...g,maxChars:Math.floor((g.to-g.from)*Math.min(speed,partnerSpeed))}))),
      script:JSON.stringify(clips.map(({t,text,by})=>({t,...partner&&{by:by?'賽評':'主播'},text}))),partner,partnerSpeed},speed)
  }
  const folder=key=>join(root,key)
  const scriptFile=key=>join(folder(key),'script.json')
  // Who called a cached race and with which voice; races called before cards say only the dub. partner
  // holds the same for the second person, when there was one.
  const dubOf=key=>{
    try{return JSON.parse(readFileSync(join(folder(key),'dub.json'),'utf8'))}catch{return {dub:'windows'}}
  }
  // How fast a voice speaks, from the last races it called: voices differ by half, and a script
  // written for a slower one is full of pauses.
  function voiceSpeed(dub,record){
    const same=[]
    for(const key of existsSync(root)?readdirSync(root):[]){
      if(!keyPattern.test(key) || !existsSync(scriptFile(key)))continue
      const main=dubOf(key)
      for(const used of [main,main.partner])
        if(used?.dub===dub && (used.voice??null)===record.voice && used.breaths===record.breaths)same.push({key,side:used!==main,at:statSync(scriptFile(key)).mtimeMs})
    }
    const clips=same.sort((a,b)=>b.at-a.at).slice(0,3).flatMap(({key,side})=>{
      try{return JSON.parse(readFileSync(scriptFile(key),'utf8')).filter(c=>!!c.by===side)}catch{return []}
    })
    return speedOf(clips)??(record.breaths?breathingSpeed:defaultSpeed)
  }
  // How far each race being made has got, for the waiting screen: writing the script, then voicing
  // it, counted by the clips already in its folder.
  const making=new Map()
  function progress(key){
    const job=making.get(key)
    if(!job)return {phase:null}
    if(job.phase!=='voice')return {phase:job.phase}
    const done=existsSync(job.dir)?readdirSync(job.dir).filter(name=>/^\d{2,3}\.mp3$/.test(name)).length:0
    return {phase:'voice',done:Math.min(done,job.total),total:job.total}
  }
  // dir is where the race's files go: its cache folder, or a folder beside it while a redo runs.
  // card is the caster who calls the race, with the agent and voice written on it. partner is the
  // card of the 賽評 beside them, if any: the caster's agent writes for both, each has their own voice.
  // fill: whether the agent may be asked for more lines where the voiced script leaves silences.
  async function create(key,dir,digest,card,partner,signal,fill=true){
    making.set(key,{phase:'script',dir})
    try{return await make(key,dir,digest,card,partner,signal,fill)}
    finally{making.delete(key)}
  }
  async function make(key,dir,digest,card,partner,signal,fill){
    const {agent}=card
    const settings=config()
    const program=settings.agents[agent]
    if(!program)throw Error('未設定的主播：'+agent)
    const seat=({dub,voice,simplify})=>{
      if(!settings.dubs[dub])throw Error('未設定的配音：'+dub)
      return {dub,...voiced(settings.dubs[dub],voice,simplify)}
    }
    const main=seat(card),side=partner&&seat(partner)
    const agentRun={cwd:tmpdir(),timeoutSec:settings.timeoutSec,signal}
    const text=promptText(digest,card,voiceSpeed(main.dub,main.record),partner?{partner,partnerSpeed:voiceSpeed(side.dub,side.record)}:{})
    const ask=()=>run(program,text,agentRun)
    const read=(text,both)=>{
      const lines=cleanLines(extractLines(text),digest.duration,partner)
      if(!lines.length)throw Error('主播沒有台詞')
      if(both && !(lines.some(l=>l.by) && lines.some(l=>!l.by)))throw Error('只有一個人有台詞')
      return lines
    }
    // Only an answer that cannot be read, or that leaves one of two people silent, is asked again (and
    // then taken as it is); a missing or timed-out agent is not.
    // The script cost tokens: keep it, so a voice failure retries only the voice.
    const linesFile=join(dir,'lines.json')
    let lines=existsSync(linesFile)?JSON.parse(readFileSync(linesFile,'utf8')).filter(l=>!isCountdown(l.text)):null
    // Kept from a failed try with a partner who is gone now: one person cannot read both parts.
    if(lines?.some(l=>l.by) && !partner)lines=null
    if(!lines){
      const first=await ask()
      try{lines=read(first,!!partner)}catch{lines=read(await ask())}
      writeFileSync(linesFile,JSON.stringify(lines))
    }
    // Voicing takes as long as it takes (VoiceStudio is about 8 s a line): it is stopped only when
    // no new line has come for timeoutSec.
    // English is lower case: voices spell capitals letter by letter, and the subtitle matches.
    const speak=async(dir,written)=>{
      const all=written.map(({t,text,by},i)=>({t,text:text.toLowerCase(),...by&&{by},file:String(i).padStart(2,'0')+'.mp3'}))
      making.set(key,{phase:'voice',dir,total:all.length})
      const clips=[]
      for(const [speaker,theirs] of [[main,all.filter(l=>!l.by)],[side,all.filter(l=>l.by)]]){
        if(!theirs.length)continue
        const {windowsVoice,options,breathe}=speaker
        const lines=theirs.map(({t,text,file})=>({t,text,file,...breathe&&{spoken:breathing(text)}}))
        const out=await run({command:settings.tts.command,args:[...settings.tts.args,'speak',resolve(dir)]},
          JSON.stringify({voice:windowsVoice,rate:settings.rate,options,lines}),{cwd:process.cwd(),timeoutSec:settings.timeoutSec,signal,
            progress:()=>{const now=progress(key);return now.phase==='voice'?now.done:0}})
        clips.push(...JSON.parse(out.slice(out.indexOf('['))).map((clip,i)=>({...clip,...theirs[i].by&&{by:theirs[i].by}})))
      }
      return clips.sort((a,b)=>a.t-b.t || a.file.localeCompare(b.file,'en',{numeric:true}))
    }
    let clips=await speak(dir,lines)
    // Only the real clips tell how long the caster is quiet. Asked once; the commentary is whole
    // without the answer, so a failure here only leaves the silences.
    const gaps=fill?silences(clips,digest.duration):[]
    const more=join(dir,'fill')
    try{
      const text=gaps.length?fillText(digest,card,gaps,clips,partner):''
      if(text){
        making.set(key,{phase:'fill',dir})
        const wanted=cleanLines(extractLines(await run(program,text,agentRun)),digest.duration,partner).filter(l=>gapAt(gaps,l.t))
        const added=wanted.length?fillIn(await speak(more,wanted),gaps):[]
        const named=added.map((clip,i)=>({...clip,file:String(clips.length+i).padStart(2,'0')+'.mp3'}))
        added.forEach((clip,i)=>renameSync(join(more,clip.file),join(dir,named[i].file)))
        clips=[...clips,...named].sort((a,b)=>a.t-b.t)
        writeFileSync(linesFile,JSON.stringify(clips.map(({t,text,by})=>({t,text,...by&&{by}}))))
      }
    }catch(error){console.warn('主播沒補上空檔：'+error.message)}
    finally{rmSync(more,{recursive:true,force:true})}
    const said=({dub,record},{id,name})=>({dub,...record,caster:{id,name}})
    writeFileSync(join(dir,'dub.json'),JSON.stringify({...said(main,card),...clips.some(c=>c.by)&&{partner:said(side,partner)}}))
    writeFileSync(join(dir,'script.json'),JSON.stringify(clips))
    return clips
  }
  return {
    config,
    settle,
    async status({refresh=false}={}){
      await settle()
      const settings=config()
      if(refresh){
        windowsList=null
        installed.clear()
      }
      return {enabled:true,
        agents:Object.entries(settings.agents).map(([name,program])=>({name,found:found(program.command)})),
        dubs:await Promise.all(Object.entries(settings.dubs).map(async([name,options])=>({name,...await dubStatus(name,options,settings,refresh)}))),
        tts:found(settings.tts.command),configFile:resolve(file),
        prompt:hasPrompt(),promptFile:resolve(promptFile),cards:cards(),castersDir:resolve(casters)}
    },
    cards,
    card:id=>{migrate();return readCard(id)},
    saveCard,
    createCard,
    setAvatar,
    removeAvatar:id=>{
      migrate()
      if(!readCard(id))throw Error('找不到主播卡')
      removeAvatar(id)
      return readCard(id)
    },
    avatar:id=>cardPattern.test(id)?avatarOf(id):null,
    // Races it called keep their commentary; only the card goes.
    deleteCard:id=>{
      migrate()
      if(!readCard(id))return false
      rmSync(join(casters,id),{recursive:true,force:true})
      return true
    },
    // A race keeps the commentary it was first called with, whoever the card picked now is: only a
    // redo makes it again. card calls a race that has none yet.
    generate(key,digest,card,partner=null,left){
      if(!pending.has(key) && existsSync(scriptFile(key)))return Promise.resolve(JSON.parse(readFileSync(scriptFile(key),'utf8')))
      // One agent at a time: a burst of skipped races must not start a burst of agents.
      const making=pending.get(key)
      if(making && !making.stopping)return wait(making,left)
      if(pending.size)return takeOver(()=>this.generate(key,digest,card,partner,left))??Promise.reject(Error('主播忙線中，還在做另一場的實況，這場先不轉播'))
      mkdirSync(folder(key),{recursive:true})
      return wait(begin(key,signal=>create(key,folder(key),digest,card,partner,signal)),left)
    },
    // Makes a cached race's commentary again with card: 'voice' keeps the script and voices it with
    // the card's voice; 'script' has the card's caster write a new script and voices that.
    // The new one is made beside the old, which stays if anything fails.
    redo(key,how,digest,card,partner=null,left){
      if(pending.size)return takeOver(()=>this.redo(key,how,digest,card,partner,left))??Promise.reject(Error(pending.has(key)?'這場的實況正在生成':'主播忙線中，稍後再重做'))
      const lines=join(folder(key),'lines.json')
      if(how==='voice' && !existsSync(lines))return Promise.reject(Error('這場沒有講稿可以重新配音'))
      if(how==='voice' && !partner && JSON.parse(readFileSync(lines,'utf8')).some(l=>l.by))return Promise.reject(Error('這場是兩個人的講稿，請先選賽評'))
      const temp=folder(key)+'.redo'
      rmSync(temp,{recursive:true,force:true})
      mkdirSync(temp,{recursive:true})
      if(how==='voice')copyFileSync(lines,join(temp,'lines.json'))
      return wait(begin(key,signal=>create(key,temp,digest,card,partner,signal,how==='script').then(clips=>{
        rmSync(folder(key),{recursive:true,force:true})
        renameSync(temp,folder(key))
        return clips
      },error=>{
        rmSync(temp,{recursive:true,force:true,maxRetries:5})
        throw error
      })),left)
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
    hasLines:key=>existsSync(join(folder(key),'lines.json')),
    // Races called before cards were all called by the prompt file's host, now the first card.
    progress,
    callerOf:key=>{
      if(!existsSync(scriptFile(key)))return null
      const first=dubOf(key).caster?null:readCard('caster-1')
      return dubOf(key).caster??(first?{id:first.id,name:first.name}:null)
    },
    // The 賽評 who called it too, or null.
    partnerOf:key=>existsSync(scriptFile(key))?dubOf(key).partner?.caster??null:null,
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
        && typeof c.file==='string' && /^\d{2,3}\.mp3$/.test(c.file) && files.has(c.file)))throw Error('實況講稿和音檔對不起來')
      if(pending.has(key))throw Error('這場的實況正在生成，稍後再匯入')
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
// How a card works must name a configured agent and dub, and a voice id the dubs can take.
const validCard=(settings,{agent,dub,voice,simplify})=>typeof agent==='string' && Object.hasOwn(settings.agents,agent)
  && typeof dub==='string' && Object.hasOwn(settings.dubs,dub)
  && (voice===null || typeof voice==='string' && voicePattern.test(voice)) && (simplify===null || typeof simplify==='boolean')
// A card's fields as stored, or null when who the caster is does not fit: a name of 1 to 20
// characters, a persona up to 600, up to 20 gags of up to 120 each.
function validFraming(f){
  return f && [f.zoom,f.x,f.y].every(Number.isFinite) && f.zoom>=.1 && f.zoom<=3 &&
    f.x>=0 && f.x<=100 && f.y>=0 && f.y<=100
}
function cardFields({framing,name,persona='',gags=[],agent,dub,voice=null,simplify=null}){
  if(typeof name!=='string' || typeof persona!=='string' || !Array.isArray(gags) || !gags.every(g=>typeof g==='string'))return null
  const fields={name:name.trim(),persona:persona.trim(),gags:gags.map(g=>g.trim()).filter(Boolean),agent,dub,voice,simplify}
  if(!fields.name || fields.name.length>20 || fields.persona.length>600 || fields.gags.length>20 || fields.gags.some(g=>g.length>120))return null
  if(framing!==undefined){
    if(!validFraming(framing))return null
    fields.framing={zoom:framing.zoom,x:framing.x,y:framing.y}
  }
  return fields
}
const validDigest=d=>d && typeof d==='object' && Number.isFinite(d.duration) && d.duration>0

// Who called a race: the caster, and the partner when there was one.
function cast(store,key){
  const partner=store.partnerOf(key)
  return {caster:store.callerOf(key),...partner&&{partner}}
}

// Handles a request whose URL is relative to /api/commentary.
export async function handle(store,req,res){
  // Only this machine's own page: another site's request, or a rebound DNS name, must not run agents.
  const origin=req.headers.origin
  if(!localHost(req.headers.host) || origin && URL.parse(origin)?.host!==req.headers.host)return send(res,403,{error:'forbidden'})
  const path=(req.url??'/').split('?')[0]
  const parts=path.split('/').filter(Boolean)
  await store.settle?.()
  let input
  try{
    // A pack is a zip, not JSON; a pack request carries a whole race record.
    if(req.method==='POST' && path==='/import')input=new Uint8Array(await raw(req,maxPack))
    else if(req.method==='PUT' && path.endsWith('/avatar'))input=new Uint8Array(await raw(req,maxAvatar))
    else if(req.method==='POST' || req.method==='PUT')input=await body(req,path==='/pack'?maxPack:maxBody)
  }catch{return send(res,400,{error:'invalid'})}
  try{
    if(req.method==='GET' && parts.length===1 && parts[0]==='status'){
      const refresh=new URLSearchParams((req.url??'').split('?')[1]??'').has('refresh')
      return send(res,200,await store.status({refresh}))
    }
    if(req.method==='POST' && !parts.length){
      const {key,digest,caster,partner=null,redo=null}=input && typeof input==='object'?input:{}
      if(!keyPattern.test(key) || !validDigest(digest) || typeof caster!=='string' || !cardPattern.test(caster)
        || partner!==null && (typeof partner!=='string' || !cardPattern.test(partner) || partner===caster)
        || redo!==null && redo!=='voice' && redo!=='script')return send(res,400,{error:'invalid'})
      // A race already called plays as it was, whatever card is picked; a new call needs the card.
      const card=store.card(caster),second=partner&&store.card(partner)
      if(redo || !store.cached(key))for(const [id,found] of [[caster,card],...partner?[[partner,second]]:[]]){
        if(!found)return send(res,400,{error:'找不到主播卡：'+id})
        if(!validCard(store.config(),found))return send(res,400,{error:'主播卡的經紀公司或配音沒有設定：'+id})
      }
      // The page closes the request when it no longer waits: skipped, reloaded or shut.
      const left=new AbortController()
      res.on('close',()=>{if(!res.writableEnded)left.abort()})
      const clips=await (redo?store.redo(key,redo,digest,card,second,left.signal):store.generate(key,digest,card,second,left.signal))
      return send(res,200,{lines:clips.map(c=>({...c,file:url(key,c.file)})),...cast(store,key)})
    }
    if(req.method==='GET' && parts.length===1 && keyPattern.test(parts[0]))return send(res,200,{cached:store.cached(parts[0]),lines:store.hasLines(parts[0]),...cast(store,parts[0])})
    if(parts.length===3 && parts[0]==='cards' && cardPattern.test(parts[1]) && parts[2]==='avatar'){
      if(req.method==='GET'){
        const avatar=store.avatar(parts[1])
        if(!avatar)return send(res,404,{error:'not found'})
        res.statusCode=200
        res.setHeader('content-type',avatarTypes[avatar.split('.').pop()])
        res.setHeader('cache-control','no-store')
        return createReadStream(avatar).pipe(res)
      }
      try{
        if(req.method==='PUT')return send(res,200,store.setAvatar(parts[1],input))
        if(req.method==='DELETE')return send(res,200,store.removeAvatar(parts[1]))
      }catch(error){return send(res,400,{error:error.message})}
    }
    if(req.method==='DELETE' && parts.length===2 && parts[0]==='cards' && cardPattern.test(parts[1]))
      return store.deleteCard(parts[1])?send(res,200,{deleted:parts[1]}):send(res,404,{error:'找不到主播卡'})
    // A card is changed or made whole: who the caster is, and how they work.
    if(req.method==='PUT' && parts.length===2 && parts[0]==='cards' && cardPattern.test(parts[1])){
      const current=store.card(parts[1])
      if(!current)return send(res,404,{error:'找不到主播卡'})
      const fields=cardFields({...current,...(input && typeof input==='object'?input:{})})
      if(!fields || !validCard(store.config(),fields))return send(res,400,{error:'invalid'})
      return send(res,200,store.saveCard(parts[1],fields))
    }
    if(req.method==='POST' && path==='/cards'){
      const fields=cardFields(input && typeof input==='object'?input:{})
      if(!fields || !validCard(store.config(),fields))return send(res,400,{error:'invalid'})
      return send(res,200,store.createCard(fields))
    }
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
    if(req.method==='GET' && parts.length===2 && keyPattern.test(parts[0]) && parts[1]==='progress')return send(res,200,store.progress(parts[0]))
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
