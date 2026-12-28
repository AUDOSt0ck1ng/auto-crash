import {riderName} from './animalCard'
import {hasCarSkin,missingAnimals} from './carCard'
import {carMatches,modelCounts,noFilter,type CarEntry,type CarFilter} from './carFilter'
import {carPicture} from './carPicture'
import {readFavorites,toggleFavorite} from './favoriteCars'
import {modelCatalog,type Model} from './looks'
import {modelIds} from '../game/modelIds'
import {ridersOf} from './riders'

// Every car card with its picture. Resolves with the one picked, or undefined when closed.
export function carGallery(entries:readonly CarEntry[],selected:string):Promise<CarEntry|undefined>{
  const dialog=document.createElement('dialog')
  dialog.className='carGallery'
  dialog.setAttribute('aria-labelledby','carGalleryTitle')
  dialog.innerHTML=`<div class="galleryHead"><strong id="carGalleryTitle">車輛圖鑑</strong><button type="button" class="close" aria-label="關閉" title="關閉">×</button></div>
    <div class="carFilters">
      <input type="search" placeholder="搜尋車名、造型、動物或作者" aria-label="搜尋車輛卡">
      <select aria-label="駕駛"><option value="">全部駕駛</option><option value="with">有動物駕駛</option><option value="without">沒有駕駛</option></select>
      <button type="button" class="onlyFavorites" aria-pressed="false">★ 最愛</button>
    </div>
    <div class="carModels" role="group" aria-label="車款"></div>
    <small role="status"></small>
    <div class="carGrid"></div>`
  const el=<E extends HTMLElement>(selector:string)=>dialog.querySelector<E>(selector)!
  const search=el<HTMLInputElement>('input'),crew=el<HTMLSelectElement>('select'),starred=el('.onlyFavorites')
  const status=el('[role=status]'),grid=el('.carGrid')
  const filter:CarFilter={...noFilter}
  let favorites=readFavorites(),picked:CarEntry|undefined

  const seen=new IntersectionObserver(items=>{
    for(const {isIntersecting,target} of items){
      if(!isIntersecting)continue
      seen.unobserve(target)
      const entry=entries.find(({id})=>id===(target as HTMLElement).dataset.car)!
      void carPicture(entry.card,()=>dialog.open).then(url=>{
        if(!url)return
        const image=new Image()
        image.src=url
        image.alt=''
        target.querySelector('.carPhoto')!.replaceChildren(image)
      }).catch(error=>console.warn('車輛縮圖無法產生',error))
    }
  },{root:grid,rootMargin:'120px'})
  function tile(entry:CarEntry){
    const {id,card}=entry,box=document.createElement('div'),pick=document.createElement('button'),star=document.createElement('button')
    box.className='carTile'
    box.dataset.car=id
    pick.type=star.type='button'
    pick.className='carPick'
    pick.setAttribute('aria-pressed',String(id===selected))
    const photo=document.createElement('span'),name=document.createElement('strong'),info=document.createElement('small')
    photo.className='carPhoto'
    photo.setAttribute('aria-hidden','true')
    name.textContent=card.name
    const missing=missingAnimals(card)
    info.textContent=[modelCatalog[card.model].spec.name,...ridersOf(card).map(rider=>riderName(rider,card.animalNames))].join(' · ')
    pick.append(photo,name,info)
    if(!hasCarSkin(card)||missing.length){
      const warning=document.createElement('small')
      warning.className='carMissing'
      warning.textContent=hasCarSkin(card)?'缺少動物':'缺少造型'
      pick.append(warning)
    }
    if(hasCarSkin(card))seen.observe(box)
    else photo.textContent='?'
    pick.onclick=()=>{
      picked=entry
      dialog.close()
    }
    star.className='carStar'
    function mark(){
      const on=favorites.has(id)
      star.textContent=on?'★':'☆'
      star.setAttribute('aria-pressed',String(on))
    }
    star.setAttribute('aria-label','最愛：'+card.name)
    star.title='最愛'
    star.onclick=()=>{
      try{toggleFavorite(id)}
      catch{
        status.textContent='無法儲存最愛，請檢查瀏覽器儲存設定'
        return
      }
      favorites=readFavorites()
      mark()
      // The card stays until the filter changes, so a slip can be undone.
      count()
    }
    mark()
    box.append(pick,star)
    return box
  }
  const tiles=entries.map(entry=>({entry,box:tile(entry)}))
  const chips=(['',...modelIds.filter(id=>entries.some(({card})=>card.model===id))] as (Model|'')[]).map(id=>{
    const chip=document.createElement('button'),number=document.createElement('b')
    chip.type='button'
    chip.dataset.model=id
    chip.append(id?modelCatalog[id].spec.name:'全部',number)
    chip.onclick=()=>{
      filter.model=id
      draw()
    }
    el('.carModels').append(chip)
    return {id,chip,number}
  })
  function count(){
    const counts=modelCounts(entries,filter,favorites)
    for(const {id,chip,number} of chips){
      number.textContent=String(id?counts.get(id):[...counts.values()].reduce((a,b)=>a+b,0))
      chip.setAttribute('aria-pressed',String(filter.model===id))
    }
  }
  function draw(){
    count()
    starred.setAttribute('aria-pressed',String(filter.favorite))
    const shown=tiles.filter(({entry})=>carMatches(entry,filter,favorites))
    grid.replaceChildren(...shown.map(({box})=>box))
    grid.scrollTop=0
    status.textContent=shown.length===entries.length?'共 '+entries.length+' 張':'符合 '+shown.length+'／'+entries.length+' 張'
    if(shown.length)return
    const none=document.createElement('div'),reset=document.createElement('button')
    none.className='carNone'
    reset.type='button'
    reset.textContent='清除過濾'
    reset.onclick=()=>{
      Object.assign(filter,noFilter)
      search.value=crew.value=''
      draw()
      search.focus()
    }
    none.append(filter.favorite&&!favorites.size?'還沒有最愛。按車輛右上角的 ☆ 就能加入。':'找不到符合的車輛卡',reset)
    grid.append(none)
  }
  search.oninput=()=>{
    filter.text=search.value
    draw()
  }
  crew.onchange=()=>{
    filter.crew=crew.value as CarFilter['crew']
    draw()
  }
  starred.onclick=()=>{
    filter.favorite=!filter.favorite
    draw()
  }
  el('.close').onclick=()=>dialog.close()
  // The hangar turns its car with the arrow keys.
  dialog.onkeydown=e=>e.stopPropagation()
  return new Promise(resolve=>{
    dialog.onclose=()=>{
      seen.disconnect()
      dialog.remove()
      resolve(picked)
    }
    document.body.append(dialog)
    draw()
    dialog.showModal()
    const now=grid.querySelector<HTMLElement>('[aria-pressed=true].carPick')
    now?.scrollIntoView({block:'nearest'})
    // On a phone the search would bring up the keyboard and cover the cars.
    ;(now??(matchMedia('(pointer:coarse)').matches?chips[0].chip:search)).focus()
  })
}
