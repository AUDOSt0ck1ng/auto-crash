import {parseArgs} from 'node:util'
import {writeFileSync} from 'node:fs'
import {randomBytes,createHash} from 'node:crypto'
import {Race,solo,draw,parts,hz,dashRules,laps,maxLaps,defaultLeakStep} from '../src/game/race.ts'
import {models} from '../src/game/vehicles.ts'
import {courseOf,trackIds} from '../rulesets/v26/courses.ts'
import {modelIds as ids} from '../src/game/modelIds.ts'

export function options(args){
  const string={type:'string'}
  const {values:v}=parseArgs({args,options:{
    rotate:{type:'boolean'},warp:{type:'boolean'},'dash-speed':string,'dash-seconds':string,'duck-match':{type:'boolean'},driving:string,
    'duck-field':string,'leak-step':string,mode:string,model:string,track:string,laps:string,seed:string,runs:string,prefer:string,refresh:string,out:string,delay:string,lead:string,help:{type:'boolean'}
  }})
  if(v.help)return v
  const mode=v.mode??'solo'
  if(v.rotate && mode!=='solo')throw Error('--rotate 僅適用 solo')
  if(v.model!==undefined && (mode==='duel'||!ids.includes(v.model)))throw Error('--model 僅限 solo / grid，車款須為 '+ids.join(', '))
  if(v.track!==undefined && !trackIds.includes(v.track))throw Error('--track 須為 '+trackIds.join(', ')+'，省略則為森林賽道')
  if(v.driving!==undefined && (mode==='duel'||!['aggressive','safe'].includes(v.driving)))throw Error('--driving 僅限 solo / grid，須為 aggressive 或 safe')
  const selection={...v.driving===undefined?{}:{driving:v.driving},...v.model===undefined?{}:{model:v.model},...v.track===undefined?{}:{track:v.track}}
  if(v['duck-match'] && mode!=='duel')throw Error('--duck-match 僅適用 duel')
  if(!['solo','grid','duel'].includes(mode))throw Error('模式須為 solo、grid 或 duel')
  if(mode==='duel' && ['prefer','refresh','warp'].some(k=>k in v))throw Error('duel 自動輪換技能與隨機零件')
  const speed=Number(v['dash-speed']??dashRules.speed)
  const duration=Math.round(Number(v['dash-seconds']??dashRules.duration/hz)*hz)
  if('dash-seconds' in v && (mode!=='duel'||!Number.isSafeInteger(duration)||duration<1))throw Error('--dash-seconds 僅適用 duel，秒數必須至少能換算為一個時間步')
  if('dash-speed' in v && (mode!=='duel'||!(speed>=1 && speed<=3)))throw Error('--dash-speed 僅適用 duel，倍率為 1 至 3')
  if(mode==='grid' && ['runs','prefer','refresh','seed','warp'].some(k=>k in v))
    throw Error('grid 完整枚舉，不接受抽樣選項')
  function number(key,min,max,fallback){
    if(!(key in v))return fallback
    const n=Number(v[key])
    if(!/^\d+$/.test(v[key])||n<min||n>max)throw Error('--'+key+' 需為整數 '+min+' 至 '+max)
    return n
  }
  if(('duck-field' in v||'leak-step' in v)&&!v['duck-match'])throw Error('需要 --mode duel --duck-match')
  if(v.refresh && !v.prefer)throw Error('--refresh 需搭配 --prefer')
  if(v.out!==undefined && !v.out.endsWith('.json'))throw Error('--out 請指定新的 .json 檔案')
  if(mode==='grid'){
    const grid={mode,...selection,out:v.out,laps:number('laps',1,maxLaps,laps)}
    for(const name of ['delay','lead']){
      if(!(name in v))continue
      const values=v[name].split(',')
      const limit=name==='delay'?0.5:10
      if(values.length!==4 || values.some(x=>!/^\d+(\.\d+)?$/.test(x)||Number(x)>limit))
        throw Error('--'+name+' 請提供四個逗號分隔的數值，範圍 0 至 '+limit)
      grid[name]=values.map(Number)
    }
    return grid
  }
  if('delay' in v||'lead' in v)throw Error('起跑實驗僅適用於 grid')
  return {mode,...selection,...(v.rotate?{rotate:true}:{}),duckField:number('duck-field',2,4,undefined),leakStep:number('leak-step',0,5,defaultLeakStep),duckMatch:!!v['duck-match'],warp:!!v.warp,dashSpeed:mode==='duel'?speed:undefined,dashDuration:mode==='duel'?duration:undefined,out:v.out,seed:number('seed',0,4294967295,randomBytes(4).readUInt32LE()),
    laps:number('laps',1,maxLaps,laps),runs:number('runs',1,100000,1000),prefer:number('prefer',1,parts.length,null),refresh:number('refresh',0,1000,0)}
}

