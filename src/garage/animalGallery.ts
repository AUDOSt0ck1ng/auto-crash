import {browseAnimals} from './community'
import {shareAnimal} from './share'
import {animals,animalThumbOf,damagedAnimals,findAnimal,riderName,riderOf,uninstallAnimal} from './animalCard'
import {importAnimal,importCommunityAnimal} from './animalImport'
import {confirmRemoval} from './confirmRemoval'
import {riderThumb} from './riderThumb'
import {riders,type CustomRider,type Rider} from './riders'

type Options={
  // Who sits there now.
  current?:Rider
  // How many car cards use an animal.
  uses:(id:CustomRider)=>Promise<number>
  // An animal left the collection.
  removed:()=>void
}
function download(id:CustomRider){
  const card=findAnimal(id)
  if(!card)return
  const link=document.createElement('a')
  link.href=URL.createObjectURL(new Blob([JSON.stringify(card)],{type:'application/json'}))
  link.download=card.name.replace(/[\\/:*?"<>|]/g,'-')+'.animal.json'
  link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),1000)
}
async function remove(id:CustomRider,uses:Options['uses']){
  const cars=await uses(id).catch(()=>undefined)
  const use=cars===undefined?'':cars?cars+' 張車輛卡正在使用。':'目前沒有車輛卡使用。'
  if(!await confirmRemoval('刪除動物',riderName(id),use+'刪除後座位會空著，重新匯入同一張動物卡就會恢復。'))return false
  await uninstallAnimal(id)
  return true
}

