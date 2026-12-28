import type {Simulator} from '../../rulesets/index.ts'
import type {RaceConfig} from './race.ts'
import {detect,type CauseId,type Detected,type Incident,type IncidentKind,type PartInfo} from './incidents.ts'

// The crash report on the results page: a few incidents of one car, told with fixed templates, and a
// build tip from what caused them. Rule based and deterministic, no DOM and no network here.

export type ReportEntry={t:number,tick:number,kind:IncidentKind,causes:CauseId[],stamp:string,text:string}
export type Report={carId:number,entries:ReportEntry[],tip:string,clean?:string}

// What the incident was. {other} is the other car's name.
const what:Record<IncidentKind,readonly string[]>={
  spin:['車子決定自己跳華爾滋。','原地轉了一圈，順便欣賞風景。','方向盤還在，車頭已經去別的地方了。'],
  slip:['輪胎開始溜冰。','車尾偷偷往外滑了一下。','抓地力短暫請假。'],
  wall:['跟護欄來了個深情擁抱。','親自測試護欄品質：合格。','在牆上蓋了一個車印。'],
  drift:['帥氣甩尾。','甩了一個漂亮的尾。'],
  turbo:['渦輪噴發。','出彎渦輪點火。'],
  rearHit:['從後面親了 {other} 一下。','用車頭跟 {other} 打招呼，力道稍大。','追撞 {other}，保險公司已讀不回。'],
  rearEnded:['被 {other} 從後面親了一下。','{other} 從後面送來一份驚喜。','屁股被 {other} 蓋了章。'],
  side:['跟 {other} 擦身而過，火花四濺。','和 {other} 肩並肩，肩膀太硬。','跟 {other} 互相磨了一下車門。'],
  pass:['超過 {other}，揮手道別。','從 {other} 旁邊溜了過去。','把 {other} 留在後照鏡裡。'],
  passed:['被 {other} 超車，只能欣賞車尾燈。','{other} 從旁邊呼嘯而過。','讓了一個位置給 {other}，並不是自願的。'],
  lead:['搶下領先，前面的空氣特別新鮮。','衝到第一，前面終於沒有車了。','坐上領頭的位子。'],
  lostLead:['領先被 {other} 搶走。','{other} 接管了第一名的寶座。','第一名的位子被 {other} 坐走了。'],
  interrupted:['技能放到一半被打斷。','大招施法失敗。','技能被硬生生腰斬。'],
  pitPart:['進站抽到新零件。','維修站送了個小禮物。'],
  launch:['被撞上天，短暫轉職成飛機。','起飛！可惜沒有買機票。','離地升空，視野極佳。'],
  land:['跟 {other} 在空中相會，然後疊在一起。','從天而降，和 {other} 撞個正著。'],
  spikes:['踩中道刺，輪胎嘆了一口氣。','跟道刺來了個親密接觸。'],
  fate:['被命運點名。','老天爺突然想起了這台車。']
}
// Why. noun is how it reads among two suspects; lines stand alone when it is the only cause.
// {part} is the car's part, {penalty} its cornering penalty.
const why:Record<CauseId,{noun:string,lines:readonly string[]}>={
  overload:{noun:'抓地力透支',lines:['過彎太有自信，輪胎表示不同意。','要求輪胎做到它做不到的事。']},
  banana:{noun:'{part}',lines:['嫌疑犯：{part}（過彎 −{penalty}%）。','主嫌：{part}，它本來就不太想抓地。','{part} 果然名不虛傳。']},
  noGrip:{noun:'抓地配點掛零',lines:['抓地配點掛零，輪胎只好靠意志力。','抓地點數一點都沒給，輪胎很委屈。']},
  worn:{noun:'磨光的輪胎',lines:['輪胎已經磨到可以當鏡子照。','胎紋早就退休了。','輪胎快見底了，進站不丟臉。']},
  drifting:{noun:'甩尾甩過頭',lines:['甩尾甩得太投入，忘了收回來。','漂移太嗨，回不來了。']},
  braking:{noun:'一腳重煞',lines:['一腳煞車踩到底，車子不太開心。','煞車踩得太急。']},
  awd:{noun:'連四驅都拉不住',lines:['連四驅都拉不住，這次真的太猛。','四驅盡力了。']},
  bumped:{noun:'剛被撞到',lines:['剛被撞完，還在頭暈。','前一秒的碰撞還沒消化完。']},
  noProtection:{noun:'防護配點掛零',lines:['防護點數多一點，親起來比較不痛。','防護配點掛零，車殼跟紙一樣薄。']},
  armored:{noun:'厚車殼',lines:['防護點滿，撞一下只是抓癢。','車殼夠厚，不痛不癢。']},
  noHandling:{noun:'操控配點掛零',lines:['操控點數掛零，方向盤有點黏。','操控沒配點，閃不開也是正常。']},
  duck:{noun:'鴨子體質',lines:['橡皮鴨嘛，彈一下就好。','鴨子很 Q，撞一下沒差。']},
  turbo:{noun:'出彎渦輪',lines:['渦輪剛好噴發，一路順風。','出彎渦輪一開，誰都擋不住。']},
  engine:{noun:'引擎配點',lines:['引擎點數沒有白點。','引擎配點在背後撐腰。']},
  noEngine:{noun:'引擎配點掛零',lines:['引擎點數掛零，直道上追不太動。','引擎沒配點，只能目送。']},
  rivalSlip:{noun:'對手自己失誤',lines:['對方自己先打滑，撿到便宜。','趁對手在溜冰時路過。']},
  rivalBrake:{noun:'前車急煞',lines:['前車說停就停，來不及反應。','前面那台突然踩死煞車。']},
  ownSlip:{noun:'自己還在打滑',lines:['自己還在溜冰，對手順手路過。','打滑的時候被趁虛而入。']},
  pit:{noun:'正在進站',lines:['正在進站，位置先寄放一下。','進站換胎，不算輸。']},
  dash:{noun:'暴走衝鋒',lines:['暴走衝鋒一開，什麼都擋不住。','衝鋒衝好衝滿。']},
  luck:{noun:'運氣',lines:['純屬意外，不怪任何人。','老天爺想看熱鬧。','說不出原因，大概是命。']}
}
const good:readonly IncidentKind[]=['pass','lead']
// Luck for a good incident.
const skill=['實力說話。','穩穩地開，就這樣過去了。','沒什麼祕訣，就是比較快。']
const blame=['嫌疑犯','主嫌','目擊者指證'],praise=['功臣','幕後推手','感謝']
// What to try next, by the cause that hurt most. Causes without a tip of their own borrow one.
const tips:Partial<Record<CauseId,readonly string[]>>={
  overload:['下次試試：抓地配點加一點，過彎就不用跳舞。','下次試試：多點一點抓地，讓輪胎有底氣。'],
  banana:['下次試試：換掉{part}，或用抓地點數補回來。','下次試試：{part} 跑得快但不愛轉彎，抓地點數幫它一把。'],
  worn:['下次試試：輪胎撐不到終點，抓地配點或換個不吃胎的零件。','下次試試：別讓輪胎跑到見底，省著點用。'],
  noProtection:['下次試試：防護點數多一點，被親也不痛。','下次試試：點一點防護，撞車就當按摩。'],
  noHandling:['下次試試：操控點一點，閃車閃牆都比較順。','下次試試：多點操控，方向盤會聽話一點。'],
  noEngine:['下次試試：引擎配點加一點，直道追得回來。','下次試試：點一點引擎，別只能看車尾燈。']
}
const borrow:Partial<Record<CauseId,CauseId>>={noGrip:'overload',drifting:'overload',braking:'overload',awd:'overload',
  bumped:'noProtection',rivalBrake:'noProtection',duck:'noProtection',ownSlip:'overload',pit:'worn'}
