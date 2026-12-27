import {isBuiltIn,maxCrew,populateRiders,riders,type Driver,type Rider,type Seat} from './riders'
import {seatEditor} from './seatEditor'
import {roofSeat} from '../rendering/scene'

const nameOf=(id:Rider)=>isBuiltIn(id)?riders[id]:id
type Member={rider:Rider,seat?:Seat}
// One foldable group per animal. Only the first may use the skin's own seat, by leaving its seat out.
export function crewEditor(host:HTMLElement,driver:Driver,own:Seat|undefined,changed:(driver:Driver)=>void){
  const crew:Member[]=driver.rider?[{rider:driver.rider,seat:driver.seat},...driver.passengers??[]]:[]
  const seatOf=(member:Member)=>member.seat??own
  function start(member?:Member){
    if(own&&crew[0]===member)return own
    return roofSeat(crew.flatMap(other=>other===member?[]:seatOf(other)??[]))
  }
  function report(){
    const [first,...rest]=crew
    if(!first){changed({});return}
    const passengers=rest.map(({rider,seat})=>({rider,seat:seat??own!}))
    changed({rider:first.rider,...(first.seat&&{seat:first.seat}),...(passengers.length&&{passengers})})
  }
  function draw(open?:Member){
    host.classList.add('crew')
    host.replaceChildren(...crew.map((member,i)=>{
      const group=document.createElement('details')
      group.name='crew'
      group.open=member===open
      group.innerHTML=`<summary><b>${i+1}</b><span></span><button type="button" class="crewRemove">移除</button></summary>
        <div class="crewBody"><label class="crewAnimal">動物<select></select></label><div></div></div>`
      const title=group.querySelector('span')!,remove=group.querySelector('button')!
      const select=group.querySelector('select')!
      populateRiders(select)
      select.value=member.rider
      function rename(){
        title.textContent=nameOf(member.rider)
        remove.setAttribute('aria-label',`移除第 ${i+1} 隻${nameOf(member.rider)}`)
      }
      rename()
      select.onchange=()=>{
        member.rider=select.value as Rider
        rename()
        report()
      }
      remove.onclick=e=>{
        // The button sits in the summary, so keep it from folding the group.
        e.preventDefault()
        crew.splice(i,1)
        draw(open===member?undefined:open)
        report()
        host.querySelector<HTMLElement>('.crewAdd')!.focus()
      }
      group.ontoggle=()=>{if(group.open)open=member}
      seatEditor(group.querySelector<HTMLElement>('.crewBody > div')!,seatOf(member),seat=>{
        if(seat)member.seat=seat
        else if(own&&i===0)delete member.seat
        else member.seat=start(member)
        report()
      },{original:()=>start(member)})
      return group
    }))
    const add=document.createElement('select')
    add.className='crewAdd'
    add.setAttribute('aria-label','新增動物')
    populateRiders(add,crew.length<maxCrew?`＋ 新增動物（${crew.length}/${maxCrew}）`:`已達上限（${maxCrew} 隻）`)
    add.disabled=crew.length>=maxCrew
    add.onchange=()=>{
      if(!add.value)return
      const member:Member={rider:add.value as Rider}
      if(crew.length||!own)member.seat=start(member)
      crew.push(member)
      draw(member)
      report()
      host.querySelector<HTMLElement>('details[open] summary')!.focus()
    }
    host.append(add)
  }
  draw(crew.length===1?crew[0]:undefined)
}
