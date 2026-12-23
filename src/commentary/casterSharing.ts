import {browseCasters} from '../garage/community'
import {directShare} from '../garage/github'
import {discussions} from '../garage/post'
import {createCard,type Card,type Status} from './broadcast'
import {casterBytes,casterJson,casterPost,readCaster,type CasterText} from './casterText'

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

export function casterSharing(parent:HTMLDialogElement,status:()=>Status|null|undefined,current:()=>Card|undefined,
  imported:(card:Card,previous?:Card)=>void){
  const bar=parent.querySelector<HTMLElement>('.casterSharing')!
  bar.innerHTML=`<button>匯入 JSON</button><button>瀏覽社群</button><button>匯出 JSON</button><button>分享主播</button>
    <input type="file" accept=".json,application/json" hidden><small role="status"></small>`
  const [open,browse,save,share]=bar.querySelectorAll('button')
  const input=bar.querySelector('input')!,message=bar.querySelector('small')!
  function preview(profile:CasterText){
    if(!parent.open)return
    const d=sheet('預覽主播卡')
    d.insertAdjacentHTML('beforeend',`<h3></h3><p class="profile"></p><strong>招牌台詞</strong><ol></ol>
      <p>使用主播時，人設與台詞會交給本機 AI。請先讀完，僅匯入可信的內容。會建立新卡，沿用本機配音與經紀公司，不會開啟實況。</p>
      <small role="status"></small><div class="paintRow"><button>下載 JSON</button><button class="go">確認匯入</button></div>`)
    d.querySelector('h3')!.textContent=profile.name
    d.querySelector('.profile')!.textContent=profile.persona||'未設定人設'
    const list=d.querySelector('ol')!
    for(const line of profile.gags){
      const li=document.createElement('li')
      li.textContent=line
      list.append(li)
    }
    if(!profile.gags.length)list.textContent='未設定'
    const [get,confirm]=d.querySelectorAll<HTMLButtonElement>('.paintRow button')
    get.onclick=()=>download(profile)
    const note=d.querySelector('small')!
    if(!status()){confirm.disabled=true;note.textContent='請用 npm run dev 或 preview 匯入本機。'}
    confirm.onclick=async()=>{
      const local=status(),previous=current()
      if(!local)return
      confirm.disabled=true
      d.inert=true
      try{
        const made=await createCard({...profile,agent:previous?.agent??local.agents.find(a=>a.found)?.name??local.agents[0]?.name??'claude',
          dub:previous?.dub??'windows',voice:previous?.voice??null,simplify:previous?.simplify===true})
        imported(made,previous)
        message.textContent='已新增「'+made.name+'」，請自行選用。'
        d.close()
      }catch(error){note.textContent=String(error);confirm.disabled=false}
      finally{d.inert=false}
    }
    d.showModal()
  }
  browse.onclick=()=>browseCasters(preview)
  open.onclick=()=>input.click()
  input.onchange=async()=>{
    const file=input.files?.[0]
    input.value=''
    if(!file)return
    message.textContent=''
    try{
      if(file.size>casterBytes)throw Error('主播卡上限為 24 KiB')
      preview(readCaster(JSON.parse(await file.text())))
    }catch(error){message.textContent=error instanceof SyntaxError?'無法讀取主播卡 JSON':String(error)}
  }
  function action(run:(card:Card)=>void){
    const card=current()
    if(card)try{run(card)}catch(error){message.textContent=String(error)}
  }
  save.onclick=()=>action(download)
  share.onclick=()=>action(publish)
  return ()=>{save.disabled=share.disabled=!current()}
}
