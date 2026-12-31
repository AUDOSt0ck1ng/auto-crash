import {casterJson,type CasterText} from '../commentary/casterText'
import {casterHome} from '../commentary/keepCaster'
import {alreadyCollected,riderOf} from './animalCard'
import {cardTypes,type CardType,type Found} from './anyCard'
import {missingAnimals} from './carCard'
import {keepCard,type Kept} from './keepCard'
import {modelCatalog} from './looks'
import type {CustomRider} from './riders'

// The seat an animal would take, when somebody is choosing for one. missing is who the car card asks for.
export type Seat={missing?:{id:CustomRider,name:string}}
// ride: the animal also takes the seat.
export type Outcome={kept:Kept,ride:boolean}
type Options={picture?:string,by?:string,link?:string,seat?:Seat,owned:boolean,done:(outcome:Outcome)=>void}

const keepText:Record<CardType,string>={car:'收進車輛圖鑑',skin:'收進造型圖鑑',animal:'收進動物圖鑑',caster:'加入主播名單'}
function make<K extends keyof HTMLElementTagNameMap>(tag:K,className='',text=''){
  const element=document.createElement(tag)
  element.className=className
  element.textContent=text
  return element
}
export function cardAbout(found:Found,by?:string){
  const model=found.type==='car'||found.type==='skin'?modelCatalog[found.card.model].spec.name:''
  const author=found.type==='caster'?'':found.card.author
  return [model,author,by&&'@'+by].filter(Boolean).join(' · ')
}
// The picture of a post. Casters have none, so they speak; anything else without one shows what it is.
export function cardCover(found:Found,picture?:string){
  const cover=make('span','cardCover')
  if(picture){
    const image=new Image()
    image.src=picture
    image.alt=''
    cover.append(image)
  }else if(found.type==='caster'){
    cover.classList.add('speaks')
    const line=found.card.gags[0]
    // Many lines come with their own quotation marks.
    cover.append(make('i','',[...found.card.name][0]),make('span','',line?line.includes('「')?line:'「'+line+'」':found.card.persona||'還沒有台詞'))
  }else cover.append(make('i','',cardTypes[found.type][0]))
  return cover
}
function download(card:CasterText){
  const link=document.createElement('a')
  link.href=URL.createObjectURL(new Blob([casterJson(card)],{type:'application/json'}))
  link.download=card.name.replace(/[\\/:*?"<>|]/g,'-')+'.caster.json'
  link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),1000)
}
// Everything about one card, and the buttons that keep it. Nothing is stored before one of them is pressed.
// Returns how to stop the turning animal.
export function cardPane(host:HTMLElement,found:Found,{picture,by,link,seat,owned,done}:Options):()=>void{
  const text=make('div','paneText'),actions=make('div','paneActions'),error=make('p','paneError')
  const note=(words:string,kind='')=>text.append(make('p','paneNote '+kind,words))
  const button=(label:string,main:boolean,click:()=>void)=>{
    const made=make('button',main?'go':'',label)
    made.type='button'
    made.onclick=click
    actions.append(made)
    return made
  }
  error.setAttribute('role','alert')
  let stopped=false,stop:(()=>void)|undefined
  const fail=(problem:unknown)=>{error.textContent=problem instanceof Error?problem.message:String(problem)}
  async function keep(ride:boolean){
    actions.inert=true
    error.textContent=''
    try{
      const kept=await keepCard(found)
      if(!stopped)done({kept,ride})
    }catch(problem){fail(problem)}
    finally{actions.inert=false}
  }

  let cover:HTMLElement=cardCover(found,picture)
  text.append(make('h3','',found.card.name),make('small','',[cardTypes[found.type],cardAbout(found,by)].filter(Boolean).join(' · ')))
  const words=found.type==='caster'?found.card.persona||'未設定人設':found.card.description
  if(words)text.append(make('p','paneWords',words))
  if(found.type==='caster'){
    const list=make('ol')
    list.append(...found.card.gags.map(line=>make('li','',line)))
    if(found.card.gags.length)text.append(make('small','','招牌台詞'),list)
    note('使用主播時，人設與台詞會交給本機 AI。請先讀完，僅匯入可信的內容。')
  }
  if(found.type==='car'){
    const missing=missingAnimals(found.card)
    if(missing.length)note('缺少動物：'+missing.join('、')+'。車子照常能用，座位會先空著。','warn')
  }
  if(owned)note('已經在你的收藏裡。','good')

  if(found.type==='animal'){
    const {card}=found,other=seat?.missing&&seat.missing.id!==riderOf(card)
    if(other)note('這不是缺少的「'+seat.missing!.name+'」','warn')
    if(seat)button(other?'改坐這隻':owned?'上車':'加入並上車',true,()=>void keep(true))
    if(!owned)button(seat?'只收藏':keepText.animal,!seat,()=>void keep(false))
    const canvas=document.createElement('canvas')
    canvas.tabIndex=0
    canvas.setAttribute('role','img')
    canvas.setAttribute('aria-label',card.name+'，拖曳或按左右鍵旋轉')
    cover=make('span','cardCover turns')
    cover.append(canvas)
    actions.inert=true
    // It can keep every rule and still not load, and nobody would ever see it on a car.
    void (async()=>{
      try{
        alreadyCollected(card)
        const [{openAnimal},{animalModel}]=await Promise.all([import('./animalModel'),import('../rendering/vehicles/rider')])
        await openAnimal(card)
        try{await animalModel(card)}catch(cause){throw Error('遊戲無法開啟這個動物模型。',{cause})}
      }catch(problem){fail(problem);return}
      actions.inert=false
      if(stopped)return
      try{
        const {showAnimal}=await import('../rendering/vehicles/animalThumbs')
        const close=await showAnimal(canvas,card)
        if(stopped)close()
        else stop=close
      }catch(problem){console.warn('動物預覽無法顯示',problem)}
    })()
  }else if(found.type==='caster'){
    const {card}=found
    if(!owned){
      actions.inert=true
      void casterHome().then(home=>{
        actions.inert=false
        if(home)button(keepText.caster,true,()=>void keep(false))
        else{
          note('線上版不能存主播。請下載後，在自己電腦上用 npm run dev 開啟遊戲再匯入。','warn')
          button('下載 JSON',true,()=>download(card))
        }
      })
    }
  }else if(!owned)button(keepText[found.type],true,()=>void keep(false))
  if(link){
    const source=make('a','paneLink','原文與留言 ↗')
    source.href=link
    source.target='_blank'
    source.rel='noopener noreferrer'
    text.append(source)
  }
  host.replaceChildren(cover,text,error,actions)
  return ()=>{stopped=true;stop?.()}
}
