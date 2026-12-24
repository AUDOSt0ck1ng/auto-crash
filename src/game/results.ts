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

export function showResults(record:RaceRecord,save:boolean,table:string,start:StartRace,leave:()=>void,caster?:Broadcast,room=false){
  const saved=save && saveHistory(pushRecord(loadHistory(),record)),replayed=!save
  const teams=record.config.mode==='chaos'?outcome(record.results,record.config):undefined
  const lineup=lineupOf(record)
  const title=teams?teamResult(record,'獲勝　',' : '):'最終排名'
  main.innerHTML=`<section class="results${teams?' pack':''}"><strong>${title}</strong>${teams?.tied?'<small>同分，先衝線者勝</small>':''}${table}
    <small class="seed">${record.config.cars.length} 台 · ${record.config.laps} 圈${replayed?' · 重播不存入最近紀錄':saved?' · 已存入比賽紀錄':' · 瀏覽器無法儲存，請匯出 JSON'}</small>
    <div class="resultActions"><button id="replay">重播此場</button><button id="exportRecord">匯出</button></div>
    <button class="go">${room?'回房間再來一場':'重新開始'}</button></section>`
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
  main.querySelector('.results')!.append(soundButton)
}
