// Dragging an entry of the list onto another one, with a mouse or a finger. The list may be drawn again meanwhile,
// so people are known by their id and what is under the pointer is looked up afresh.
type Drag={
  // Whether this person can be dragged now.
  can:(id:string)=>boolean,
  // What would be taken if the pointer let go over this element.
  target:(id:string,over:Element)=>Element|undefined,
  drop:(id:string,target:Element)=>void
}
// A click may shake this many pixels.
const slack=6
export function dragSeats(list:HTMLElement,{can,target,drop}:Drag){
  let held:{id:string,pointer:number,x:number,y:number,ghost?:HTMLElement,dx:number,dy:number}|undefined,dragged=false
  const mark=(element?:Element)=>{
    for(const old of list.querySelectorAll('.dropHere'))if(old!==element)old.classList.remove('dropHere')
    element?.classList.add('dropHere')
  }
  const under=(e:PointerEvent)=>{
    const over=document.elementFromPoint(e.clientX,e.clientY)
    return held && over && list.contains(over) && can(held.id)?target(held.id,over):undefined
  }
  const end=()=>{
    held?.ghost?.remove()
    held=undefined
    mark()
    list.classList.remove('dragging')
  }
  list.addEventListener('pointerdown',e=>{
    const seat=(e.target as Element).closest<HTMLElement>('[data-id]')
    if(held || e.button || !seat || !can(seat.dataset.id!))return
    const {left,top}=seat.getBoundingClientRect()
    held={id:seat.dataset.id!,pointer:e.pointerId,x:e.clientX,y:e.clientY,dx:e.clientX-left,dy:e.clientY-top}
  })
  list.addEventListener('pointermove',e=>{
    if(!held || e.pointerId!==held.pointer)return
    // Let go outside the window, before the list could follow the pointer.
    if(!e.buttons)return end()
    if(!held.ghost){
      if(Math.hypot(e.clientX-held.x,e.clientY-held.y)<slack)return
      const seat=[...list.querySelectorAll<HTMLElement>('[data-id]')].find(s=>s.dataset.id===held!.id)
      if(!seat)return end()
      const {width,height}=seat.getBoundingClientRect(),ghost=held.ghost=document.createElement('div')
      ghost.className='seatGhost'
      ghost.append(...['em','.who'].map(part=>seat.querySelector(part)!.cloneNode(true)))
      ghost.style.width=width+'px'
      ghost.style.height=height+'px'
      list.parentElement!.append(ghost)
      list.setPointerCapture(e.pointerId)
      list.classList.add('dragging')
    }
    held.ghost.style.transform=`translate(${e.clientX-held.dx}px,${e.clientY-held.dy}px)`
    mark(under(e))
  })
  list.addEventListener('pointerup',e=>{
    if(!held || e.pointerId!==held.pointer)return
    const {id,ghost}=held,to=ghost && under(e)
    end()
    if(!ghost)return
    // The click that ends a drag opens nothing.
    dragged=true
    setTimeout(()=>{dragged=false})
    if(to)drop(id,to)
  })
  list.addEventListener('pointercancel',end)
  list.addEventListener('click',e=>{if(dragged)e.stopImmediatePropagation()},true)
}
