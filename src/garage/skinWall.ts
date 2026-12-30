import {paintPicture} from './carPicture'
import {isStarter,modelCatalog,skins,skinsFor,type Skin} from './looks'
import {defaultPaint,type Model} from './paint'
import {modelIds} from '../game/modelIds'

type State={model:Model,skin:string,disabled:boolean}
// Every skin with its picture, to be put on with one click. The models above only filter them.
export function skinWall(host:HTMLElement,pick:(skin:Skin)=>void){
  host.innerHTML='<div class="carModels" role="group" aria-label="過濾車款"></div><div class="skinGrid" role="group" aria-label="造型"></div>'
  const chips=host.querySelector<HTMLElement>('.carModels')!,grid=host.querySelector<HTMLElement>('.skinGrid')!
  let filter:Model|''='',state:State|undefined,seenAt='',closed=false
  const tiles=new Map<Skin,HTMLButtonElement>()
  const drawn=new WeakMap<Element,Skin>()

  const watcher=new IntersectionObserver(items=>{
    for(const {isIntersecting,target} of items){
      if(!isIntersecting)continue
      watcher.unobserve(target)
      const skin=drawn.get(target)!
      const paint=defaultPaint(skin.model,skin.id)
      // The whole skin is in the key: another one may come in under the same ID.
      void paintPicture(paint,JSON.stringify([paint,skin]),()=>!closed&&tiles.get(skin)===target).then(url=>{
        if(!url)return
        const image=new Image()
        image.src=url
        image.alt=''
        target.querySelector('.carPhoto')!.replaceChildren(image)
      }).catch(error=>console.warn('造型縮圖無法產生',error))
    }
  },{root:grid,rootMargin:'80px'})
  function make(skin:Skin){
    const button=document.createElement('button'),photo=document.createElement('span'),name=document.createElement('strong'),about=document.createElement('small')
    button.type='button'
    button.className='skinTile'
    button.dataset.skin=skin.id
    photo.className='carPhoto'
    photo.setAttribute('aria-hidden','true')
    name.textContent=skin.name
    about.textContent=[modelCatalog[skin.model].spec.name,isStarter(skin.id)?'起始造型':skin.shell?'模型':'塗裝'].join(' · ')
    button.append(photo,name,about)
    button.onclick=()=>pick(skin)
    drawn.set(button,skin)
    watcher.observe(button)
    return button
  }
  const buttons=(['',...modelIds] as const).map(id=>{
    const chip=document.createElement('button')
    chip.type='button'
    chip.dataset.model=id
    chip.textContent=id?modelCatalog[id].spec.name:'全部'
    chip.onclick=()=>{
      filter=id
      seenAt=''
      draw()
    }
    chips.append(chip)
    return chip
  })
  function draw(){
    if(!state)return
    const {model,skin,disabled}=state
    for(const chip of buttons)chip.setAttribute('aria-pressed',String(chip.dataset.model===filter))
    for(const [old,button] of tiles)if(!skins.includes(old)){
      watcher.unobserve(button)
      tiles.delete(old)
    }
    // Starters are the first of their model, whatever came in when.
    const shown=modelIds.flatMap(id=>filter&&id!==filter?[]:skinsFor(id).sort((a,b)=>Number(isStarter(b.id))-Number(isStarter(a.id))))
      .map(s=>{
        const button=tiles.get(s)??make(s)
        tiles.set(s,button)
        button.setAttribute('aria-pressed',String(s.model===model&&s.id===skin))
        button.disabled=disabled
        return button
      })
    // Tiles that stay are not moved, so they keep the focus and the place.
    if(shown.length!==grid.children.length||shown.some((button,i)=>button!==grid.children[i]))grid.replaceChildren(...shown)
    // Only when something else is worn, or the player's own scrolling would be undone.
    if(!grid.offsetParent){seenAt='';return}
    const at=filter+' '+skin
    if(at===seenAt)return
    seenAt=at
    const now=current()
    if(!now){grid.scrollTop=0;return}
    const box=grid.getBoundingClientRect(),tile=now.getBoundingClientRect()
    if(tile.top<box.top)grid.scrollTop-=box.top-tile.top+4
    else if(tile.bottom>box.bottom)grid.scrollTop+=tile.bottom-box.bottom+4
  }
  const current=()=>grid.querySelector<HTMLElement>('[aria-pressed=true]')
  return {
    show(next:State){
      // The filter follows the car, unless everything is on show.
      if(!state||(filter&&next.model!==state.model))filter=next.model
      state=next
      draw()
    },
    focus:()=>(current()??buttons[0]).focus(),
    close(){
      closed=true
      watcher.disconnect()
    }
  }
}
