import {loadHistory,pushRecord,saveHistory,type RaceRecord} from '../history/history'
import {favorites} from '../history/favorites'
import {soundButton} from '../audio/sound'
import {type Broadcast} from '../commentary/broadcast'
import {main} from '../ui/chrome'
import {outcome} from './chaos'
import {lineupOf} from './lineup'
import {teamResult} from '../history/history'
import type {StartRace} from './raceController'
import {exportDialog,recordName,recordText,redoDialog} from '../history/exportDialog'
import {favoriteButton} from '../history/historyDialog'
import {simulator} from '../../rulesets/index.ts'
import {reportFor,type Report} from './incidentReport'
import {seekTarget} from './incidentHints'

export function showResults(record:RaceRecord,save:boolean,table:string,start:StartRace,leave:()=>void,caster?:Broadcast,room=false){
  const saved=save && saveHistory(pushRecord(loadHistory(),record)),replayed=!save
  const teams=record.config.mode==='chaos'?outcome(record.results,record.config):undefined
  const lineup=lineupOf(record)
  const title=teams?teamResult(record,'獲勝　',' : '):'最終排名'
  // The ranking and what to do next come first; the crash report waits behind its own button.
  main.innerHTML=`<section class="results${teams?' pack':''}"><strong>${title}</strong>${teams?.tied?'<small>同分，先衝線者勝</small>':''}<div class="ranking">${table}</div>
    <div class="resultActions"><button id="replay">看重播</button><button id="exportRecord">匯出資料</button></div>
    <button class="go">${room?'回房間再來一場':'重新開始'}</button>
    <details class="crashReport"><summary>肇事報告</summary><div class="reportBody" aria-busy="true"><p class="pending">鑑識人員趕往現場中…</p></div></details>
    <small class="seed">${record.config.cars.length} 台 · ${record.config.laps} 圈${replayed?' · 重播不存入最近紀錄':saved?' · 已存入比賽紀錄':' · 瀏覽器無法儲存，請匯出 JSON'}</small></section>`
  const note=main.querySelector('.results .seed')!
  void favorites().then(store=>store.list()).then(known=>{
    main.querySelector('.resultActions')?.append(favoriteButton(record,known??[],message=>{note.textContent=message},undefined,true))
  })
  main.querySelector<HTMLButtonElement>('#replay')!.onclick=()=>start(record.config,!replayed,lineup,true)
  main.querySelector<HTMLButtonElement>('#exportRecord')!.onclick=()=>exportDialog(recordName(record),recordText(record))
  if(caster){
    const button=document.createElement('button')
    button.className='wide'
    button.textContent='下載轉播音軌'
    button.onclick=async()=>{
      button.disabled=true
      button.textContent='合併中…'
      try{
        const link=document.createElement('a')
        link.href=await caster.merge()
        link.download=`auto-crash-commentary-${caster.key}.mp3`
        link.click()
        button.textContent='下載轉播音軌'
      }catch(error){
        button.textContent='合併失敗：'+(error as Error).message
      }
      button.disabled=false
    }
    const redo=document.createElement('button')
    redo.className='wide'
    redo.textContent='重做實況'
    redo.onclick=()=>redoDialog(recordName(record),async()=>record,how=>start(record.config,!replayed,lineup,true,{redo:how}))
    main.querySelector('.resultActions')!.append(button,redo)
  }
  main.querySelector<HTMLButtonElement>('.results .go')!.onclick=leave
  // An entry replays the race from a little before it.
  const jump=(t:number)=>start(record.config,!replayed,lineup,true,{at:seekTarget(t)})
  // Worked out the first time it is opened: it re-runs the race.
  const report=main.querySelector<HTMLDetailsElement>('.results .crashReport')!
  report.addEventListener('toggle',()=>{
    if(report.open && !report.dataset.filled){
      report.dataset.filled='1'
      fillReport(report,record,lineup.names,lineup.me,jump)
    }
  })
  main.querySelector('.results')!.append(soundButton)
}

// The report re-runs the race, so it comes in after the page is drawn. A page left meanwhile is not touched.
function fillReport(section:HTMLDetailsElement,record:RaceRecord,names:string[],me:number,jump:(t:number)=>void){
  setTimeout(async()=>{
    try{
      const sim=await simulator(record.config.version)
      if(!section.isConnected)return
      drawReport(section,reportFor(sim,record.config,names,me),names,jump)
    }catch{
      section.remove()
    }
  },50)
}
// Each entry keeps its race time in data-t and is a button that replays the race from just before it.
function drawReport(section:HTMLDetailsElement,report:Report,names:string[],jump:(t:number)=>void){
  section.querySelector('summary')!.textContent=`肇事報告 · ${names[report.carId]??''}`
  const list=document.createElement('ol')
  for(const entry of report.entries){
    const item=document.createElement('li')
    item.dataset.t=String(entry.t)
    item.dataset.kind=entry.kind
    const time=document.createElement('time')
    time.textContent=entry.stamp
    const button=document.createElement('button')
    button.type='button'
    button.className='jump'
    button.title='重播這一段'
    button.append(time,` — ${entry.text}`)
    button.onclick=()=>jump(entry.t)
    item.append(button)
    list.append(item)
  }
  const lines=[report.clean,report.tip].filter(Boolean).map((text,i)=>{
    const p=document.createElement('p')
    p.className=i || !report.clean?'tip':'clean'
    p.textContent=text!
    return p
  })
  const body=section.querySelector('.reportBody')!
  body.replaceChildren(...(report.entries.length?[list]:[]),...lines)
  body.removeAttribute('aria-busy')
}
