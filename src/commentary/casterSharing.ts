import {openCommunity} from '../garage/community'
import {importCard} from '../garage/importCard'
import type {Outcome} from '../garage/cardPane'
import {directShare} from '../garage/github'
import {discussions} from '../garage/post'
import type {Card} from './broadcast'
import {casterJson,casterPost,type CasterText} from './casterText'

function download(card:CasterText){
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob([casterJson(card)],{type:'application/json'}))
  a.download=card.name.replace(/[\\/:*?"<>|]/g,'-')+'.caster.json'
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),1000)
}

function sheet(title:string){
  const d=document.createElement('dialog')
  d.className='exportSummary casterSheet'
  d.setAttribute('aria-label',title)
  d.innerHTML=`<div class="galleryHead"><strong></strong><button aria-label="關閉">×</button></div>`
  d.querySelector('strong')!.textContent=title
  d.querySelector('button')!.onclick=()=>d.close()
  d.onkeydown=e=>e.stopPropagation()
  d.onclose=()=>d.remove()
  document.body.append(d)
  return d
}

function publish(card:Card){
  const {title,body}=casterPost(card)
  const d=sheet('分享主播卡')
  d.insertAdjacentHTML('beforeend',`<p>只公開名字、人設與招牌台詞。請先檢查下方貼文。</p>
    <textarea readonly rows="9" aria-label="主播卡貼文"></textarea>
    <button class="copy">複製貼文</button> <a href="${discussions}" target="_blank" rel="noopener noreferrer">前往討論區 ↗</a>
    <div class="shareTools"></div>`)
  const text=d.querySelector('textarea')!
  text.value=body
  const copy=d.querySelector<HTMLButtonElement>('.copy')!
  copy.onclick=async()=>{
    try{await navigator.clipboard.writeText(body);copy.textContent='已複製'}
    catch{text.select();copy.textContent='請手動複製'}
  }
  directShare(d,title,body,'主播卡分享',{cardId:'caster:'+card.id})
  d.showModal()
}

export function casterSharing(parent:HTMLDialogElement,current:()=>Card|undefined,
  imported:()=>void){
  const bar=parent.querySelector<HTMLElement>('.casterSharing')!
  bar.innerHTML=`<button>匯入檔案</button><button>瀏覽社群</button><button>匯出 JSON</button><button>分享主播</button><small role="status"></small>`
  const [open,browse,save,share]=bar.querySelectorAll('button')
  const message=bar.querySelector('small')!
  function took({kept}:Outcome){
    if(!parent.open)return
    imported()
    message.textContent=kept.type==='caster'?'已新增「'+kept.card.name+'」，請自行選用。':'已收藏。'
  }
  browse.onclick=()=>openCommunity({type:'caster',done:took})
  open.onclick=async()=>{
    const outcome=await importCard()
    if(outcome)took(outcome)
  }
  function action(run:(card:Card)=>void){
    const card=current()
    if(card)try{run(card)}catch(error){message.textContent=String(error)}
  }
  save.onclick=()=>action(download)
  share.onclick=()=>action(publish)
  return ()=>{save.disabled=share.disabled=!current()}
}
