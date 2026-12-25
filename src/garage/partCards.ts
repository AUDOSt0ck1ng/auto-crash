import {parts,type rollPart} from '../game/vehicles'

type Part=ReturnType<typeof rollPart>
const icons=[
'M12 21Q18 5 35 5Q35 22 19 28ZM14 17L6 18 3 25 12 23M23 26L22 34 15 37 17 28M11 29L5 35M23 14a2 2 0 1 0 4 0a2 2 0 1 0-4 0',
'M10 5H30M10 35H30M13 6L27 11 13 16 27 21 13 26 27 31 14 35',
'M23 3L6 23H18L16 37 34 15H22Z',
'M30 4L33 8Q29 31 7 33L4 29Q22 26 27 9ZM27 9Q29 26 36 30Q25 33 23 22',
'M22 35A15 15 0 1 1 35 20V33H28V21A8 8 0 1 0 20 29ZM19 17a3 3 0 1 0 1 6a3 3 0 1 0-1-6']
export function partText(p:Part){
  return '<span><b>'+p.quality+'</b> '+p.name+'<small>'+p.effect+'</small></span>'
}
// The three parts on offer. roll gives a part its numbers for the chosen car.
// preview hears which card the pointer or keyboard focus is on, undefined once it leaves.
export function partCards(offers:readonly number[],roll:(index:number)=>Part,sample:(index:number)=>Part,pick:(slot:number,button:HTMLButtonElement)=>void,
  preview?:(via:'hover'|'focus',slot:number|undefined)=>void){
  // Overlap samples in one grid cell so the tallest description sets the row height.
  const samples=document.createElement('span')
  samples.className='partSamples'
  samples.setAttribute('aria-hidden','true')
  samples.innerHTML=parts.map((_,i)=>partText(sample(i))).join('')
  return offers.map((index,slot)=>{
    const p=roll(index),button=document.createElement('button')
    button.dataset.grade=String(p.grade)
    button.innerHTML=`<svg viewBox="0 0 40 40"><path d="${icons[index]}"/></svg><span class="partText">${partText(p)}</span>`
    if(slot===0)button.lastElementChild!.append(samples)
    button.onclick=()=>pick(slot,button)
    if(preview){
      button.onpointerenter=()=>preview('hover',slot)
      button.onpointerleave=()=>preview('hover',undefined)
      button.onfocus=()=>preview('focus',slot)
      button.onblur=()=>preview('focus',undefined)
    }
    return button
  })
}
