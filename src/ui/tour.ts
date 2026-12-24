import {main} from './chrome'

// Walks a new player through the screen: everything but one part goes dark, with a few words next to it.
// target is a selector; everything it finds is framed together. before gets the screen ready, for example another tab.
export type Step={target:string,title:string,text:string,before?:()=>void}
export type TourId='garage'|'hangar'|'race'
const key='autoCrash.tours'
// Also kept here, so a browser without storage shows each tour once per visit.
const done=new Set<string>()

export function seen(id:TourId){
  if(done.has(id))return true
  try{
    const list:unknown=JSON.parse(localStorage.getItem(key)??'[]')
    return Array.isArray(list) && list.includes(id)
  }catch{return false}
}
export function markSeen(id:TourId){
  if(seen(id))return
  done.add(id)
  try{
    const list:unknown=JSON.parse(localStorage.getItem(key)??'[]')
    localStorage.setItem(key,JSON.stringify([...Array.isArray(list)?list:[],id]))
  }catch{}
}

type Box={left:number,top:number,right:number,bottom:number}
// How far the frame stands off its target, the words off the frame, and everything off the edge of the screen.
const pad=8,gap=14,margin=10
function boxOf(selector:string):Box|undefined{
  const boxes=[...main.querySelectorAll(selector)].map(e=>e.getBoundingClientRect()).filter(r=>r.width && r.height)
  if(!boxes.length)return
  return {left:Math.max(2,Math.min(...boxes.map(b=>b.left))-pad),top:Math.max(2,Math.min(...boxes.map(b=>b.top))-pad),
    right:Math.min(innerWidth-2,Math.max(...boxes.map(b=>b.right))+pad),bottom:Math.min(innerHeight-2,Math.max(...boxes.map(b=>b.bottom))+pad)}
}
// Below the target, above it, or beside it: the first with room. Otherwise over its lower end.
function place(box:Box,width:number,height:number){
  const inside=(value:number,size:number,full:number)=>Math.max(margin,Math.min(full-size-margin,value))
  const left=inside((box.left+box.right-width)/2,width,innerWidth),top=inside((box.top+box.bottom-height)/2,height,innerHeight)
  if(box.bottom+gap+height+margin<=innerHeight)return {left,top:box.bottom+gap}
  if(box.top-gap-height>=margin)return {left,top:box.top-gap-height}
  if(box.left-gap-width>=margin)return {left:box.left-gap-width,top}
  if(box.right+gap+width+margin<=innerWidth)return {left:box.right+gap,top}
  return {left,top:innerHeight-height-margin}
}

export function playTour(id:TourId,steps:readonly Step[],finish:()=>void=()=>{}){
  if(main.querySelector('dialog.tour'))return
  const dialog=document.createElement('dialog')
  dialog.className='tour'
  dialog.setAttribute('aria-label','操作導覽')
  dialog.innerHTML=`<div class="spot"></div><section class="tourCard">
    <div aria-live="polite"><small></small><strong></strong><p></p></div>
    <div class="tourButtons"><button class="skip">跳過</button><button class="back">上一步</button><button class="go next"></button></div></section>`
  const el=<T extends HTMLElement>(selector:string)=>dialog.querySelector<T>(selector)!
  const spot=el('.spot'),card=el('.tourCard'),next=el<HTMLButtonElement>('.next'),back=el<HTMLButtonElement>('.back')
  let at=0,placed=''
  function show(index:number){
    at=index
    const {target,title,text,before}=steps[at]
    before?.()
    main.querySelector(target)?.scrollIntoView({block:'nearest'})
    el('small').textContent=`${at+1}／${steps.length}`
    el('strong').textContent=title
    el('p').textContent=text
    back.disabled=!at
    next.textContent=at===steps.length-1?'知道了':'下一步'
    follow()
  }
  // The screen behind may still move: fonts and lists arrive, and windows change size.
  function follow(){
    const box=boxOf(steps[at].target)??{left:innerWidth/2,top:innerHeight/2,right:innerWidth/2,bottom:innerHeight/2}
    const {left,top}=place(box,card.offsetWidth,card.offsetHeight)
    const now=[box.left,box.top,box.right-box.left,box.bottom-box.top,left,top].map(Math.round)
    if(placed===now.join())return
    placed=now.join()
    const [x,y,width,height,cardX,cardY]=now
    Object.assign(spot.style,{left:x+'px',top:y+'px',width:width+'px',height:height+'px'})
    Object.assign(card.style,{left:cardX+'px',top:cardY+'px'})
  }
  function watch(){
    if(!dialog.isConnected)return
    follow()
    requestAnimationFrame(watch)
  }
  const forward=()=>at===steps.length-1?dialog.close():show(at+1)
  next.onclick=forward
  back.onclick=()=>show(at-1)
  el('.skip').onclick=()=>dialog.close()
  dialog.onkeydown=e=>{
    if(e.key!=='ArrowRight' && e.key!=='ArrowLeft')return
    e.preventDefault()
    if(e.key==='ArrowRight')forward()
    else if(at)show(at-1)
  }
  dialog.onclose=()=>{
    markSeen(id)
    dialog.remove()
    finish()
  }
  main.append(dialog)
  dialog.showModal()
  show(0)
  next.focus()
  watch()
}

// One line over the camera buttons of the first race. It neither stops the race nor takes clicks.
export function raceHint(seconds:number){
  if(seen('race'))return
  markSeen('race')
  const hint=document.createElement('p')
  hint.className='raceHint'
  hint.setAttribute('role','status')
  hint.textContent='車子會自己開，你負責看戲。按這裡切換鏡頭，按 Tab 換一台車跟拍'
  main.querySelector('footer')!.before(hint)
  setTimeout(()=>hint.remove(),seconds*1000)
}
