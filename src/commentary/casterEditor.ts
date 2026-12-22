import {saveCard,createCard,uploadAvatar,removeAvatar,deleteCard,type Status,type Card} from './broadcast'
import {main,ui} from '../ui/chrome'

type Framing=NonNullable<Card['framing']>
function frameAvatar(img:HTMLImageElement,{zoom,x,y}:Framing){
  if(!img.naturalWidth)return
  // Size the full image against the portrait, even when zooming out past cover.
  const ratio=img.naturalWidth/img.naturalHeight
  img.style.width=`max(${100*zoom}cqw, ${100*zoom*ratio}cqh)`
  img.style.height='auto'
  img.style.left=x+'%'
  img.style.top=y+'%'
  img.style.transform=`translate(${-x}%, ${-y}%)`
}
export function face(target:Element,avatar?:string|null,framing?:Framing,label=true){
  if(!avatar){
    target.innerHTML=ui.mic+(label?'<small>頭像</small>':'')
    return
  }
  const img=new Image()
  img.alt=''
  if(framing)img.onload=()=>frameAvatar(img,framing)
  img.src=avatar
  target.replaceChildren(img)
}
// Who a caster is: avatar, name, persona and gags, for a new card (card null) or the one given. A
// new card starts working like from (its agent and voice), changed on the card afterwards. Nothing
// is kept until 儲存; 刪除 asks again first, as a deleted card cannot come back.
export function cardEditor(casterStatus:Status|null|undefined,card:Card|null,from:Card|undefined,saved:(card:Card)=>void,deleted:(id:string)=>void=()=>{}){
  const dialog=document.createElement('dialog')
  dialog.id='cardEditor'
  dialog.className='choiceDialog'
  dialog.setAttribute('aria-labelledby','cardEditorTitle')
  dialog.innerHTML=`<strong id="cardEditorTitle">${card?'編輯主播卡':'新增主播卡'}</strong>
    <div class="editorBody">
      <div class="editorFace">
        <div class="portrait"></div>
        <div class="framing" hidden>
          <label>縮放 <output></output><input type="range" min="10" max="300" step="1" aria-label="頭像縮放"></label>
          <small>拖曳照片或用方向鍵移動</small>
          <div class="frameActions"><button class="fitFrame">顯示全圖</button><button class="resetFrame">重設</button></div>
        </div>
        <button class="pickAvatar">上傳頭像</button>
        <button class="dropAvatar">移除頭像</button>
        <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden>
        <small>PNG、JPG、WebP 或 GIF，會縮到 512 px</small>
      </div>
      <div class="editorFields">
        <label class="field"><small>名字</small><input class="name" maxlength="20" required placeholder="例如：阿狗"></label>
        <label class="field"><small>人設</small><textarea class="persona" maxlength="600" placeholder="個性、口氣、偏好的車款……主播寫講稿時照這個演"></textarea></label>
        <label class="field"><small>招牌梗（一行一個）</small><textarea class="gags" placeholder="「這不叫擦撞，這叫打招呼！」——輕微側撞的時候用"></textarea></label>
        ${card?'':'<small class="choiceNote">經紀公司和聲音先沿用目前選的主播，建立後在卡片上改。</small>'}
      </div>
    </div>
    <small class="status" role="status"></small>
    <div class="editorActions">
      ${card?'<button class="delete">刪除這張卡</button>':'<span></span>'}
      <span class="end"><button class="cancel">取消</button><button class="save go">${card?'儲存':'建立'}</button></span>
    </div>`
  const name=dialog.querySelector<HTMLInputElement>('.name')!
  const persona=dialog.querySelector<HTMLTextAreaElement>('.persona')!
  const gags=dialog.querySelector<HTMLTextAreaElement>('.gags')!
  const status=dialog.querySelector('.status')!
  name.value=card?.name??''
  persona.value=card?.persona??''
  gags.value=card?.gags.join('\n')??''
  // The avatar waits for 儲存 too: a picked picture, or null to take the current one away.
  let picture:Blob|null|undefined,preview:string|null=null
  const portrait=dialog.querySelector<HTMLElement>('.portrait')!
  const drop=dialog.querySelector<HTMLButtonElement>('.dropAvatar')!
  const file=dialog.querySelector<HTMLInputElement>('input[type=file]')!
  const controls=dialog.querySelector<HTMLElement>('.framing')!
  const slider=controls.querySelector('input')!
  const center=()=>({zoom:1,x:50,y:50})
  const framing={...(card?.framing??center())}
  const refreshFrame=()=>{
    slider.value=String(Math.round(framing.zoom*100))
    controls.querySelector('output')!.value=slider.value+'%'
    const img=portrait.querySelector('img')
    if(img)frameAvatar(img,framing)
  }
  slider.oninput=()=>{
    framing.zoom=slider.valueAsNumber/100
    refreshFrame()
  }
  controls.querySelector<HTMLButtonElement>('.resetFrame')!.onclick=()=>{
    Object.assign(framing,center())
    refreshFrame()
  }
  controls.querySelector<HTMLButtonElement>('.fitFrame')!.onclick=()=>{
    const img=portrait.querySelector('img')
    if(!img?.naturalWidth)return
    const w=portrait.clientWidth/img.naturalWidth,h=portrait.clientHeight/img.naturalHeight
    Object.assign(framing,center(),{zoom:Math.max(.1,Math.min(w,h)/Math.max(w,h))})
    refreshFrame()
  }
  function pan(dx:number,dy:number){
    const img=portrait.querySelector('img')
    if(!img?.naturalWidth)return
    const w=portrait.clientWidth,h=portrait.clientHeight
    const scale=Math.max(w/img.naturalWidth,h/img.naturalHeight)*framing.zoom
    const shift=(pos:number,delta:number,overflow:number)=>Math.abs(overflow)<.01?pos:Math.min(100,Math.max(0,pos-100*delta/overflow))
    framing.x=shift(framing.x,dx,img.naturalWidth*scale-w)
    framing.y=shift(framing.y,dy,img.naturalHeight*scale-h)
    refreshFrame()
  }
  let lastX=0,lastY=0
  portrait.onpointerdown=e=>{
    if(!e.isPrimary || e.button!==0 || controls.hidden)return
    portrait.setPointerCapture(e.pointerId)
    lastX=e.clientX
    lastY=e.clientY
  }
  portrait.onpointermove=e=>{
    if(!e.isPrimary || !portrait.hasPointerCapture(e.pointerId))return
    pan(e.clientX-lastX,e.clientY-lastY)
    lastX=e.clientX
    lastY=e.clientY
  }
  portrait.onkeydown=e=>{
    const dx=e.key==='ArrowLeft'?-1:e.key==='ArrowRight'?1:0
    const dy=e.key==='ArrowUp'?-1:e.key==='ArrowDown'?1:0
    if(dx||dy){
      e.preventDefault()
      pan(dx*4,dy*4)
    }
  }
  const showFace=()=>{
    const shown=picture===undefined?card?.avatar:preview
    face(portrait,shown,framing)
    controls.hidden=drop.hidden=!shown
    portrait.tabIndex=shown?0:-1
    if(picture!==undefined)Object.assign(framing,center())
    refreshFrame()
  }
  showFace()
  dialog.querySelector<HTMLButtonElement>('.pickAvatar')!.onclick=()=>file.click()
  file.onchange=()=>{
    const chosen=file.files?.[0]
    file.value=''
    if(!chosen)return
    if(preview)URL.revokeObjectURL(preview)
    picture=chosen
    preview=URL.createObjectURL(chosen)
    showFace()
  }
  drop.onclick=()=>{
    if(preview)URL.revokeObjectURL(preview)
    picture=null
    preview=null
    showFace()
  }
  const save=dialog.querySelector<HTMLButtonElement>('.save')!
  save.onclick=async()=>{
    const profile={framing,name:name.value.trim(),persona:persona.value.trim(),gags:gags.value.split('\n').map(g=>g.trim()).filter(Boolean)}
    if(!profile.name)return void(status.textContent='請填名字')
    save.disabled=true
    try{
      const agent=from?.agent??casterStatus?.agents.find(a=>a.found)?.name??casterStatus?.agents[0]?.name??'claude'
      const kit={agent,dub:from?.dub??'windows',voice:from?.voice??null,simplify:from?.simplify===true}
      let result=card?await saveCard(card.id,profile):await createCard({...profile,...kit})
      if(picture)result=await uploadAvatar(result.id,picture)
      else if(picture===null && card?.avatar)result=await removeAvatar(result.id)
      saved(result)
      dialog.close()
    }catch(error){status.textContent=(error as Error).message}
    save.disabled=false
  }
  const remove=dialog.querySelector<HTMLButtonElement>('.delete')
  if(remove && card)remove.onclick=()=>{
    const ask=document.createElement('span')
    ask.className='confirmRemoval'
    ask.innerHTML='<small></small><button class="remove">刪除</button><button>不要</button>'
    ask.querySelector('small')!.textContent=`刪除「${card.name}」？無法復原`
    const [yes,no]=ask.querySelectorAll('button')
    no.onclick=()=>{ask.remove();remove.hidden=false;remove.focus()}
    yes.onclick=async()=>{
      yes.disabled=true
      try{
        await deleteCard(card.id)
        deleted(card.id)
        dialog.close()
      }catch(error){
        status.textContent=(error as Error).message
        yes.disabled=false
      }
    }
    remove.hidden=true
    remove.after(ask)
    no.focus()
  }
  dialog.querySelector<HTMLButtonElement>('.cancel')!.onclick=()=>dialog.close()
  dialog.onclose=()=>{
    if(preview)URL.revokeObjectURL(preview)
    dialog.remove()
  }
  main.append(dialog)
  dialog.showModal()
  name.focus()
}
