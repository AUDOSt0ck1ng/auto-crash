// Stands in for tools/commentary_tts.py: same arguments, stdin and stdout, no network.
import {mkdirSync,writeFileSync,existsSync,unlinkSync,appendFileSync} from 'node:fs'
import {join,basename} from 'node:path'

let input=''
process.stdin.setEncoding('utf8')
for await (const chunk of process.stdin)input+=chunk
const job=JSON.parse(input)
const [command,dir,out]=process.argv.slice(2)
// The service failing once: FAKE_TTS_FAIL names a file whose presence means "fail this call".
if(process.env.FAKE_TTS_FAIL && existsSync(process.env.FAKE_TTS_FAIL)){
  unlinkSync(process.env.FAKE_TTS_FAIL)
  process.exit(1)
}
if(command==='speak'){
  mkdirSync(dir,{recursive:true})
  writeFileSync(join(dir,'speak-input.json'),JSON.stringify(job))
  if(process.env.FAKE_TTS_LOG)appendFileSync(process.env.FAKE_TTS_LOG,JSON.stringify(job)+'\n')
  // FAKE_TTS_SLOW: milliseconds a line, as a real voice takes.
  const slow=Number(process.env.FAKE_TTS_SLOW)||0
  const clips=[]
  for(const [i,line] of job.lines.entries()){
    if(slow)await new Promise(resolve=>setTimeout(resolve,slow))
    const file=line.file??String(i).padStart(2,'0')+'.mp3'
    writeFileSync(join(dir,file),'')
    clips.push({t:line.t,text:line.text,file,duration:1})
  }
  process.stdout.write(JSON.stringify(clips))
}else if(command==='merge'){
  writeFileSync(join(dir,'merge-input.json'),JSON.stringify(job))
  writeFileSync(out,'merged')
  process.stdout.write(JSON.stringify({file:basename(out)}))
}else if(command==='voices'){
  if(process.env.FAKE_TTS_VOICES_LOG)appendFileSync(process.env.FAKE_TTS_VOICES_LOG,'x')
  process.stdout.write(JSON.stringify([
    {id:'MSTTS_V110_zhTW_ZhiweiM',name:'Microsoft Zhiwei',language:'zh-TW',gender:'male'},
    {id:'MSTTS_V110_zhTW_YatingM',name:'Microsoft Yating',language:'zh-TW',gender:'female'},
    {id:'bad id',name:'壞',language:'xx',gender:'male'}]))
}else process.exit(2)
