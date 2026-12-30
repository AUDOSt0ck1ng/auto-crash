import {formatLoss,modelCatalog} from './looks'
import type {Model} from './paint'

// better: whether more of it is good, less of it is, or neither.
type Line={label:string,unit?:string,better:1|-1|0,value:(model:Model)=>number,text?:(model:Model)=>string,ratio:(model:Model)=>number}
const of=(id:Model)=>modelCatalog[id]
const lines:Line[]=[
  {label:'極速',unit:' km/h',better:1,value:id=>of(id).spec.top*3.6,ratio:id=>of(id).ratios.top},
  {label:'彎速',unit:' km/h',better:1,value:id=>of(id).spec.turn*3.6,ratio:id=>of(id).ratios.turn},
  {label:'馬力',better:1,value:id=>of(id).spec.power,text:id=>String(of(id).spec.power),ratio:id=>of(id).ratios.power},
  {label:'重量',better:0,value:id=>of(id).spec.mass,text:id=>String(of(id).spec.mass),ratio:id=>of(id).ratios.mass},
  {label:'變道損失',better:-1,value:id=>of(id).spec.lanePenalty*100,text:id=>formatLoss(of(id).spec.lanePenalty),ratio:id=>of(id).ratios.lanePenalty},
  {label:'側擦損失',better:-1,value:id=>of(id).spec.sideLoss*100,text:id=>formatLoss(of(id).spec.sideLoss),ratio:id=>of(id).ratios.sideLoss}
]
const key='autoCrash.hangarNumbers'
// Too small a turntable has the numbers over the car. The same limit is in paint.css.
const covering=()=>matchMedia('(max-width:1009px)').matches

// The numbers of the car on show, folded away under its name and set against the car that races now.
export function carNumbers(host:HTMLElement,racing:Model){
  const toggle=document.createElement('button'),panel=document.createElement('div')
  toggle.type='button'
  toggle.id='numbersToggle'
  toggle.setAttribute('aria-controls','numbers')
  panel.id='numbers'
  panel.className='specs'
  host.append(toggle,panel)
  let open=false
  try{open=!covering()&&localStorage.getItem(key)==='1'}catch{/* It starts folded. */}
  function set(on:boolean){
    open=on
    toggle.textContent=on?'收起數據 ▴':'車輛數據 ▾'
    toggle.setAttribute('aria-expanded',String(on))
    host.classList.toggle('opened',on)
    panel.hidden=!on
  }
  toggle.onclick=()=>{
    set(!open)
    // Over the car it is only a look, so the next visit starts with the car.
    if(!covering())try{localStorage.setItem(key,open?'1':'0')}catch{/* It works for this visit. */}
  }
  set(open)
  return {
    show(model:Model){
      const same=model===racing
      panel.innerHTML=`<p>${of(model).note}</p><dl>${lines.map(({label,unit='',better,value,text,ratio})=>{
        const gap=Number((value(model)-value(racing)).toFixed(2)),good=gap*better
        const words=(gap>0?'+':'−')+Math.abs(gap)
        return `<div><dt>${label}</dt><dd>${text?.(model)??value(model).toFixed(1)+unit}${gap?`<small${good?` class="${good>0?'better':'worse'}" aria-label="${words}，${good>0?'較好':'較差'}"`:''}>${words}</small>`:''}</dd>`+
          `<span style="--fill:${ratio(model)*100}%;--racing:${ratio(racing)*100}%"${same?'':' class="against"'}></span></div>`
      }).join('')}</dl><small>${same?'這款就是目前的出賽車輛。':`白線和加減是跟出賽中的「${of(racing).spec.name}」相比。`}</small>`
    },
    // How many pixels at the left of the turntable the car should leave free.
    room({left,top,width,height}:DOMRect){
      if(!open||covering())return 0
      const {right,bottom}=panel.getBoundingClientRect()
      // On a tall screen the numbers end above the car, which can then stay where it is.
      const roof=top+height/2-.35*Math.min(width/1.18,height)
      return bottom<roof?0:right-left
    },
    // Whether it lay over the car and has been closed.
    uncover(){
      if(!open||!covering())return false
      set(false)
      toggle.focus()
      return true
    }
  }
}
