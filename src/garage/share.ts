import {lookThumbnail,prepareThumbnail} from '../rendering/scene'
import {discussions} from './post'
import {community,directShare} from './github'
import {models} from '../game/vehicles'
import {findSkin} from './looks'
import {carPaint,packCar,type CarCard} from './carCard'
import type {Paint} from './paint'
import {animalPost} from './animalPost'
import {riderOf,type AnimalCard,riderName} from './animalCard'
import {isCustom,ridersOf} from './riders'

export {discussions}

function summary(title:string,lines:string[]){
  const dialog=document.createElement('dialog')
  dialog.className='exportSummary'
  dialog.setAttribute('aria-label',title)
  dialog.innerHTML=`<form>
    <strong></strong><ul></ul>
    <div class="paintRow"><button type="button">取消</button><button class="go" type="submit">匯出</button></div>
    <button class="sharePost">分享到 GitHub</button>
  </form>`
  dialog.querySelector('strong')!.textContent=title
  for(const line of lines){
    const item=document.createElement('li')
    item.textContent=line
    dialog.querySelector('ul')!.append(item)
  }
  dialog.querySelector('button')!.onclick=()=>dialog.close()
  dialog.onclose=()=>dialog.remove()
  dialog.onkeydown=e=>e.stopPropagation()
  document.body.append(dialog)
  dialog.showModal()
  return dialog
}