// Separate draws for each event so refreshing never changes the opponent roll.
export function* scenarios(o){
  const track=o.track?{track:o.track}:{}
  if(o.mode==='grid'){
    for(let n=0;n<parts.length**3;n++)for(let part=0;part<parts.length;part++){
      const cfg={...solo(n,part,4,o.laps),...track}
      for(let i=1;i<=3;i++)cfg.cars[i].part=Math.floor(n/parts.length**(i-1))%parts.length
      for(let slot=0;slot<4;slot++)yield {cfg,slot}
    }
    return
  }
  for(let i=0;i<o.runs;i++){
    const roll=event=>createHash('sha256').update([o.seed,i,event].join('/')).digest().readUInt32LE()
    let hand=draw(roll(0))
    const desired=o.prefer-1
    for(let j=1;j<=o.refresh && !hand.includes(desired);j++)hand=draw(roll(j))
    const part=hand.includes(desired)?desired:hand[Math.floor(roll('pick')/2**32*hand.length)]
    const cfg={...solo(roll('race'),part,o.duckField??4,o.laps),...track}
    for(let slot=0;slot<(o.rotate?cfg.cars.length:1);slot++)yield {cfg,slot}
  }
}

function gripTotals(){
  return {drifts:0,slips:0,slipTicks:0,spins:0,walls:0,emptyLap:0,empty:0}
}
function addGrip(t,c){
  for(const k of ['drifts','slips','slipTicks','spins','walls','emptyLap'])t[k]+=c[k]
  if(c.emptyLap)t.empty++
}
function gripReport(t){
  return {drifts:t.drifts/t.n,slips:t.slips/t.n,slipSeconds:t.slipTicks/hz/t.n,
    spins:t.spins/t.n,walls:t.walls/t.n,emptyPct:100*t.empty/t.n,emptyLap:t.empty?t.emptyLap/t.empty:null}
}
// Ticks. The forest allows 60 seconds per lap, longer circuits proportionally more.
function timeLimit(race){return 60*hz*race.laps*race.trackLength/courseOf().length}
function run(cfg,slot,model,o){
  const cars=cfg.cars.slice()
  const player={...cars.shift(),model}
  if(o.warp)player.skill='warp'
  if(o.driving)player.driving=o.driving
  cars.splice(slot,0,player)
  const race=new Race({...cfg,cars}), car=race.cars[slot]
  for(const c of race.cars){
    if(o.delay)c.startTick=Math.round(o.delay[c.id]*hz)
    c.d=o.lead?.[c.id]??0
  }
  const rolls=[]
  let passes=0
  // Ignore initial ties. Count each change from trailing to leading a rival.
  const ahead=race.cars.map(other=>car.d>=other.d)
  while(!race.done){
    if(race.tick>=timeLimit(race))throw Error('模擬超時 '+JSON.stringify({...cfg,cars}))
    race.step()
    if(car.jumpCount>rolls.length)rolls.push(car.jumpSeconds)
    if(isFinite(car.time))continue
    for(const other of race.cars){
      if(car.d===other.d)continue
      if(car.d>other.d && !ahead[other.id])passes++
      ahead[other.id]=car.d>other.d
    }
  }
  return {rank:race.order.indexOf(car)+1,time:car.time,hits:car.hits,tire:car.tire,passes,car,rolls,warpUses:car.warpUses}
}

