// Stands in for tools/commentary_tts.py: same arguments, stdin and stdout, no network.
import {mkdirSync,writeFileSync,existsSync,unlinkSync} from 'node:fs'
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
  const clips=job.lines.map((line,i)=>{
    const file=String(i).padStart(2,'0')+'.mp3'
    writeFileSync(join(dir,file),'')
    return {...line,file,duration:1}
  })
  process.stdout.write(JSON.stringify(clips))
}else if(command==='merge'){
  writeFileSync(join(dir,'merge-input.json'),JSON.stringify(job))
  writeFileSync(out,'merged')
  process.stdout.write(JSON.stringify({file:basename(out)}))
}else process.exit(2)
