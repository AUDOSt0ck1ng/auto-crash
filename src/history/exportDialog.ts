import {recordFileName,type RaceRecord} from './history'
import {hasCommentary,commentaryState,packCommentary,pickedCard,pickedPartner,type Redo} from '../commentary/broadcast'
import {main} from '../ui/chrome'
import {askCaster,casterStatus} from '../commentary/casterDialog'

function saveFile(data:Blob,name:string){
  const link=document.createElement('a')
  link.href=URL.createObjectURL(data)
  link.download=name
  link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),10000)
}
// 匯出 opens a small dialog with two choices: 完整, the race with its commentary voice as one
// .zip (offered when the dev server has this race's commentary), or 只有數據, the race's .json.
// text reads the record's JSON.
export function exportDialog(name:string,text:()=>Promise<string|null>){
  const dialog=document.createElement('dialog')
  dialog.id='exportDialog'
  dialog.className='choiceDialog'
  dialog.setAttribute('aria-labelledby','exportTitle')
  dialog.innerHTML=`<strong id="exportTitle">匯出比賽紀錄</strong><small class="choiceName"></small>
    <div class="choiceOptions">
      <button class="full" disabled><b>完整</b><small>紀錄＋實況語音，一個 .zip</small><em>檢查中…</em></button>
      <button class="data"><b>只有數據</b><small>比賽紀錄 .json</small></button>
    </div>
    <small class="status" role="status"></small>
    <div class="historyActions"><button class="cancel">取消</button></div>`
  dialog.querySelector('.choiceName')!.textContent=name
  const [full,data]=dialog.querySelectorAll<HTMLButtonElement>('.choiceOptions button')
  const note=full.querySelector('em')!,status=dialog.querySelector('.status')!
  const read=async()=>{
    const raw=await text()
    if(raw===null)status.textContent='找不到這場的紀錄資料'
    return raw
  }
  data.onclick=async()=>{
    const raw=await read()
    if(raw===null)return
    saveFile(new Blob([raw],{type:'application/json'}),name+'.json')
    dialog.close()
  }
  full.onclick=async()=>{
    full.disabled=data.disabled=true
    note.textContent='打包中…'
    try{
      const raw=await read()
      if(raw===null)return
      saveFile(await packCommentary(JSON.parse(raw)),name+'.zip')
      dialog.close()
    }catch(error){status.textContent='匯出失敗：'+(error as Error).message}
    finally{
      full.disabled=data.disabled=false
      note.textContent=''
    }
  }
  dialog.querySelector<HTMLButtonElement>('.cancel')!.onclick=()=>dialog.close()
  dialog.onclose=()=>dialog.remove()
  main.append(dialog)
  dialog.showModal()
  data.focus()
  void text().then(raw=>{
    let config
    try{config=JSON.parse(raw!).config}catch{}
    return config?hasCommentary(config):false
  }).then(has=>{
    if(!dialog.open)return
    full.disabled=!has
    note.textContent=has?'':has===null?'需用 npm run dev 開啟才能匯出實況語音':'這場沒有實況語音'
  })
}
export function exportButton(name:string,text:()=>Promise<string|null>){
  const button=document.createElement('button')
  button.textContent='匯出'
  button.onclick=()=>exportDialog(name,text)
  return button
}
// 重做實況 opens a small dialog: 重新配音 keeps the script and voices it with the picked card's voice;
// 重寫講稿 has the picked card's caster write a new script, and that is voiced again too. go replays the race,
// making the commentary on the waiting screen; the old one stays if that fails.
export function redoDialog(name:string,record:()=>Promise<RaceRecord|undefined>,go:(redo:Redo)=>void){
  const dialog=document.createElement('dialog')
  dialog.id='redoDialog'
  dialog.className='choiceDialog'
  dialog.setAttribute('aria-labelledby','redoTitle')
  dialog.innerHTML=`<strong id="redoTitle">重做實況</strong><small class="choiceName"></small>
    <p class="redoWho">檢查中…</p>
    <div class="choiceOptions">
      <button class="voice" disabled><b>重新配音</b><small>保留現在的講稿，用目前主播卡的聲音重轉語音</small><em>檢查中…</em></button>
      <button class="script" disabled><b>重寫講稿</b><small>由目前的主播重寫一份講稿，配音也會整個重轉</small><small class="cost">會呼叫主播 agent，會花額度</small><em>檢查中…</em></button>
    </div>
    <small class="choiceNote">完成後會取代這場現有的實況；失敗則保留原本的。想留舊版，請先用「匯出」裡的「完整」存一份。</small>
    <div class="historyActions"><button class="cancel">取消</button></div>`
  dialog.querySelector('.choiceName')!.textContent=name
  const [voice,script]=dialog.querySelectorAll<HTMLButtonElement>('.choiceOptions button')
  const pick=(redo:Redo)=>()=>{
    dialog.close()
    go(redo)
  }
  voice.onclick=pick('voice')
  script.onclick=pick('script')
  dialog.querySelector<HTMLButtonElement>('.cancel')!.onclick=()=>dialog.close()
  dialog.onclose=()=>dialog.remove()
  main.append(dialog)
  dialog.showModal()
  dialog.querySelector<HTMLButtonElement>('.cancel')!.focus()
  const allow=(button:HTMLButtonElement,problem?:string)=>{
    button.disabled=!!problem
    button.querySelector('em')!.textContent=problem??''
  }
  askCaster(async()=>{
    const found=await record()
    const state=found && await commentaryState(found.config)
    if(!dialog.open)return
    const status=casterStatus,card=pickedCard(status),partner=pickedPartner(status)
    const server=!status || !state?'需用 npm run dev 開啟':!status.tts?'找不到語音工具 uv':!card?'還沒有主播卡':undefined
    allow(voice,server??(!state!.lines?'這場還沒有講稿':
      state!.partner && !partner?'原本是雙人講稿，請先選賽評':!state!.partner && partner?'原本是單人講稿，要兩個人報請選「重寫講稿」':undefined))
    allow(script,server??(!status!.prompt?'缺少提示詞檔':!status!.agents.find(a=>a.name===card!.agent)?.found?`找不到經紀公司 ${card!.agent}`:undefined))
    // Who called it and who will call it again: the card picked in the caster settings.
    const pair=(caster:string,partner?:string)=>partner?`${caster}（主播）＋${partner}（賽評）`:caster
    const was=state?.cached?pair(state.caster?.name??'舊版主播',state.partner?.name):'還沒有實況'
    dialog.querySelector('.redoWho')!.textContent=card?`原本：${was} → 重做：${pair(card.name||card.id,partner&&(partner.name||partner.id))}（換人請到實況轉播設定）`:`原本：${was}`
  })
}
export const recordName=(record:RaceRecord)=>recordFileName(record).replace(/\.json$/,'')
export const recordText=(record:RaceRecord)=>async()=>JSON.stringify(record,null,2)
