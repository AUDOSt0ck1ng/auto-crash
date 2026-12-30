import {riderSways,setRiderSway} from './riderSway'
import {findAnimal,hasRider,riderName} from './animalCard'
import {animalGallery} from './animalGallery'
import {importCard} from './importCard'
import type {CarCard} from './carCard'
import {riderThumb} from './riderThumb'
import {isBuiltIn,maxCrew,type CustomRider,type Driver,type Rider,type Seat} from './riders'
import {seatEditor} from './seatEditor'
import {roofSeat} from '../rendering/scene'

type Member={rider:Rider,seat?:Seat}
type Extra={
  // How many car cards use an animal.
  uses:(id:CustomRider)=>Promise<number>
  // What the car card calls animals this browser may not have.
  names?:CarCard['animalNames']
}
// One foldable group per animal. Only the first may use the skin's own seat, by leaving its seat out.
export function crewEditor(host:HTMLElement,driver:Driver,own:Seat|undefined,changed:(driver:Driver)=>void,{uses,names}:Extra){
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
  let open:Member|undefined
  // Opens the gallery for a seat that is taken, or for a new one.
  async function choose(member?:Member){
    const rider=await animalGallery({current:member?.rider,uses,removed(){
      draw()
      report()
    }})
    if(!rider){
      // The button that opened it is gone when an animal was deleted meanwhile.
      if(!host.contains(document.activeElement))focusOn(member)
      return
    }
    if(member)member.rider=rider
    else{
      member={rider}
      if(crew.length||!own)member.seat=start(member)
      crew.push(member)
    }
    open=member
    draw()
    report()
    focusOn(member)
  }
  function focusOn(member?:Member){
    const at=member?crew.indexOf(member):-1
    const target=host.querySelectorAll('.crewMember')[at]?.querySelector<HTMLElement>('summary,.crewImport')
    ;(target??host.querySelector<HTMLElement>('.crewAdd:enabled'))?.focus()
  }
  async function fetchMissing(member:Member,error:HTMLElement){
    error.textContent=''
    try{
      const result=await importCard({seat:{missing:{id:member.rider as CustomRider,name:riderName(member.rider,names)}}})
      if(!result)return
      if(result.ride&&result.kept.type==='animal'){
        member.rider=result.kept.id
        open=member
      }
      draw()
      report()
      focusOn(member)
    }catch(problem){error.textContent=problem instanceof Error?problem.message:String(problem)}
  }
  function removeButton(member:Member,i:number){
    const remove=document.createElement('button')
    remove.type='button'
    remove.className='crewRemove'
    remove.textContent='移除'
    remove.setAttribute('aria-label',`移除第 ${i+1} 隻${riderName(member.rider,names)}`)
    remove.onclick=e=>{
      // The button sits in the summary, so keep it from folding the group.
      e.preventDefault()
      crew.splice(crew.indexOf(member),1)
      if(open===member)open=undefined
      draw()
      report()
      focusOn()
    }
    return remove
  }
  function title(member:Member,i:number){
    const number=document.createElement('b'),name=document.createElement('span')
    number.textContent=String(i+1)
    name.className='crewName'
    name.textContent=riderName(member.rider,names)
    return [number,riderThumb(member.rider),name]
  }
  function missingSeat(member:Member,i:number){
    const box=document.createElement('div'),row=document.createElement('div'),note=document.createElement('small')
    const get=document.createElement('button'),error=document.createElement('p')
    box.className='crewMember crewMissing'
    row.className='crewRow'
    note.textContent='這台電腦沒有這隻動物'
    get.type='button'
    get.className='crewImport'
    get.textContent='匯入'
    get.setAttribute('aria-label','匯入'+riderName(member.rider,names))
    get.onclick=()=>void fetchMissing(member,error)
    error.className='animalError'
    error.setAttribute('role','alert')
    const parts=title(member,i)
    parts[2].append(note)
    row.append(...parts,get,removeButton(member,i))
    box.append(row,error)
    return box
  }
  function seat(member:Member,i:number){
    if(!isBuiltIn(member.rider)&&!hasRider(member.rider))return missingSeat(member,i)
    const group=document.createElement('details')
    group.className='crewMember'
    group.name='crew'
    group.open=member===open
    group.innerHTML='<summary></summary><div class="crewBody"><button type="button" class="crewSwap">更換動物</button><label class="crewSway"><input type="checkbox">左右搖擺（這隻動物換車也沿用）</label><div></div></div>'
    group.querySelector('summary')!.append(...title(member,i),removeButton(member,i))
    group.querySelector<HTMLElement>('.crewSwap')!.onclick=()=>void choose(member)
    const sway=group.querySelector<HTMLInputElement>('.crewSway input')!
    sway.checked=riderSways(member.rider,findAnimal(member.rider)?.sway)
    sway.dataset.sway=member.rider
    sway.onchange=()=>{
      setRiderSway(member.rider,sway.checked)
      host.querySelectorAll<HTMLInputElement>('[data-sway]').forEach(input=>{
        if(input.dataset.sway===member.rider)input.checked=sway.checked
      })
    }
    group.ontoggle=()=>{
      if(group.open)open=member
      else if(open===member&&group.isConnected)open=undefined
    }
    seatEditor(group.querySelector<HTMLElement>('.crewBody > div')!,seatOf(member),next=>{
      if(next)member.seat=next
      else if(own&&crew[0]===member)delete member.seat
      else member.seat=start(member)
      report()
    },{original:()=>start(member)})
    return group
  }
  function draw(){
    host.classList.add('crew')
    const add=document.createElement('button')
    add.type='button'
    add.className='crewAdd'
    add.textContent=crew.length<maxCrew?`＋ 新增動物（${crew.length}/${maxCrew}）`:`已達上限（${maxCrew} 隻）`
    add.disabled=crew.length>=maxCrew
    add.onclick=()=>void choose()
    host.replaceChildren(...crew.map(seat),add)
  }
  open=crew.length===1?crew[0]:undefined
  draw()
}
