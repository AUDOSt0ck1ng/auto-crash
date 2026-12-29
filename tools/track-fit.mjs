// Measures how well each car, and each part on it, suits each circuit. Writes the grades the garage shows.
// npm run fit -- [--runs 125] [--seed 100] [--workers 6] [--report wins.json]
// npm run fit -- --from wins.json grades an earlier report again without racing.
import {Worker,isMainThread,parentPort} from 'node:worker_threads'
import {parseArgs} from 'node:util'
import {readFileSync,writeFileSync} from 'node:fs'
import {setPriority} from 'node:os'
import {options,simulate} from './balance.mjs'
import {models,parts} from '../src/game/vehicles.ts'
import {modelIds} from '../src/game/modelIds.ts'
import {trackIds} from '../rulesets/v26/courses.ts'
import {solo} from '../src/game/race.ts'

export const distances=['forest',...trackIds].flatMap(track=>[
  {track,distance:'short',laps:3},{track,distance:'long',laps:track==='forest'?15:8}])
// One in four is par. From 1, hopeless, to 5, at home.
export const grade=winRate=>[.15,.22,.3,.4].filter(limit=>winRate>=limit).length+1
const chunk=5

// Wins and races of every car with every part, in the order of modelIds and parts.
function measure({track,laps,seed,runs}){
  const o=options(['--rotate','--runs',String(runs),'--seed',String(seed),'--laps',String(laps),...track==='forest'?[]:['--track',track]])
  const rows=new Map(simulate(o).rows.filter(r=>r.group==='搭配').map(r=>[r.label,r]))
  return modelIds.map(id=>parts.map(part=>{
    const row=rows.get(models[id].name+' × '+part.name)
    return [row?.wins??0,row?.n??0]
  }))
}
const rate=cells=>cells.reduce((sum,[wins])=>sum+wins,0)/cells.reduce((sum,[,n])=>sum+n,0)
// Each part counts the same for the car, however often it was dealt.
export const grades=counts=>Object.fromEntries(counts.map((cells,i)=>[modelIds[i],
  {car:grade(cells.reduce((sum,cell)=>sum+rate([cell]),0)/cells.length),parts:cells.map(cell=>grade(rate([cell])))}]))

function write({ruleset=solo(0,0).version,results}){
  const tracks={}
  for(const {track,distance,laps,counts} of results)(tracks[track]??={})[distance]={laps,cars:grades(counts)}
  const text=JSON.stringify({ruleset,tracks},null,1).replace(/\[\s+([\d,\s]+?)\s+\]/g,(_,list)=>`[${list.replace(/\s+/g,'')}]`)
  writeFileSync(new URL('../src/garage/trackFit.json',import.meta.url),text+'\n')
}
async function main(){
  const {values:v}=parseArgs({options:{runs:{type:'string',default:'125'},seed:{type:'string',default:'100'},workers:{type:'string',default:'6'},report:{type:'string'},from:{type:'string'}}})
  if(v.from)return write(JSON.parse(readFileSync(v.from,'utf8')))
  // Whoever started this keeps using the computer.
  setPriority(19)
  const chunks=Math.ceil(Number(v.runs)/chunk)
  const jobs=distances.flatMap((d,at)=>Array.from({length:chunks},(_,i)=>({at,track:d.track,laps:d.laps,seed:Number(v.seed)+i,runs:chunk})))
  // The long ones first, so no worker is left alone with one at the end.
  jobs.sort((a,b)=>b.laps*(b.track==='forest'?1:4)-a.laps*(a.track==='forest'?1:4))
  const totals=distances.map(()=>modelIds.map(()=>parts.map(()=>[0,0]))),all=jobs.length
  let done=0
  await Promise.all(Array.from({length:Number(v.workers)},()=>new Promise((resolve,reject)=>{
    const worker=new Worker(new URL(import.meta.url))
    const next=()=>{
      const job=jobs.shift()
      if(job)return worker.postMessage(job)
      resolve(worker.terminate())
    }
    worker.on('error',reject)
    worker.on('message',({at,counts})=>{
      counts.forEach((cells,m)=>cells.forEach((cell,p)=>cell.forEach((x,i)=>{totals[at][m][p][i]+=x})))
      if(++done%20===0||done===all)console.log(`${done}/${all}`)
      next()
    })
    next()
  })))
  if(totals.flat(2).some(([,n])=>!n))throw Error('有搭配一場都沒跑到，請增加 --runs')
  const report={ruleset:solo(0,0).version,runs:chunks*chunk,seed:Number(v.seed),models:modelIds,parts:parts.map(p=>p.name),results:distances.map((d,at)=>({...d,counts:totals[at]}))}
  if(v.report)writeFileSync(v.report,JSON.stringify(report)+'\n')
  write(report)
}
if(!isMainThread)parentPort.on('message',job=>parentPort.postMessage({at:job.at,counts:measure(job)}))
else if(import.meta.main)await main()