const keep=['下次試試：同一套配裝再跑一場，看起來沒什麼好改的。','下次試試：什麼都別改，這套配裝很穩。']
const clean=['全程乾乾淨淨，保險公司感到失望。','零事故完賽，今天沒有新聞。','安安靜靜地跑完，肇事報告寫不出東西。']

// How much an incident is worth telling. Zero is never told.
const weight:Record<IncidentKind,number>={spin:5,wall:4,rearEnded:4,interrupted:4,lead:4,lostLead:4,launch:4,land:4,spikes:4,
  side:3,rearHit:3,fate:3,slip:2,pass:1,passed:1,pitPart:0,drift:0,turbo:0}
// Passes and lead changes in the first seconds are the grid sorting itself out.
export const settle=5
// The same thing again with the same car this soon is one incident.
export const repeat=3
const most=5,least=3,perKind=2

// m:ss, the time on the race clock.
export function stamp(t:number){
  const s=Math.max(0,Math.floor(t))
  return `${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`
}
// The same race always reads the same: variants are picked by the seed and the entry's place.
// A line already used in this report is skipped while the list has others.
function pick(list:readonly string[],seed:number,index:number,salt:number,used?:Set<string>){
  let x=Math.imul((seed>>>0)^Math.imul(index+1,0x9e3779b9)^Math.imul(salt+1,0x85ebca6b),0x7feb352d)
  x=Math.imul(x^(x>>>15),0x846ca68b)
  const start=((x^(x>>>16))>>>0)%list.length
  const line=Array.from(list,(_,i)=>list[(start+i)%list.length]).find(l=>!used?.has(l))??list[start]
  used?.add(line)
  return line
}
type Fill={other?:string,part:string,penalty:number}
const fill=(text:string,f:Fill)=>text.replaceAll('{other}',f.other??'對手').replaceAll('{part}',f.part).replaceAll('{penalty}',String(f.penalty))

// A cause as a few plain words, for the caster's digest.
export const causeNoun=(cause:CauseId,part:PartInfo)=>fill(why[cause].noun,{part:part.name,penalty:part.penalty})

