import {directShare} from './github'
import {models} from '../game/vehicles'
import {findSkin} from './looks'
import type {CarCard} from './carCard'
import {parseSkinCard,type SkinRef,type SkinCard} from './skinCard'
import type {Paint} from './paint'

export const discussions='https://github.com/AUDOSt0ck1ng/auto-crash/discussions'

function summary(title:string,lines:string[],create=false){
  const dialog=document.createElement('dialog')
  dialog.className='exportSummary'
  dialog.setAttribute('aria-label',title)
  dialog.innerHTML=`<form>
    <strong></strong><ul></ul>
    ${create?`<label>造型名稱<input required name="name" maxlength="40"></label>
      <label>作者<input name="author" maxlength="40" placeholder="選填"></label>
      <label>簡介<input name="description" maxlength="200" placeholder="選填"></label>`:''}
    <small role="status"></small>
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

function output(dialog:HTMLDialogElement,event:SubmitEvent,data:CarCard|SkinCard){
  if(event.submitter?.classList.contains('sharePost')){
    const car='paint' in data
    const type=car?'車輛卡':'特殊外觀'
    const model=models[car?data.paint.model:data.model].name
    const title='【'+type+'】'+data.name+' · '+model
    const body='適用車款：'+model+'\n\n請將下方 JSON 儲存為 .json 檔，在格納庫選擇「'+
      (car?'匯入車輛卡':'匯入造型')+'」。\n\n```json\n'+JSON.stringify(data,null,2)+'\n```'
    dialog.setAttribute('aria-label','分享到 GitHub')
    dialog.innerHTML=`<strong>分享到 GitHub</strong>
      <p>請確認作者、簡介及配色都可以公開，再選擇手動發文或遊戲內直接發布。</p>
      <label>標題<input readonly></label>
      <label>內文<textarea readonly rows="7"></textarea></label>
      <strong>手動發文</strong><p>複製內文，前往 GitHub 貼上並發布，無須授權遊戲。</p>
      <button id="copyPost">複製內文</button> <small role="status"></small>
      <div class="paintRow"><button>關閉</button><a target="_blank" rel="noopener noreferrer">前往 GitHub 發文 ↗</a></div>`
    const heading=dialog.querySelector('input')!
    heading.value=title
    heading.onclick=()=>heading.select()
    const content=dialog.querySelector('textarea')!
    content.value=body
    const status=dialog.querySelector('small')!
    dialog.querySelector<HTMLButtonElement>('#copyPost')!.onclick=async()=>{
      try{await navigator.clipboard.writeText(body);status.textContent='已複製內文'}
      catch{content.select();status.textContent='請手動複製選取的內文'}
    }
    dialog.querySelector<HTMLButtonElement>('.paintRow button')!.onclick=()=>dialog.close()
    dialog.querySelector('a')!.href=discussions+'/new?category=show-and-tell&title='+encodeURIComponent(title)
    directShare(dialog,title,body)
    heading.focus()
    return
  }
  const link=document.createElement('a')
  link.download=data.name+'.json'
  link.href='data:application/json;charset=utf-8,'+encodeURIComponent(JSON.stringify(data,null,2))
  link.click()
  dialog.close()
}

export function exportCar(card:CarCard & {skinRef?:SkinRef}){
  const lines=[card.name+' · '+models[card.paint.model].name,'原車塗裝']
  if(card.applied&&card.special?.skin){
    lines.push('特殊造型「'+findSkin(card.special.skin)?.name+'」與自訂配色')
    if(card.skinRef)lines.push(card.skinRef.downloadUrl?'缺少造型時，可從連結下載。':'請一併分享原始造型檔，方便對方匯入。')
  }else lines.push('不含特殊造型與造型配色。')
  const dialog=summary('匯出車輛卡',lines)
  dialog.querySelector('form')!.onsubmit=e=>{
    e.preventDefault()
    output(dialog,e,card)
  }
}

export function exportLook(paint:Paint,source?:SkinCard){
  const look=findSkin(paint.skin!)!
  const dialog=summary('匯出造型',[
    '支援車款 · '+models[paint.model].name,
    source?'「'+source.name+'」的原始造型與原色':'以目前預覽配色建立新造型，作為造型原色。',
    '不含車輛卡與原車塗裝。'
  ],!source)
  const form=dialog.querySelector('form')!
  if(!source)form.querySelector('input')!.value=look.name
  form.onsubmit=e=>{
    e.preventDefault()
    try{
      const data=source??parseSkinCard({...Object.fromEntries(new FormData(form)),version:1,revision:1,
        id:'local-'+crypto.randomUUID(),model:paint.model,body:look.body,paintable:look.paintable,defaults:paint.colors})
      output(dialog,e,data)
    }catch(error){dialog.querySelector('small')!.textContent=String(error)}
  }
}
