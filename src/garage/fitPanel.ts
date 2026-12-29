import {html} from '../game/names'
import type {CarConfig} from '../game/vehicles'
import {main,onPhone,ui} from '../ui/chrome'
import {modelCatalog} from './looks'
import {carFits,fitWords,partFit,type Place} from './trackFit'

const bar=(grade:number)=>`<span class="fitBar" role="img" aria-label="${fitWords[grade-1]}，5 格中的 ${grade} 格">${[1,2,3,4,5].map(i=>`<i${i<=grade?' class="on"':''}></i>`).join('')}</span>`

// Whether the list over the scene stays open, kept for the next visit. Until its first opening the button has a dot.
const key='autoCrash.fit'
let open:boolean|undefined
try{
  const kept=localStorage.getItem(key)
  if(kept)open=kept==='open'
}catch{}
function setOpen(on:boolean){
  open=on
  try{localStorage.setItem(key,on?'open':'closed')}catch{}
}

type Fit={place:Place,
  // The name of the circuit.
  name:string,
  model:CarConfig['model'],
  // The parts on offer, by index. Nothing for somebody who only watches.
  offers:readonly number[],
  // Puts another car on the grid. Without it the list can only be read.
  pick?:(model:CarConfig['model'])=>void}
let shown:Fit|undefined
// Shows how the cars suit the circuit, and the offered parts this car on it.
export function showFit(fit:Fit){
  shown=fit
  drawList()
  main.querySelectorAll('.cards>button').forEach((card,slot)=>{
    const text=card.querySelector('.partText')
    if(!text)return
    let line=text.querySelector('.partFit')
    const part=fit.offers[slot]
    if(part===undefined)return line?.remove()
    if(!line){
      line=document.createElement('span')
      line.className='partFit'
      text.append(line)
    }
    const grade=partFit(fit.place,fit.model,part)
    line.innerHTML=`<span class="fitWord">${fitWords[grade-1]}</span>${bar(grade)}`
  })
}
let drawn=''
function drawList(){
  const box=main.querySelector<HTMLElement>('.fit')
  if(!box)return
  if(!shown)return
  box.hidden=false
  const {place,name,model,pick}=shown
  // Rows on a phone are too low to hit.
  const tag=pick && !onPhone()?'button':'div'
  const text=open?`<div class="fitList"><div class="fitHead"><span>誰適合跑「${html(name)}」</span><button class="fitClose" aria-label="收起適性表">${ui.close}</button></div>
    <div class="fitRows">${carFits(place).map(({model:id,grade})=>`<${tag} class="fitRow" data-model="${id}"${id===model?' aria-current="true"':''}><b>${modelCatalog[id].spec.name}</b>${bar(grade)}</${tag}>`).join('')}</div></div>`:
    `<button class="fitOpen${open===undefined?' new':''}" aria-label="看各車款適性" title="看哪台車適合這張圖">${ui.bars}</button>`
  if(text!==drawn || !box.firstChild){
    // Drawing again must not take the keyboard away from the row or button in use.
    const at=box.contains(document.activeElement)?(document.activeElement as HTMLElement).dataset.model:undefined
    box.innerHTML=drawn=text
    if(at)box.querySelector<HTMLElement>(`button[data-model="${at}"]`)?.focus()
  }
  box.onclick=e=>{
    const button=(e.target as Element).closest('button')
    if(!button)return
    const id=button.dataset.model as CarConfig['model']|undefined
    if(id)return shown?.pick?.(id)
    setOpen(!open)
    drawList()
    box.querySelector<HTMLElement>('.fitClose,.fitOpen')?.focus({preventScroll:true})
  }
}
