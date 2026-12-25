import {teamResult,loadHistory,parseRecord,checkRecord,historyLimit,isFavorite,newFavorite,readFavorite,type RaceRecord,type FavoriteEntry} from './history'
import {favorites} from './favorites'
import {importCommentary,type Redo} from '../commentary/broadcast'
import {unzip} from './zip'
import {main,ui} from '../ui/chrome'
import {lineupOf} from '../game/lineup'
import {cityTracks} from '../game/cityTracks'
import type {StartRace} from '../game/raceController'
import {exportButton,recordName,recordText,redoDialog} from './exportDialog'
import {askCaster,casterStatus} from '../commentary/casterDialog'

function summary(record:RaceRecord){
  const {config,results}=record,{me,names,humans}=lineupOf(record)
  const people=humans?`${humans.filter(Boolean).length} 人 · `:''
  if(config.mode==='chaos'){
    return `${people}惡搞 · ${config.track?cityTracks[config.track].name+' · ':''}${teamResult(record,'勝 ',':')} · ${config.laps} 圈${config.chaos?' · 自訂設定':''} · 冠軍 ${names[results[0].id]} ${results[0].time.toFixed(3)} s`
  }
  const winner=results[0],place=results.findIndex(r=>r.id===me)+1
  return `${people}${config.track?cityTracks[config.track].name+' · ':''}${config.cars.length} 台 · ${config.laps} 圈 · 冠軍 ${names[winner.id]} ${winner.time.toFixed(3)} s${place?` · 你第 ${place} 名`:''}`
}
function when(savedAt:string){
  return new Date(savedAt).toLocaleString('zh-TW',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false})
}
const favoritePage=30
// Asks in place, next to the star, before a race leaves the favourites. Resolves true to remove it.
function confirmRemoval(button:HTMLButtonElement){
  return new Promise<boolean>(resolve=>{
    const ask=document.createElement('span')
    ask.className='confirmRemoval'
    ask.setAttribute('role','group')
    ask.setAttribute('aria-label','確認移出我的最愛')
    ask.innerHTML='<small>移出最愛？</small><button class="remove">移出</button><button>取消</button>'
    const [remove,cancel]=ask.querySelectorAll('button')
    const finish=(answer:boolean)=>{
      ask.remove()
      button.hidden=false
      button.focus()
      resolve(answer)
    }
    remove.onclick=()=>finish(true)
    cancel.onclick=()=>finish(false)
    button.hidden=true
    button.after(ask)
    cancel.focus()
  })
}
// A star for the unlimited favourites list. toggle does the storage work and reports whether it succeeded.
function star(on:boolean,toggle:(on:boolean)=>Promise<boolean>,changed=()=>{},labelled=false){
  const button=document.createElement('button')
  button.className='star'
  const sync=()=>{
    button.setAttribute('aria-pressed',String(on))
    button.title=on?'移出我的最愛':'加入我的最愛'
    button.innerHTML=ui.star+(labelled?`<span>${on?'已加入最愛':'加入最愛'}</span>`:'')
    if(!labelled)button.setAttribute('aria-label',button.title)
  }
  button.onclick=async()=>{
    if(on && !await confirmRemoval(button))return
    button.disabled=true
    const done=await toggle(!on)
    button.disabled=false
    if(!done)return
    on=!on
    sync()
    changed()
  }
  sync()
  return button
}
const cannotSave='我的最愛無法儲存，請稍後再試'
// known is the favourites list already fetched for the rows being drawn.
export function favoriteButton(record:RaceRecord,known:FavoriteEntry[],report:(message:string)=>void,changed=()=>{},labelled=false){
  const {entry,text}=newFavorite(record)
  return star(isFavorite(known,record),async on=>{
    const store=await favorites()
    const done=await (on?store.save(entry,text):store.remove(entry.id))
    if(!done)report(cannotSave)
    return done
  },changed,labelled)
}
export function historyDialog(start:StartRace){
  const dialog=document.createElement('dialog')
  dialog.id='history'
  dialog.setAttribute('aria-labelledby','historyTitle')
  dialog.innerHTML=`<strong id="historyTitle">比賽紀錄</strong>
    <div class="tabs" role="group" aria-label="紀錄分類"><button data-tab="recent">最近 ${historyLimit} 場</button><button data-tab="favorites"></button></div>
    <ol></ol>
    <small class="status" role="status"></small>
    <div class="historyActions"><button id="loadRecord" title="比賽紀錄 .json，或含實況語音的 .zip">載入紀錄重播</button><button id="closeHistory" class="go">關閉</button></div>
    <input type="file" accept=".json,.zip,application/json,application/zip" hidden>`
  const list=dialog.querySelector('ol')!,status=dialog.querySelector('.status')!
  const file=dialog.querySelector<HTMLInputElement>('input[type=file]')!
  const tabs=[...dialog.querySelectorAll<HTMLButtonElement>('.tabs button')]
  const report=(message:string)=>{status.textContent=message}
  // Only races from the recent list go back into it; loaded files and favourites replay without saving.
  const replay=(record:RaceRecord,save:boolean,redo?:Redo)=>{dialog.close();start(record.config,save,lineupOf(record),true,{redo})}
  // 重做實況 needs the dev server: the rows drop it once the page knows there is none.
  const redoButton=(name:string,record:()=>Promise<RaceRecord|undefined>,go:(redo:Redo)=>void)=>{
    const button=action('重做實況',async()=>{
      // A favourite's race is only read here.
      const race=await record()
      if(race?.config.mode==='chaos')return report('惡搞模式還沒有實況轉播')
      if(race?.players)return report('多人比賽沒有實況轉播')
      redoDialog(name,record,go)
    })
    button.className='redo'
    return button
  }
  askCaster(()=>dialog.classList.toggle('noCaster',!casterStatus))
  const count=async()=>{
    const list=await (await favorites()).list()
    tabs[1].textContent='我的最愛'+(list?` ${list.length}`:'')
  }
  const action=(label:string,onclick:()=>void)=>{
    const button=document.createElement('button')
    button.textContent=label
    button.onclick=onclick
    return button
  }
  const row=(title:string,detail:HTMLElement|string,buttons:HTMLElement[])=>{
    const item=document.createElement('li')
    item.innerHTML='<div><b></b></div>'
    item.querySelector('b')!.textContent=title
    if(typeof detail==='string'){
      const small=document.createElement('small')
      small.textContent=detail
      item.firstElementChild!.append(small)
    }else item.firstElementChild!.append(detail)
    item.append(...buttons)
    return item
  }
  let stopWatching=()=>{}
  // One favourite: its name and memo only. The race JSON is read when it is replayed or exported.
  // gone runs after the player confirms removing the race and its row has been taken out.
  const favoriteRow=(entry:FavoriteEntry,gone:()=>void)=>{
    const memo=document.createElement('input')
    memo.className='memo'
    memo.value=entry.memo??''
    memo.maxLength=80
    memo.placeholder='加上備註'
    memo.setAttribute('aria-label',`${entry.name} 的備註`)
    memo.onchange=async()=>{if(!await (await favorites()).memo(entry.id,memo.value))report(cannotSave)}
    let text:string|null=null
    // The race JSON is fetched on first use only.
    const load=async()=>text??=await (await favorites()).text(entry.id)
    const remove=async()=>{
      const done=await (await favorites()).remove(entry.id)
      if(!done)report(cannotSave)
      return done
    }
    const open=async(act:(record:RaceRecord)=>void)=>{
      const found=readFavorite(await load())
      if(!found.record)return report(`${entry.name}：${found.error}`)
      try{act(await checkRecord(found.record))}
      catch(error){report(`${entry.name}：${(error as Error).message}`)}
    }
    const item=row(entry.name,memo,[star(true,remove,()=>{item.remove();gone()}),action('重播',()=>open(record=>replay(record,false))),
      redoButton(entry.name,async()=>readFavorite(await load()).record,redo=>void open(record=>replay(record,false,redo))),
      exportButton(entry.name,load)])
    return item
  }
  // The list is unlimited, so rows are drawn a page at a time as it scrolls.
  const showFavorites=(known:FavoriteEntry[])=>{
    list.replaceChildren()
    const entries=known.filter(e=>typeof e?.id==='string')
    let shown=0,removed=0
    const more=document.createElement('li')
    more.className='more'
    const watcher=new IntersectionObserver(seen=>{if(seen.some(e=>e.isIntersecting))page()},{root:list})
    const label=()=>{more.textContent=`已顯示 ${shown-removed} / ${entries.length-removed}`}
    const gone=()=>{
      removed++
      label()
      void count()
      if(removed===entries.length)list.innerHTML='<li class="empty">還沒有我的最愛，在紀錄旁點星號加入</li>'
    }
    const page=()=>{
      const rows=entries.slice(shown,shown+favoritePage).map(entry=>favoriteRow(entry,gone))
      shown+=rows.length
      more.before(...rows)
      label()
      if(shown>=entries.length){watcher.disconnect();more.remove()}
    }
    list.append(more)
    page()
    if(more.isConnected)watcher.observe(more)
    stopWatching=()=>watcher.disconnect()
  }
  let showing=0
  const show=async(tab:string)=>{
    tabs.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.tab===tab)))
    stopWatching()
    report('')
    // A slower answer for a tab the player already left must not replace the newer one.
    const turn=++showing
    const known=await (await favorites()).list()
    if(turn!==showing)return
    let empty='還沒有完成的比賽'
    if(tab==='recent'){
      const records=loadHistory()
      if(records.length)return list.replaceChildren(...records.map(record=>row(when(record.savedAt),summary(record),
        [favoriteButton(record,known??[],report,count),action('重播',()=>replay(record,true)),
          ...record.config.mode==='chaos'||record.players?[]:[redoButton(recordName(record),async()=>record,redo=>replay(record,true,redo))],exportButton(recordName(record),recordText(record))])))
    }else{
      if(known?.length)return showFavorites(known)
      empty=known?'還沒有我的最愛，在紀錄旁點星號加入':'我的最愛資料無法讀取'
    }
    list.innerHTML=`<li class="empty">${empty}</li>`
  }
  tabs.forEach(b=>{b.onclick=()=>void show(b.dataset.tab!)})
  void count()
  void show('recent')
  dialog.querySelector<HTMLButtonElement>('#loadRecord')!.onclick=()=>file.click()
  file.onchange=async()=>{
    const selected=file.files?.[0]
    file.value=''
    if(!selected)return
    try{
      const bytes=new Uint8Array(await selected.arrayBuffer())
      if(bytes[0]!==0x50 || bytes[1]!==0x4b)return replay(await checkRecord(parseRecord(JSON.parse(new TextDecoder().decode(bytes)))),false)
      // A .zip from 匯出 › 含實況語音: the race, plus the commentary handed to the dev server.
      const entries=await unzip(bytes,64<<20)
      const found=entries.find(e=>e.name==='record.json')
      if(!found)throw Error('壓縮檔裡沒有 record.json')
      const record=await checkRecord(parseRecord(JSON.parse(new TextDecoder().decode(found.data))))
      if(!entries.some(e=>e.name.startsWith('commentary/')))return replay(record,false)
      report('載入實況語音中…')
      try{await importCommentary(bytes)}
      catch(error){
        report(`實況語音無法載入：${(error as Error).message}　`)
        status.append(action('只重播數據',()=>replay(record,false)))
        return
      }
      dialog.close()
      start(record.config,false,lineupOf(record),true,{cast:true})
    }
    catch(error){report(error instanceof SyntaxError?'JSON 格式錯誤':(error as Error).message)}
  }
  dialog.querySelector<HTMLButtonElement>('#closeHistory')!.onclick=()=>dialog.close()
  dialog.onclose=()=>{stopWatching();dialog.remove()}
  main.append(dialog)
  dialog.showModal()
}