async function output(dialog:HTMLDialogElement,event:SubmitEvent,data:CarCard,preview:Paint,cardId:string){
  const json=JSON.stringify(data)
  if(event.submitter?.classList.contains('sharePost')){
    const type='車輛卡'
    const category='車輛卡分享'
    const model=models[data.model].name
    const title='【'+type+'】'+data.name.replace(/[\r\n]/g,' ')+'｜'+model
    const button=event.submitter as HTMLButtonElement
    button.disabled=true
    try{
      await prepareThumbnail(preview)
    }catch{
      button.disabled=false
      if(dialog.open)alert('無法載入車輛預覽，請再試一次。')
      return
    }
    if(!dialog.open)return
    const picture=lookThumbnail(preview,preview)
    const clean=(text:string)=>text.replace(/[<>`\\[\]\r\n]/g,' ').replaceAll('@','＠')
    const ref=data.skin
    const details=['造型 · '+clean(ref?.name??findSkin(data.skin.id)!.name),ref?.author&&'造型作者 · '+clean(ref.author),ref?.sourceUrl,ref?.downloadUrl]
    const body=['適用車款 · '+model,'作者 · '+clean(data.author||'未署名'),...details,clean(data.description??''),
      '在格納庫的「瀏覽社群」貼上本篇網址即可匯入，也可將下方 JSON 存成檔案。',
      '歡迎在留言附上車輛照片。',
      '<details><summary>作品 JSON</summary>','```json\n'+json.replaceAll('`','\\u0060')+'\n```','</details>',
      picture.startsWith('data:image/webp;')&&picture.length<=40000&&picture.length+json.length<60000?'<!-- auto-crash-preview '+picture+' -->':''].filter(Boolean).join('\n\n')
    shareSheet(dialog,{title,body,category,cardId,picture,caption:type+' · '+model,name:data.name,
      description:data.description??'',credits:['作者 · '+(data.author||'未署名'),...details].filter(Boolean).join('\n'),bytes:new Blob([json]).size})
    return
  }
  const link=document.createElement('a')
  link.download=data.name+'.json'
  link.href='data:application/json;charset=utf-8,'+encodeURIComponent(json)
  link.click()
  dialog.close()
}

export function exportCar(card:CarCard,cardId:string){
  const lines=[card.name+' · '+models[card.model].name,'外觀 · '+(card.skin?.name??findSkin(card.skin.id)!.name)]
  if(card.skin.revision)lines.push('已包含完整造型，匯入時會一併收藏。')
  for(const id of new Set(ridersOf(card)))if(isCustom(id))lines.push('自製動物「'+riderName(id,card.animalNames)+'」不包含在車輛卡內，請另外傳送動物卡。')
  const dialog=summary('匯出車輛卡',lines)
  dialog.querySelector('form')!.onsubmit=e=>{
    e.preventDefault()
    output(dialog,e,packCar(card),carPaint(card),cardId)
  }
}

type SharePost={title:string,body:string,category:string,cardId:string,picture:string,caption:string,
  name:string,description:string,credits:string,bytes:number}

function shareSheet(dialog:HTMLDialogElement,{title,body,category,cardId,picture,caption,name,description,credits,bytes}:SharePost){
  dialog.setAttribute('aria-label','分享到 GitHub')
  dialog.classList.add('shareSheet')
  dialog.innerHTML=`<div class="galleryHead"><strong>分享到 GitHub</strong>
      <button aria-label="關閉" title="關閉">×</button></div>
    <div class="shareGrid">
      <div class="sharePreview">
        <img alt="社群作品預覽">
        <div class="shareCaption"><span></span><a download="preview.webp">下載預覽圖 ↓</a></div>
        <strong></strong><p></p>
        <small></small>
      </div>
      <div class="shareTools">
        <div class="manualPost">
          <strong>手動發文</strong>
          <p>複製內文，到 GitHub 貼上並發布。</p>
          <div class="manualActions">
            <button id="copyPost" aria-label="複製內文" title="複製內文">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <g><rect x="8" y="8" width="12" height="13" rx="2"/><path d="M15 5V4a1 1 0 0 0-1-1H5a2 2 0 0 0-2 2v10a1 1 0 0 0 1 1h1"/></g>
                <path class="copiedMark" d="m4 12 5 5L20 6"/>
              </svg>
            </button>
            <a target="_blank" rel="noopener noreferrer">前往 GitHub 發文 ↗</a>
          </div>
          <small role="status"></small>
        </div>
        <details><summary></summary><textarea aria-label="完整貼文內文" readonly rows="6"></textarea></details>
      </div>
    </div>`
  const pic=dialog.querySelector('img')!
  pic.src=picture
  dialog.querySelector<HTMLAnchorElement>('a[download]')!.href=picture
  dialog.querySelector('.shareCaption span')!.textContent=caption
  dialog.querySelector('.sharePreview strong')!.textContent=name
  dialog.querySelector('.sharePreview p')!.textContent=description
  dialog.querySelector('.sharePreview small')!.textContent=credits
  const full=dialog.querySelector('details')!
  full.querySelector('summary')!.textContent='完整內文（含 JSON '+(bytes/1024).toFixed(1)+' KB）'
  const content=dialog.querySelector('textarea')!
  content.value=body
  const status=dialog.querySelector('.manualPost small')!
  const copy=dialog.querySelector<HTMLButtonElement>('#copyPost')!
  copy.onclick=async()=>{
    try{
      await navigator.clipboard.writeText(body)
      status.textContent='已複製內文'
      copy.classList.add('copied')
    }catch{
      full.open=true
      content.select()
      copy.classList.remove('copied')
      status.textContent='已選取內文，請手動複製'
    }
  }
  dialog.querySelector<HTMLButtonElement>('.galleryHead button')!.onclick=()=>dialog.close()
  const manual=dialog.querySelector<HTMLAnchorElement>('a[target]')!
  const setCategory=(slug:string)=>manual.href=discussions+'/new?category='+encodeURIComponent(slug)+'&title='+encodeURIComponent(title)
  setCategory('show-and-tell')
  void community().then(repo=>{
    const found=repo.discussionCategories.nodes.find(c=>c.name===category)
    if(found)setCategory(found.slug)
  }).catch(()=>{})
  directShare(dialog,title,body,category,{cardId})
  dialog.scrollTop=0
  dialog.querySelector<HTMLButtonElement>('.galleryHead button')!.focus({preventScroll:true})
}

export function shareAnimal(card:AnimalCard,picture:string){
  const dialog=summary('分享到 GitHub',[])
  const title='【動物卡】'+card.name.replace(/[\r\n]/g,' ')
  shareSheet(dialog,{title,body:animalPost(card,picture),category:'動物卡分享',cardId:'animal.'+riderOf(card),
    picture,caption:'動物卡 · 第 '+card.revision+' 版',name:card.name,description:card.description,
    credits:'作者 · '+(card.author||'未署名'),bytes:new Blob([JSON.stringify(card)]).size})
}
