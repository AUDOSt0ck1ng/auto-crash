// `npm run staff`: records the staff chatter in public/staff/staff.json with the Windows voices,
// during development. Only lines without a recording are spoken; recordings no line uses are deleted.
// The mp3 files are committed with the game.
import {readFileSync,readdirSync,renameSync,rmSync,mkdtempSync,existsSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {tmpdir} from 'node:os'
import {spawnSync} from 'node:child_process'
import {readStaff,clipName} from '../src/commentary/staff.ts'

const root=resolve(import.meta.dirname,'..')
const folder=join(root,'public','staff')
const staff=readStaff(JSON.parse(readFileSync(join(folder,'staff.json'),'utf8')))
if(!staff)throw Error('public/staff/staff.json 需要 voices 物件')

const lines=[...staff.stories.flat(),...staff.endings.flat(),...staff.failure]
const wanted=new Map()
for(const line of lines){
  const voice=staff.voices[line.who]
  if(!voice)throw Error(`「${line.who}」沒有在 voices 指定聲音`)
  wanted.set(await clipName(staff,line),{voice,text:line.text})
}

const missing=[...wanted].filter(([name])=>!existsSync(join(folder,name)))
const byVoice=Map.groupBy(missing,([,line])=>line.voice)
for(const [voice,group] of byVoice){
  const out=mkdtempSync(join(tmpdir(),'staff-'))
  const job={voice,rate:staff.rate,lines:group.map(([,line])=>({t:0,text:line.text}))}
  const result=spawnSync('uv',['run','tools/commentary_tts.py','speak',out],{cwd:root,input:JSON.stringify(job),encoding:'utf8'})
  if(result.status!==0)throw Error(`錄音失敗（${voice}）：${result.stderr||result.error}`)
  const clips=JSON.parse(result.stdout)
  clips.forEach((clip,i)=>renameSync(join(out,clip.file),join(folder,group[i][0])))
  rmSync(out,{recursive:true,force:true})
  console.log(`${voice}：錄了 ${group.length} 句`)
}

let removed=0
for(const file of readdirSync(folder)){
  if(file.endsWith('.mp3') && !wanted.has(file)){
    rmSync(join(folder,file))
    removed++
  }
}
console.log(`共 ${wanted.size} 句，新錄 ${missing.length} 句，刪除 ${removed} 個沒用到的檔案`)