export function choose(incidents:Incident[],carId:number):Incident[]{
  const mine=incidents.filter(i=>i.carId===carId && weight[i.kind]>0 && !(['pass','passed','lead','lostLead'].includes(i.kind) && i.t<settle))
  const merged:Incident[]=[]
  for(const i of mine){
    if(merged.some(m=>m.kind===i.kind && m.otherId===i.otherId && i.t-m.t>=0 && i.t-m.t<repeat))continue
    // A skid that turns into a spin is told as the spin.
    if(i.kind==='slip' && mine.some(s=>s.kind==='spin' && s.t>=i.t && s.t-i.t<2))continue
    merged.push(i)
  }
  const worth=(i:Incident)=>weight[i.kind]+(i.kind==='pass' && i.causes.includes('turbo')?2:0)
  const ranked=merged.map((i,n)=>({i,n,w:worth(i)})).sort((a,b)=>b.w-a.w || a.n-b.n)
  const chosen:typeof ranked=[],kinds=new Map<IncidentKind,number>()
  for(const r of ranked){
    if(chosen.length>=most || (r.w<2 && chosen.length>=least))break
    if((kinds.get(r.i.kind)??0)>=perKind)continue
    kinds.set(r.i.kind,(kinds.get(r.i.kind)??0)+1)
    chosen.push(r)
  }
  return chosen.sort((a,b)=>a.n-b.n).map(r=>r.i)
}

export type ReportInput={detected:Detected,config:RaceConfig,names:string[],me:number,seed?:number}
export function report({detected,config,names,me,seed=config.seed}:ReportInput):Report{
  // A spectator reads about the winner.
  const carId=me>=0 && me<config.cars.length?me:detected.order[0]??0
  const {name,penalty}=detected.parts[carId]??{name:'零件',penalty:0}
  const part={part:name,penalty}
  const used=new Set<string>()
  const entries=choose(detected.incidents,carId).map((i,index):ReportEntry=>{
    const f:Fill={other:i.otherId===undefined?undefined:names[i.otherId],...part}
    const head=fill(pick(what[i.kind],seed,index,1,used),f)
    const [first,second]=i.causes
    const tail=second
      ?`${pick(good.includes(i.kind)?praise:blame,seed,index,2,used)}：${fill(why[first].noun,f)}，加上${fill(why[second].noun,f)}。`
      :fill(pick(first==='luck' && good.includes(i.kind)?skill:why[first].lines,seed,index,3,used),f)
    return {t:i.t,tick:i.tick,kind:i.kind,causes:i.causes,stamp:stamp(i.t),text:`${head}${tail}`}
  })
  const result:Report={carId,entries,tip:tip(entries,seed,part)}
  if(!entries.length)result.clean=pick(clean,seed,0,5)
  return result
}
// The cause behind most of the trouble, weighed by how bad each incident was; the first cause counts double.
function tip(entries:ReportEntry[],seed:number,part:Omit<Fill,'other'>){
  const score=new Map<CauseId,number>()
  for(const e of entries){
    if(good.includes(e.kind))continue
    e.causes.forEach((c,i)=>{
      const id=tips[c]?c:borrow[c]
      if(id)score.set(id,(score.get(id)??0)+weight[e.kind]*(i?1:2))
    })
  }
  const best=[...score].sort((a,b)=>b[1]-a[1])[0]?.[0]
  return fill(pick(best?tips[best]!:keep,seed,0,4),{...part})
}
// Re-runs the race of a record on its own ruleset and writes its report.
export function reportFor(sim:Simulator,config:RaceConfig,names:string[],me:number):Report{
  return report({detected:detect(sim,config),config,names,me})
}

// The short form for a hint on screen while the race runs: what happened, after its main cause when
// there is one ("抓地力透支→原地轉圈"). Same causes and nouns as the report. Drifts are too common to tell.
const short:Record<IncidentKind,string>={
  spin:'原地轉圈',slip:'輪胎溜冰',wall:'親吻護欄',drift:'',turbo:'渦輪增壓 發動！',
  rearHit:'追撞 {other}',rearEnded:'被 {other} 追撞',side:'和 {other} 擦撞',
  pass:'超車 {other}！',passed:'被 {other} 超車',lead:'搶下領先！',lostLead:'領先被 {other} 搶走',
  interrupted:'技能被打斷',pitPart:'進站抽到新零件',launch:'被撞上天',land:'和 {other} 空中相撞',spikes:'踩中道刺',fate:'被命運點名'
}
export const told=(kind:IncidentKind)=>short[kind]!==''
// named puts the car's name in front, for hints about every car.
export function hintText(incident:Incident,names:readonly string[],parts:readonly PartInfo[],named=false):string{
  const {name,penalty}=parts[incident.carId]??{name:'零件',penalty:0}
  const f:Fill={other:incident.otherId===undefined?undefined:names[incident.otherId],part:name,penalty}
  const cause=incident.causes[0]
  const head=cause && cause!=='luck' && incident.kind!=='turbo'?`${fill(why[cause].noun,f)}→`:''
  return `${named?`${names[incident.carId]??''}：`:''}${head}${fill(short[incident.kind],f)}`
}
