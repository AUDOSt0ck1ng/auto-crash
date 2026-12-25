import {maxSeatScale,type Seat} from './riders'

type Options={
  // Where the seat starts out, offered as a way back.
  original?:()=>Seat
  // Offers having no seat at all.
  optional?:boolean
}
// Controls for one seat. Reports every change, with undefined for no seat or back to the original.
export function seatEditor(host:HTMLElement,initial:Seat|undefined,changed:(seat?:Seat)=>void,{original,optional}:Options={}){
  const seat:Seat=structuredClone(initial??{pose:'seated',scale:1,position:[0,1.5,0]})
  host.classList.add('seatEditor')
  host.innerHTML=`
    <div class="seatPair">
      <label>姿勢<select class="seatPose">${optional?'<option value="">不設駕駛座</option>':''}<option value="seated">坐姿</option><option value="motorcycle">微前傾</option></select></label>
      <label>朝向<select class="seatFacing"><option value="">朝前</option><option value="back">朝後</option></select></label>
    </div>
    <div class="seatRanges"></div>`
  const pose=host.querySelector<HTMLSelectElement>('.seatPose')!
  const facing=host.querySelector<HTMLSelectElement>('.seatFacing')!
  const ranges=host.querySelector<HTMLElement>('.seatRanges')!
  pose.value=optional&&!initial?'':seat.pose
  facing.value=seat.facing??''
  function report(){
    ranges.hidden=facing.parentElement!.hidden=!pose.value
    changed(pose.value?structuredClone(seat):undefined)
  }
  pose.onchange=()=>{
    if(pose.value)seat.pose=pose.value as Seat['pose']
    report()
  }
  facing.onchange=()=>{
    if(facing.value)seat.facing='back'
    else delete seat.facing
    report()
  }
  const fields:[string,number,number,()=>number,(value:number)=>void][]=[
    ['大小',.1,maxSeatScale,()=>seat.scale,value=>{seat.scale=value}],
    ...['左右','高度','前後'].map((text,i):typeof fields[number]=>[text,-4,4,()=>seat.position[i],value=>{seat.position[i]=value}])
  ]
  for(const [text,min,max,read,write] of fields){
    const label=document.createElement('label')
    // Drag for a rough setting, or type the exact number.
    const input=document.createElement('input'),number=document.createElement('input')
    Object.assign(input,{type:'range',min,max,step:.001})
    Object.assign(number,{type:'number',min,max,step:.001})
    number.setAttribute('aria-label',text+'數值')
    const slide=()=>{
      input.value=String(read())
      input.style.setProperty('--p',String((input.valueAsNumber-min)/(max-min)))
    }
    const show=()=>{
      number.value=String(+read().toFixed(3))
      slide()
    }
    show()
    input.oninput=()=>{
      write(input.valueAsNumber)
      show()
      report()
    }
    // Half-typed numbers such as "-" or "0" wait. Leave the text alone until the player is done.
    number.oninput=()=>{
      const typed=number.valueAsNumber
      if(!(typed>=min&&typed<=max))return
      write(typed)
      slide()
      report()
    }
    // Then bring numbers beyond the range back to its end, and restore an empty field.
    number.onchange=()=>{
      const typed=number.valueAsNumber
      if(typed<min||typed>max){
        write(typed<min?min:max)
        report()
      }
      show()
    }
    number.onkeydown=e=>{
      // Enter confirms the number, not the form around it.
      if(e.key!=='Enter')return
      e.preventDefault()
      number.blur()
    }
    label.append(text,input,number)
    ranges.append(label)
  }
  ranges.hidden=facing.parentElement!.hidden=!pose.value
  if(original){
    const reset=document.createElement('button')
    reset.type='button'
    reset.className='seatReset'
    reset.textContent='恢復預設位置'
    reset.onclick=()=>{
      const start=original()
      changed()
      seatEditor(host,start,changed,{original,optional})
      host.querySelector<HTMLElement>('.seatReset')!.focus()
    }
    host.append(reset)
  }
}
