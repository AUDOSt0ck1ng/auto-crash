import {inspectSkin} from './inspectSkin'
import {skins,modelCatalog} from './looks'
import {defaultPaint,type Paint} from './paint'
import {lookThumbnail,prepareThumbnail} from '../rendering/scene'

export async function reviewSkin(file:File,restore:()=>Paint,active:()=>boolean){
  if(file.size>256*1024)throw Error('檢查工具只讀取 256 KiB 以內的造型檔。')
  const {card,json,changes,before,after,triangles}=inspectSkin(await file.text())
  if(!active())return
  const dialog=document.createElement('dialog')
  dialog.className='garageRemoval skinReview'
  dialog.setAttribute('aria-label','造型檢查結果')
  dialog.innerHTML=`<strong></strong><img alt="優化後的造型預覽" hidden>
    <p></p><ul></ul><small>只在本機處理。下載副本不會加入收藏、覆蓋原檔或上傳。</small>
    <form method="dialog" class="paintRow"><button autofocus>關閉</button><button type="button">下載副本</button></form>`
  dialog.querySelector('strong')!.textContent=card.name+' · '+modelCatalog[card.model].spec.name
  dialog.querySelector('p')!.textContent='格式驗證通過 · '+before+' → '+after+' 位元組'+
    (card.shell?' · '+card.shell.length+' 個部件 · 約 '+triangles+' 個三角形':' · 沿用內建車身')
  function note(text:string){
    const li=document.createElement('li')
    li.textContent=text
    dialog.querySelector('ul')!.append(li)
  }
  if(changes.length)changes.forEach(note)
  else note(after<before?'已精簡 JSON 排版，造型資料不變。':'無需修復，可直接使用原檔。')
  if(triangles>30000)note('車殼細節較多。可減少截面或履帶節數，降低繪製負擔。')
  dialog.querySelector<HTMLButtonElement>('[type=button]')!.onclick=()=>{
    const link=document.createElement('a')
    link.href=URL.createObjectURL(new Blob([json],{type:'application/json'}))
    link.download=card.id+'-optimized.json'
    link.click()
    setTimeout(()=>URL.revokeObjectURL(link.href),1000)
  }
  dialog.onkeydown=e=>e.stopPropagation()
  dialog.onclose=()=>dialog.remove()
  document.body.append(dialog)
  dialog.showModal()
  try{
    if(!card.shell)await prepareThumbnail({version:1,model:card.body,colors:card.defaults as Paint['colors']})
    if(!dialog.open||!active())return
    // Give the synchronous renderer a temporary identity, independent of the collection.
    const temporary={...card,id:'preview-'+crypto.randomUUID()}
    skins.push(temporary)
    try{
      const img=dialog.querySelector('img')!
      img.src=lookThumbnail(defaultPaint(card.model,temporary.id),restore())
      img.hidden=false
    }finally{skins.splice(skins.indexOf(temporary),1)}
  }catch{note('預覽暫時無法顯示，仍可下載副本。')}
}