// One complete observation per dash end or contiguous fast, empty-tire segment.
// Count the first new skid only. Keep short finish windows separate.
export function tireObserver(c,stats){
  let ended=0,segment='',pending,fast
  let slips=c.slips,hits=c.hits+c.walls
  function start(key){
    const row=stats[key]??={n:0,skids:0,contact:0,contactSkids:0,short:0}
    return {row,contact:!!c.impact,age:0}
  }
  function observe(w,end){
    if(!w)return
    w.contact ||= hits!==c.hits+c.walls
    const skid=c.slips>slips
    w.age++
    if(!skid && w.age<1.5*hz && !end)return w
    const r=w.row
    if(end && w.age<1.5*hz){r.short++;return}
    r.n++
    r.skids+=Number(skid)
    r.contact+=Number(w.contact)
    r.contactSkids+=Number(skid && w.contact)
  }
  return ()=>{
    if(c.dashCount>ended && (!c.dashLeft || isFinite(c.time))){
      ended=c.dashCount
      pending=start(c.tire===0?'empty':c.tire<35?'low':c.tire<70?'mid':'high')
    }
    pending=observe(pending,isFinite(c.time))
    const next=!c.tire && c.v>=30?(c.curve?'bend':'straight'):''
    if(segment!==next){
      // Close the preceding segment before counting this tick.
      if(fast){
        fast.row.n++
        fast.row.contact+=Number(fast.contact)
      }
      segment=next
      fast=next?start(next):undefined
    }
    fast=observe(fast,false)
    slips=c.slips
    hits=c.hits+c.walls
  }
}
function duel(o){
  const tireStats={}
  const totals=new Map()
  let races=0
  for(const {cfg} of scenarios(o)){
    // Swap just the subject's chassis, keeping all four parts and skills fixed.
    const lineups=o.duckMatch
      ? cfg.cars.map((_,i)=>i).flatMap(slot=>['standard','duck'].map(model=>({slot,model})))
      : ids.map(model=>({slot:null,model}))
    for(const {model,slot} of lineups){
      for(const mask of o.duckField?[0]:[3,5,6,9,10,12]){
        const cars=cfg.cars.map((c,i)=>{
          const opponent=!o.duckField && i===(slot+1)%4?'agile':'standard'
          return {...c,model:slot===null||i===slot?model:opponent,
            skill:o.duckField?undefined:mask&(1<<i)?'dash':'warp'}
        })
        const race=new Race({...cfg,cars})
        race.leakStep=o.leakStep
        race.dashSpeed=o.dashSpeed
        race.dashDuration=o.dashDuration
        const observers=race.cars.filter(c=>slot===null||c.id===slot).map(c=>tireObserver(c,tireStats))
        while(!race.done){
          if(race.tick>=timeLimit(race))throw Error('對抗超時 '+cfg.seed)
          race.step()
          for(const observe of observers)observe()
        }
        races++
        race.order.forEach((c,i)=>{
          if(slot!==null && c.id!==slot)return
          const skill=o.duckField?'無技能':c.dash?'暴走衝鋒':'亞空間跳躍'
          const groups=o.duckMatch?[models[model].name,models[model].name+' × '+parts[c.part].name]:['總計',models[model].name,parts[c.part].name]
          for(const group of groups){
            const key=group+skill
            if(!totals.has(key))totals.set(key,{group,skill,n:0,wins:0,rank:0,time:0,casts:0,portals:0,used:0,ticks:0,tire:0,hits:0,misses:0,leaks:0,...gripTotals()})
            const t=totals.get(key)
            t.n++
            t.wins+=Number(i===0)
            addGrip(t,c)
            t.rank+=i+1
            t.time+=c.time
            t.tire+=c.tire
            t.hits+=c.hits
            t.misses+=c.misses
            t.leaks+=Number(c.size<1)
            const count=c.dash?c.dashCount:c.jumpCount
            t.casts+=count
            t.portals+=c.warpUses
            t.used+=Number(count>0)
            t.ticks+=c.dashTicks
          }
        })
      }
    }
  }
  const rows=[...totals.values()].map(t=>({
    ...gripReport(t),group:t.group,skill:t.skill,n:t.n,wins:t.wins,winPct:100*t.wins/t.n,rank:t.rank/t.n,
    seconds:t.time/t.n,casts:t.casts/t.n,portals:t.portals/t.n,activationPct:100*t.used/t.n,
    dashSeconds:t.ticks?t.ticks/hz/t.casts:null,tirePct:t.tire/t.n,
    hits:t.hits/t.n,misses:t.misses/t.n,leakPct:100*t.leaks/t.n
  }))
  const {out,...settings}=o
  return {settings,rules:solo(0,0).version,models,parts,dashRules:{...dashRules,speed:o.dashSpeed,duration:o.dashDuration},hz,races,rows,tireStats}
}
export function simulate(o){
  if(o.mode==='duel')return duel(o)
  const totals=new Map()
  function record(group,label,r){
    const key=group+'/'+label
    if(!totals.has(key))totals.set(key,{group,label,n:0,wins:0,rank:0,time:0,hits:0,passes:0,...gripTotals(),tire:0})
    const t=totals.get(key)
    t.n++
    t.wins+=Number(r.rank===1)
    addGrip(t,r.car)
    for(const k of ['rank','time','hits','passes','tire'])t[k]+=r[k]
  }
  const selected=o.model?[o.model]:ids
  let races=0
  for(const {cfg,slot} of scenarios(o)){
    for(const model of selected){
      const r=run(cfg,slot,model,o)
      const name=models[model].name, part=parts[cfg.cars[0].part].name
      record('車款',name,r)
      record('零件',part,r)
      record('搭配',name+' × '+part,r)
      record('起跑位',String(slot+1),r)
      if(o.warp){
        record('跳躍',r.rolls.length?'已發動':'未發動',r)
        record('開啟蟲洞',r.warpUses+' 次',r)
        record('跳躍次數',r.rolls.length+' 次',r)
        for(const seconds of r.rolls)record('骰點',seconds+' 秒',r)
      }
      if(o.mode==='grid'||o.rotate)record('車款與起跑位',name+' '+(slot+1),r)
      races++
    }
  }
  const rows=Array.from(totals.values(),t=>({
    group:t.group,label:t.label,n:t.n,wins:t.wins,winPct:100*t.wins/t.n,
    rank:t.rank/t.n,seconds:t.time/t.n,hits:t.hits/t.n,passes:t.passes/t.n,...gripReport(t),tirePct:t.tire/t.n
  })).sort((a,b)=>a.group===b.group?b.winPct-a.winPct:a.group<b.group?-1:1)
  const {out,...settings}=o
  return {settings,rules:solo(0,0).version,models,parts,races,rows}
}
if(import.meta.main){
  try{
    const o=options(process.argv.slice(2))
    if(o.help){
      console.log(`npm run balance -- [--mode solo] [--laps 3] [--runs 1000] [--seed 42] [--prefer 1 --refresh 2] [--out report.json]
所有模式可加 --track industrial-a 改跑工業港、--track coast-b 改跑海岸公路、--track night-market-c 改跑港邊夜市，預設森林賽道。
solo 可加 --rotate 讓每次抽選輪換四個起跑格。
solo / grid 可加 --model growth 只統計指定車款。每款車同一批抽選，固定第一格。預設任選一件、不刷新。可指定偏好與最多刷新次數。
--mode duel --duck-match 可加 --duck-field 2 至 4（全員無技能，對手標準型）及 --leak-step 0 至 5（每階減速百分點）。
加 --warp 啟用玩家亞空間跳躍（僅 solo），預設無技能。
solo / grid 可加 --driving aggressive 或 safe 指定受測車的駕駛策略，對手維持標準。
npm run balance -- --mode duel --runs 500 --seed 42 [--dash-speed 1.65] [--dash-seconds 2]
duel 的 --out 包含 tireStats，統計暴衝結束與零胎量高速路段起算 1.5 秒內的新打滑。
同車款 2 台衝鋒對 2 台跳躍，每組抽選輪換六種技能排列，每款車各跑一輪。
加 --duck-match 輪換單台受測車為標準型或橡皮鴨，對手兩標準一靈活，僅統計受測車。
${parts.map((p,i)=>(i+1)+' '+p.name).join('  ')}
npm run balance -- --mode grid [--out grid.json] [--delay 0,0.05,0.1,0.15] [--lead 3,2,1,0]
依第一至第四格指定延遲秒數（0 至 0.5，取最近 1/120 秒）或前移公尺（0 至 10），共用終點與計時。
遍歷對手零件排列、玩家零件與四個起跑位。兩種模式的對手均為標準型，全部零調校。`)
    }else{
      const result=simulate(o)
      if(o.mode==='duel'){
        console.log(result.settings,'共',result.races,'場',o.duckMatch?'鴨車配對對照，僅統計受測車':'每場同車款，兩車各用一種技能，勝率以單車計')
        console.table(result.rows.map(r=>({
          分組:r.group,技能:r.skill,出賽:r.n,冠軍:r.wins,'單車勝率%':r.winPct.toFixed(2),
          名次:r.rank.toFixed(2),秒數:r.seconds.toFixed(2),'剩餘胎量%':r.tirePct.toFixed(2),開啟蟲洞:r.portals.toFixed(2),發動次數:r.casts.toFixed(2),
          '發動率%':r.activationPct.toFixed(2),每次衝刺秒數:r.dashSeconds?.toFixed(2)??'-',
          碰撞:r.hits.toFixed(2),閃避:r.misses.toFixed(2),'漏風率%':r.leakPct.toFixed(2)
        })))
      }else{
      console.log(result.settings,'共',result.races,'場，對手均為標準型，全車零調校')
      console.log(o.mode==='grid'?'完整枚舉，輪換四個起跑位':o.rotate?'每組抽選輪換四個起跑位':'第一格起跑，三選一，未抽到偏好時刷新至上限再任選')
      console.table(result.rows.map(r=>({
        分組:r.group,項目:r.label,場次:r.n,'勝率%':r.winPct.toFixed(2),平均名次:r.rank.toFixed(2),
        平均秒數:r.seconds.toFixed(3),平均碰撞:r.hits.toFixed(2),打滑:r.slips.toFixed(2),滑行秒數:r.slipSeconds.toFixed(2),打轉:r.spins.toFixed(2),撞牆:r.walls.toFixed(2),歸零圈:r.emptyLap?.toFixed(1)??"-",平均甩尾:r.drifts.toFixed(2),平均超車:r.passes.toFixed(2),剩餘胎量:r.tirePct.toFixed(2)
      })))
      }
      if(o.out)writeFileSync(o.out,JSON.stringify(result,null,2)+'\n',{flag:'wx'})
    }
  }catch(err){console.error(err.message);process.exitCode=1}
}