// Every animal with its picture. Resolves with the one picked, or undefined when closed.
export function animalGallery({current,uses,removed}:Options):Promise<Rider|undefined>{
  const dialog=document.createElement('dialog')
  dialog.className='animalGallery'
  dialog.setAttribute('aria-label','選擇動物')
  dialog.innerHTML=`<div class="animalHead"><strong>選擇動物</strong><button type="button" class="browseAnimals">瀏覽社群</button><button type="button" class="close" aria-label="關閉">×</button></div>
    <input type="search" placeholder="搜尋動物名稱" aria-label="搜尋動物名稱">
    <p class="animalError" role="alert"></p>
    <div class="animalLists">
      <h3>我的動物</h3><div class="animalGrid own"></div>
      <small class="animalHint">匯入朋友給的動物卡（.json），就會出現在這裡。</small>
      <h3>內建動物</h3><div class="animalGrid stock"></div>
      <p class="animalNone">找不到符合的動物</p>
    </div>`
  const el=<E extends HTMLElement>(selector:string)=>dialog.querySelector<E>(selector)!
  const search=el<HTMLInputElement>('input'),error=el('.animalError')
  let picked:Rider|undefined,menu:HTMLElement|undefined
  function tile(id:Rider){
    const button=document.createElement('button')
    button.type='button'
    button.className='animalTile'
    button.dataset.rider=id
    button.setAttribute('aria-pressed',String(id===current))
    button.append(riderThumb(id),riderName(id))
    button.onclick=()=>{
      picked=id
      dialog.close()
    }
    return button
  }
  // Shown so it can be deleted. Importing its card again repairs it.
  function damagedTile(id:CustomRider){
    const box=document.createElement('div'),note=document.createElement('small')
    box.className='animalTile damaged'
    note.textContent='資料損壞'
    box.append(riderThumb(id),riderName(id),note)
    return box
  }
  function closeMenu(){
    menu?.previousElementSibling?.setAttribute('aria-expanded','false')
    menu?.remove()
    menu=undefined
  }
  function openMenu(id:CustomRider,more:HTMLButtonElement){
    const again=menu?.previousElementSibling===more
    closeMenu()
    if(again)return
    menu=document.createElement('div')
    menu.className='animalMenu'
    // A damaged one has nothing to export.
    menu.innerHTML=(findAnimal(id)?'<button type="button" class="save">匯出</button><button type="button" class="share">分享</button>':'')+'<button type="button" class="delete">刪除</button>'
    const save=menu.querySelector<HTMLButtonElement>('.save'),drop=menu.querySelector<HTMLButtonElement>('.delete')!
    if(save)save.onclick=()=>{
      download(id)
      closeMenu()
      more.focus()
    }
    const share=menu.querySelector<HTMLButtonElement>('.share')
    if(share)share.onclick=async()=>{
      closeMenu()
      more.focus()
      const card=findAnimal(id)
      if(!card)return
      try{
        const picture=animalThumbOf(id)??await (await import('../rendering/animalThumbs')).animalThumb(card)
        if(dialog.open)shareAnimal(card,picture)
      }catch{error.textContent='無法準備動物預覽，請再試一次。'}
    }
    drop.onclick=async()=>{
      closeMenu()
      more.focus()
      error.textContent=''
      try{
        if(!await remove(id,uses))return
        draw()
        removed()
        search.focus()
      }catch{error.textContent='無法刪除，請檢查瀏覽器的儲存空間。'}
    }
    more.after(menu)
    more.setAttribute('aria-expanded','true')
    ;(save??drop).focus()
  }
  function ownTile(id:CustomRider){
    const box=document.createElement('div'),more=document.createElement('button')
    box.className='ownAnimal'
    more.type='button'
    more.className='animalMore'
    more.textContent='⋯'
    more.setAttribute('aria-label',riderName(id)+'的更多操作')
    more.setAttribute('aria-expanded','false')
    more.onclick=()=>openMenu(id,more)
    box.append(findAnimal(id)?tile(id):damagedTile(id),more)
    return box
  }
  const add=document.createElement('button')
  add.type='button'
  add.className='animalTile animalAdd'
  add.innerHTML='<span aria-hidden="true">＋</span>匯入動物'
  add.onclick=()=>void receive(importAnimal())
  el('.browseAnimals').onclick=()=>browseAnimals(card=>void receive(importCommunityAnimal(card)))
  async function receive(pending:ReturnType<typeof importAnimal>){
    error.textContent=''
    try{
      const result=await pending
      if(!result||!dialog.open)return
      if(result.ride){
        picked=result.id
        dialog.close()
      }else{
        search.value=''
        draw()
      }
    }catch(problem){error.textContent=problem instanceof Error?problem.message:String(problem)}
  }
  function draw(){
    closeMenu()
    const wanted=search.value.trim().toLowerCase(),hit=(id:Rider)=>riderName(id).toLowerCase().includes(wanted)
    const own=[...animals().map(riderOf),...damagedAnimals()].filter(hit),stock=(Object.keys(riders) as (keyof typeof riders)[]).filter(hit)
    el('.own').replaceChildren(...own.map(ownTile),add)
    el('.stock').replaceChildren(...stock.map(tile))
    el('.animalHint').hidden=!!(animals().length||damagedAnimals().length)
    el('.animalNone').hidden=!!(own.length||stock.length)
  }
  search.oninput=draw
  dialog.onkeydown=e=>{
    e.stopPropagation()
    if(e.key!=='Escape'||!menu)return
    // Escape only closes what is on top.
    e.preventDefault()
    const more=menu.previousElementSibling as HTMLElement
    closeMenu()
    more.focus()
  }
  // Safari does not focus a clicked button but its dialog, so only a real move elsewhere counts.
  const leave=(target:EventTarget|null)=>{
    if(menu&&target instanceof Element&&target!==dialog&&!menu.parentElement!.contains(target))closeMenu()
  }
  dialog.addEventListener('focusout',e=>leave(e.relatedTarget))
  dialog.addEventListener('pointerdown',e=>leave(e.target))
  el('.close').onclick=()=>dialog.close()
  draw()
  document.body.append(dialog)
  dialog.showModal()
  search.focus()
  return new Promise(resolve=>{
    dialog.onclose=()=>{
      dialog.remove()
      resolve(picked)
    }
  })
}
