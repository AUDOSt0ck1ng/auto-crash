import {forest,trackName} from './game/track'
import {Race,draw,solo,equipmentSeed,hz,length,straight,laps as defaultLaps,maxLaps,maxCars} from './game/race'
import {duckDashRegen,type RaceConfig} from './game/race'
import {createRecord,loadHistory,parseRecord,checkRecord,pushRecord,recordFileName,saveHistory,historyLimit,isFavorite,newFavorite,readFavorite,type RaceRecord,type FavoriteEntry} from './history/history'
import {favorites} from './history/favorites'
import {simulator,use,newest,active as rules} from '../rulesets/index.ts'
import type {CarConfig} from './game/vehicles'
import {render,colors,applyPaint} from './rendering/scene'
import {editPaint,playerLook,playerSkin,setPlayerSkin,renderEditor} from './garage/paintEditor'
import {skinsFor,findSkin} from './garage/looks'
import type {Paint} from './garage/paint'
import {models,rollPart} from './game/vehicles'
import {beginSound,stopRaceSound,raceSound,soundButton,enterGarage,holdSound,seekSound} from './audio/sound'
import {timeline,clock as timeLabel,type Timeline} from './game/timeline'
import {liveStatus} from './game/telemetry'
import {themes,theme,setTheme,type Theme} from './ui/theme'
import {settings as casterSettings,saveSettings as saveCaster,fetchStatus,prepare,fetchProgress,hasCommentary,commentaryState,packCommentary,importCommentary,saveCard,createCard,uploadAvatar,removeAvatar,deleteCard,pickedCard,type Broadcast,type Status,type Redo,type CardKit,type Card} from './commentary/broadcast'
import {unzip} from './history/zip'
import {StaffRoom} from './commentary/staffRoom'
import './styles/style.css'

const main=document.querySelector('main')!
const seed=()=>crypto.getRandomValues(new Uint32Array(1))[0]
const names=['赤焰','海浪','芒果','葡萄']
const views=['自由跟拍','全場俯瞰']
const icons=[
'M12 21Q18 5 35 5Q35 22 19 28ZM14 17L6 18 3 25 12 23M23 26L22 34 15 37 17 28M11 29L5 35M23 14a2 2 0 1 0 4 0a2 2 0 1 0-4 0',
'M10 5H30M10 35H30M13 6L27 11 13 16 27 21 13 26 27 31 14 35',
'M23 3L6 23H18L16 37 34 15H22Z',
'M30 4L33 8Q29 31 7 33L4 29Q22 26 27 9ZM27 9Q29 26 36 30Q25 33 23 22',
'M22 35A15 15 0 1 1 35 20V33H28V21A8 8 0 1 0 20 29ZM19 17a3 3 0 1 0 1 6a3 3 0 1 0-1-6']
// Stroke icons for the garage chrome, drawn on a 24-unit grid.
const glyph=(path:string)=>`<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${path}</svg>`
const ui={
  menu:glyph('<path d="M4 7h16M4 12h16M4 17h16"/>'),
  camera:glyph('<rect x="3" y="7" width="13" height="10" rx="1.5"/><path d="M16 11l5-3v8l-5-3"/>'),
  clock:glyph('<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>'),
  brush:glyph('<path d="M4 20c3 0 5-2 5-4a2.5 2.5 0 0 0-5 0c0 1.5-1 2.5-2 3"/><path d="M9.5 13.5L20 3l1 1-10.5 10.5"/>'),
  pin:glyph('<path d="M12 21s-7-6.5-7-12a7 7 0 0 1 14 0c0 5.5-7 12-7 12z"/><circle cx="12" cy="9" r="2.5"/>'),
  refresh:glyph('<path d="M20 12a8 8 0 1 1-2.3-5.6"/><path d="M20 4v5h-5"/>'),
  prev:glyph('<path d="M15 5l-7 7 7 7"/>'),
  next:glyph('<path d="M9 5l7 7-7 7"/>'),
  go:glyph('<path d="M5 5l7 7-7 7M12 5l7 7-7 7"/>'),
  mic:glyph('<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/>'),
  star:glyph('<path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9-4.3-4.1 5.9-.8z"/>')
}
const fastest=Math.max(...Object.values(models).map(m=>m.top)),grippiest=Math.max(...Object.values(models).map(m=>m.turn))
let race=new Race(solo(0,0)), mode=0,id=0,zoom=1,snap=true,last=0,active=false
const modelIds=Object.keys(models) as (keyof typeof models)[]
const carModels:CarConfig['model'][]=['standard','standard','duck','standard']
let carCount=maxCars,lapCount=defaultLaps
const skills:CarConfig['skill'][]=['warp']
const choices=[undefined,'warp','dash'] as const
function configured(seed:number,part:number){
  const config=solo(seed,part,carCount,lapCount)
  config.cars.forEach((car,i)=>{
    car.model=carModels[i]
    car.skill=skills[i]
  })
  return config
}
// The config of the race on screen, kept untouched so the finish can be saved for replay.
let current:RaceConfig|undefined
// False while replaying a loaded file or a favourite, which must not push races out of the recent list.
let saving=true
// Only a replay can be paused. pausedAt is when it was paused; resuming moves the race clock on by
// the pause so the race carries on from the same moment.
let replaying=false,pausedAt:number|undefined
// A replay's seek bar: the race played through once, for its length, laps and highlights.
let line:Timeline|undefined
// How the player's car looks in the race on screen, saved with its record.
let currentLook:Paint|undefined
// Live commentary of the race on screen, if the switch is on and a caster was found in time.
let broadcast:Broadcast|undefined
// What the dev server offers; null when there is none (static build), undefined before asking.
let casterStatus:Status|null|undefined
const casterReady=()=>{
  const card=pickedCard(casterStatus)
  return casterSettings().on && !!casterStatus && casterStatus.tts && casterStatus.prompt && !!card && !!casterStatus.agents.find(a=>a.name===card.agent)?.found
}
// Why the caster cannot run yet, or undefined when the dev server has everything it needs.
function casterProblem(status:Status|null|undefined){
  return status===undefined?'檢查中…':!status?'需用 npm run dev 開啟':
    !status.tts?'找不到語音工具 uv':!status.prompt?'缺少提示詞檔':!pickedCard(status)?'還沒有主播卡':
    !status.agents.find(a=>a.name===pickedCard(status)!.agent)?.found?`找不到經紀公司 ${pickedCard(status)!.agent}`:undefined
}
// Asks the dev server only when commentary is on or a caster control is opened, never in a plain race.
function askCaster(then:()=>void){
  if(casterStatus!==undefined)return then()
  void fetchStatus().then(status=>{
    casterStatus=status
    then()
  })
}
// A "?" that explains on hover or focus; by default, that commentary calls a paid model.
function costHint(tip='等一下是真的會花錢烙人的'){
  const hint=document.createElement('span')
  hint.className='costHint'
  hint.tabIndex=0
  hint.textContent='?'
  hint.dataset.tip=tip
  hint.setAttribute('aria-label',hint.dataset.tip)
  return hint
}
// Redraws the menu's on/off switch; the settings dialog switches commentary too.
let showCasterToggle=()=>{}
// The menu only switches commentary on and off; the caster and files live in their own dialog.
function casterMenu(){
  const toggle=main.querySelector<HTMLButtonElement>('#casterToggle')
  if(!toggle)return
  toggle.parentElement!.querySelector('small')!.append(costHint())
  const show=()=>{
    const {on}=casterSettings()
    toggle.setAttribute('aria-pressed',String(on))
    toggle.textContent=on?'開':'關'
    toggle.disabled=!casterStatus
    toggle.title=casterProblem(casterStatus)??''
  }
  showCasterToggle=show
  toggle.onclick=()=>{
    const value=casterSettings()
    saveCaster({...value,on:!value.on})
    show()
  }
  show()
  if(casterSettings().on)askCaster(show)
  main.querySelector('#menuButton')?.addEventListener('click',()=>askCaster(show))
}
// zh-TW reads 中文（台灣）; a code the browser does not know is shown as it is.
const languageLabel=(code:string)=>{
  try{return new Intl.DisplayNames(['zh-Hant-TW'],{type:'language'}).of(code)??code}catch{return code}
}
const voiceLabel=(v:{name:string,gender?:string})=>
  v.name.replace(/^Microsoft /,'')+(v.gender==='male'?'（男）':v.gender==='female'?'（女）':'')
const dubLabel=(name:string)=>({windows:'Windows 語音',voicestudio:'VoiceStudio'} as Record<string,string>)[name]??name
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
function face(target:Element,avatar?:string|null,framing?:Framing,label=true){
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
function cardEditor(card:Card|null,from:Card|undefined,saved:(card:Card)=>void,deleted:(id:string)=>void=()=>{}){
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
function casterDialog(){
  const dialog=document.createElement('dialog')
  dialog.id='casterSettings'
  dialog.setAttribute('aria-labelledby','casterTitle')
  // A caster card: the caster's face and who they are on top, their kit as the card's stats, and
  // the files they come from behind ⓘ. The portrait is kept for a picture to be uploaded later.
  // The cards line up above to pick who calls the next new race, with ＋ last to make another.
  dialog.innerHTML=`<div class="head"><strong id="casterTitle">實況轉播 · 主播卡</strong>
      <span class="tools"><button id="casterRefresh" aria-label="重新查詢語音清單" title="重新查詢">${ui.refresh}</button></span></div>
    <div class="cardPicker" role="group" aria-label="選擇主播卡" hidden></div>
    <article class="casterCard">
      <div class="cardTop">
        <div class="portrait" aria-hidden="true"><span class="face"></span><span class="onAir">ON AIR</span></div>
        <div class="who">
          <button class="editCard" title="編輯名字、人設和招牌梗">✎ 編輯</button>
          <b class="hostName"></b>
          <small class="agency"></small>
          <small class="problem"></small>
          <p class="persona"></p>
        </div>
      </div>
      <div class="stats">
        <label class="row"><small>經紀公司</small><select id="casterAgent"></select></label>
        <label class="row"><small>配音</small><select id="casterDub"></select></label>
        <label class="row" id="casterVoiceRow"><small>聲音</small><select id="casterVoice"></select></label>
        <div class="row studio"><small>台詞轉簡體</small><span class="switch"><button id="casterSimplify" aria-pressed="false" aria-label="台詞轉簡體">關</button></span></div>
      </div>
      <div class="cardFoot">
        <small>主播檔案</small>
        <button class="infoButton" aria-expanded="false" aria-controls="casterInfo" title="主播檔案">ⓘ</button>
      </div>
      <div id="casterInfo" class="info" hidden>
        <small>人設</small><p class="fullPersona"></p>
        <small>招牌梗</small><ul class="gags"></ul>
        <small>生成模型</small><p class="model"></p>
        <small>主播卡</small><p class="file card"></p>
        <small>轉播設定（所有主播共用）</small><p class="file config"></p>
        <small>講稿規則（所有主播共用）</small><p class="file prompt"></p>
      </div>
    </article>
    <small class="cardNote">已經有實況的比賽，重播時一律是當初報的主播；換主播只影響新比賽和「重做實況」。</small>
    <button id="closeCaster" class="go">關閉</button>`
  const pick=dialog.querySelector<HTMLSelectElement>('#casterAgent')!
  const dub=dialog.querySelector<HTMLSelectElement>('#casterDub')!
  const voice=dialog.querySelector<HTMLSelectElement>('#casterVoice')!
  const picker=dialog.querySelector<HTMLElement>('.cardPicker')!
  const card=()=>pickedCard(casterStatus)
  const pickedDub=()=>casterStatus?.dubs.find(d=>d.name===card()?.dub)
  const simplify=dialog.querySelector<HTMLButtonElement>('#casterSimplify')!
  simplify.after(costHint('送給生成模型唸的台詞先轉成簡體，給唸繁體常唸錯的模型用；字幕不變'))
  // On: the voice reads Simplified text (some models misread Traditional); subtitles stay as written.
  const simplifyOn=()=>card()?.simplify===true
  // What keeps the card from calling races, or why a change was not kept.
  const notice=dialog.querySelector<HTMLElement>('.problem')!
  // Changes how the picked card works; the card file is the one place it is kept.
  const change=async(kit:Partial<CardKit>)=>{
    const current=card()
    if(!current || !casterStatus)return
    const {agent,dub,voice,simplify}={...current,...kit}
    let failed:Error|undefined
    try{
      const saved=await saveCard(current.id,{agent,dub,voice,simplify})
      casterStatus.cards=casterStatus.cards.map(c=>c.id===saved.id?saved:c)
    }catch(error){failed=error as Error}
    show()
    showCasterToggle()
    if(failed)notice.textContent=failed.message
  }
  const show=()=>{
    const value=casterSettings(),status=casterStatus,current=card()
    const cards=status?.cards??[]
    picker.hidden=!status
    const add=document.createElement('button')
    add.className='miniCard add'
    add.innerHTML='<span class="miniPortrait" aria-hidden="true">＋</span><b>新增</b>'
    add.title='新增主播卡'
    add.onclick=()=>cardEditor(null,card(),made=>{
      casterStatus?.cards.push(made)
      saveCaster({...casterSettings(),caster:made.id})
      show()
      showCasterToggle()
    })
    picker.replaceChildren(...cards.map(c=>{
      const button=document.createElement('button')
      button.className='miniCard'
      button.setAttribute('aria-pressed',String(c.id===current?.id))
      button.innerHTML=`<span class="miniPortrait" aria-hidden="true"></span><b></b>`
      face(button.querySelector('.miniPortrait')!,c.avatar,c.framing,false)
      button.querySelector('b')!.textContent=c.name||c.id
      button.onclick=()=>{
        saveCaster({...casterSettings(),caster:c.id})
        show()
        showCasterToggle()
      }
      return button
    }),add)
    const edit=dialog.querySelector<HTMLButtonElement>('.editCard')!
    edit.hidden=!current
    edit.onclick=()=>current && cardEditor(current,current,saved=>{
      if(casterStatus)casterStatus.cards=casterStatus.cards.map(c=>c.id===saved.id?saved:c)
      show()
    },gone=>{
      if(casterStatus)casterStatus.cards=casterStatus.cards.filter(c=>c.id!==gone)
      saveCaster({...casterSettings(),caster:casterStatus?.cards[0]?.id??null})
      show()
      showCasterToggle()
    })
    face(dialog.querySelector('.casterCard .face')!,current?.avatar,current?.framing)
    dialog.querySelector('.casterCard .portrait')!.classList.toggle('hasAvatar',!!current?.avatar)
    const usable=!!status && !!current
    pick.disabled=!usable
    pick.replaceChildren(...(status?.agents??[]).map(a=>{
      const option=new Option(a.found?a.name:`${a.name}（未安裝）`,a.name,false,a.name===current?.agent)
      option.disabled=!a.found
      return option
    }))
    // A dub that does not answer stays pickable: VoiceStudio may be started after the page.
    dub.disabled=!usable
    dub.replaceChildren(...(status?.dubs??[]).map(d=>
      new Option(d.found?dubLabel(d.name):`${dubLabel(d.name)}（未連線）`,d.name,false,d.name===current?.dub)))
    // The dub's voices as its server lists them (installed Windows voices, VoiceStudio's saved
    // ones), each with its language. A card with no voice, or one the dub no longer has, is kept
    // as it is but said so; a card with none takes the first, so the card says what it uses.
    const picked=pickedDub()
    const voices=picked?.voices??[]
    const studio=picked?.provider==='voicestudio'
    const chosen=current?.voice??null
    if(usable && !chosen && voices.length)return void change({voice:voices[0].id})
    dialog.querySelectorAll<HTMLElement>('.casterCard .studio').forEach(row=>row.hidden=!usable || !studio)
    dialog.querySelector('#casterInfo .model')!.textContent=studio?picked?.model?.name??(picked?.found?'不明':'未連線'):'Windows 內建語音'
    dialog.querySelector<HTMLElement>('#casterVoiceRow')!.hidden=!usable
    voice.disabled=!voices.length
    voice.replaceChildren(...(chosen && !voices.some(v=>v.id===chosen)?[new Option(picked?.found?`${chosen}（找不到）`:`${chosen}（未連線）`,chosen,false,true)]:[]),
      ...voices.map(v=>new Option(voiceLabel(v)+(v.language?` · ${languageLabel(v.language)}`:''),v.id,false,v.id===chosen)))
    simplify.setAttribute('aria-pressed',String(simplifyOn()))
    simplify.textContent=simplifyOn()?'開':'關'
    // Switched on and off in the menu; what is missing for it is said on the card.
    const problem=casterProblem(status)
    notice.textContent=problem??''
    dialog.querySelector('.config')!.textContent=status?.configFile??'—'
    dialog.querySelector('.prompt')!.textContent=status?(status.prompt?status.promptFile:`找不到：${status.promptFile}`):'—'
    dialog.querySelector('.file.card')!.textContent=status?(current?`${status.castersDir}\\${current.id}\\card.json`:`還沒有主播卡：${status.castersDir}`):'—'
    // Who is on the card.
    dialog.querySelector('.hostName')!.textContent=current?.name||(status===undefined?'找主播中…':current?current.id:'還沒有主播卡')
    dialog.querySelector('.agency')!.textContent=current?`${current.agent} 經紀 · ${dubLabel(current.dub)} 配音`:''
    dialog.querySelector('.persona')!.textContent=current?.persona??''
    dialog.querySelector('.fullPersona')!.textContent=current?.persona||'—'
    const gags=dialog.querySelector('.gags')!
    gags.replaceChildren(...(current?.gags.length?current.gags:['—']).map(g=>{
      const item=document.createElement('li')
      item.textContent=g
      return item
    }))
    // On air: switched on with nothing missing.
    dialog.querySelector('.casterCard')!.classList.toggle('live',value.on && !problem)
  }
  pick.onchange=()=>void change({agent:pick.value})
  // Another dub starts with its first voice, so the card always names the voice it uses.
  dub.onchange=()=>void change({dub:dub.value,voice:casterStatus?.dubs.find(d=>d.name===dub.value)?.voices?.[0]?.id??null,simplify:false})
  simplify.onclick=()=>void change({simplify:!simplifyOn()})
  voice.onchange=()=>void change({voice:voice.value})
  // The server looked the voices up when it started; this asks it to look again (a new VoiceStudio
  // voice or model, a newly installed Windows voice, a VoiceStudio started later).
  const refresh=dialog.querySelector<HTMLButtonElement>('#casterRefresh')!
  refresh.after(costHint('語音清單在伺服器啟動時就查好了；在 VoiceStudio 新增聲音、換模型，或裝了新的 Windows 語音後，按這裡重新查詢'))
  refresh.onclick=()=>{
    refresh.disabled=true
    refresh.classList.add('busy')
    void fetchStatus(true).then(status=>{
      casterStatus=status
      refresh.disabled=false
      refresh.classList.remove('busy')
      show()
    })
  }
  const info=dialog.querySelector<HTMLButtonElement>('.infoButton')!
  info.onclick=()=>{
    const open=info.getAttribute('aria-expanded')!=='true'
    info.setAttribute('aria-expanded',String(open))
    dialog.querySelector<HTMLElement>('#casterInfo')!.hidden=!open
  }
  dialog.querySelector<HTMLButtonElement>('#closeCaster')!.onclick=()=>dialog.close()
  dialog.onclose=()=>dialog.remove()
  main.append(dialog)
  // Ask on every open: the server answers from what it keeps, and the card files may have changed.
  casterStatus=undefined
  show()
  askCaster(show)
  dialog.showModal()
}
// Covers the garage with a marquee while the commentary is written and voiced, with the staff
// chatting on a mic they forgot was live. "不等主播" or any failure starts the race without commentary.
// redo makes the race's cached commentary again first; if that fails, the old one is kept.
function findCaster(sim:Parameters<typeof prepare>[0],config:RaceConfig,redo?:Redo){
  return new Promise<Broadcast|undefined>(resolve=>{
    const controller=new AbortController()
    const wait=document.createElement('div')
    wait.className='casterWait'
    wait.setAttribute('role','status')
    wait.innerHTML=`<div class="marquee"><span>${redo==='voice'?'重新配音中…':redo==='script'?'主播重寫講稿中…':'正在找主播…'}</span></div><p class="staffCaption" hidden></p>
      <div class="waitActions"><button id="quietStaff">跳過閒聊</button><button id="skipCaster">不等主播</button></div>`
    main.append(wait)
    const line=wait.querySelector<HTMLElement>('.staffCaption')!
    const caption=(text:string)=>{
      line.textContent=text
      line.hidden=!text
    }
    let done=false,room:StaffRoom|undefined
    // A long race takes minutes to voice: the marquee says how far it has got.
    const marqueeText=wait.querySelector('.marquee span')!
    const making=redo==='voice'?'重新配音中':'配音中'
    const watch=setInterval(()=>void fetchProgress(config).then(now=>{
      if(done || !now?.phase)return
      marqueeText.textContent=now.phase==='voice'?`${making}… ${now.done}/${now.total} 句`:redo?'主播重寫講稿中…':'主播寫講稿中…'
    }),2000)
    const finish=(value?:Broadcast)=>{
      if(done)return
      done=true
      clearInterval(watch)
      room?.stop()
      wait.remove()
      resolve(value)
    }
    const quiet=wait.querySelector<HTMLButtonElement>('#quietStaff')!
    quiet.onclick=()=>{
      room?.quiet()
      quiet.disabled=true
    }
    wait.querySelector<HTMLButtonElement>('#skipCaster')!.onclick=()=>{
      controller.abort()
      finish()
    }
    void StaffRoom.open().then(opened=>{
      if(done || !opened)return
      room=opened
      if(quiet.disabled)room.quiet()
      else room.talk(caption)
    })
    prepare(sim,config,names,pickedCard(casterStatus)?.id??'none',controller.signal,redo).then(async broadcast=>{
      if(done)return
      quiet.disabled=true
      // Someone notices the mic is live; the race starts once they are cut off.
      await room?.caught()
      finish(broadcast)
    },async error=>{
      if(done)return
      console.warn('Commentary',error)
      quiet.disabled=true
      const sorry=room?.sorry()
      const marquee=wait.querySelector('.marquee span')!
      marquee.textContent=redo?'重做失敗，原本的實況已保留':sorry?.text||'這場改為無轉播'
      const hint=costHint(redo?`重做實況失敗，原本的實況已保留，這場改為無轉播。錯誤訊息：${(error as Error).message}`
        :`轉播講稿生成失敗，這場改為無轉播。可能原因：LLM 的使用額度已用完，或 agent 執行時發生錯誤。錯誤訊息：${(error as Error).message}`)
      hint.classList.add('reason')
      wait.querySelector('.marquee')!.after(hint)
      await (sorry?.done??new Promise(resolve=>setTimeout(resolve,1800)))
      // Still reading why: start once the pointer or focus leaves the "?".
      while(!done && hint.matches(':hover,:focus'))await new Promise(resolve=>setTimeout(resolve,200))
      finish()
    })
  })
}
function saveFile(data:Blob,name:string){
  const link=document.createElement('a')
  link.href=URL.createObjectURL(data)
  link.download=name
  link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),10000)
}
// 匯出 opens a small dialog with two choices: 完整, the race with its commentary voice as one
// .zip (offered when the dev server has this race's commentary), or 只有數據, the race's .json.
// text reads the record's JSON.
function exportDialog(name:string,text:()=>Promise<string|null>){
  const dialog=document.createElement('dialog')
  dialog.id='exportDialog'
  dialog.className='choiceDialog'
  dialog.setAttribute('aria-labelledby','exportTitle')
  dialog.innerHTML=`<strong id="exportTitle">匯出比賽紀錄</strong><small class="choiceName"></small>
    <div class="choiceOptions">
      <button class="full" disabled><b>完整</b><small>紀錄＋實況語音，一個 .zip</small><em>檢查中…</em></button>
      <button class="data"><b>只有數據</b><small>比賽紀錄 .json</small></button>
    </div>
    <small class="status" role="status"></small>
    <div class="historyActions"><button class="cancel">取消</button></div>`
  dialog.querySelector('.choiceName')!.textContent=name
  const [full,data]=dialog.querySelectorAll<HTMLButtonElement>('.choiceOptions button')
  const note=full.querySelector('em')!,status=dialog.querySelector('.status')!
  const read=async()=>{
    const raw=await text()
    if(raw===null)status.textContent='找不到這場的紀錄資料'
    return raw
  }
  data.onclick=async()=>{
    const raw=await read()
    if(raw===null)return
    saveFile(new Blob([raw],{type:'application/json'}),name+'.json')
    dialog.close()
  }
  full.onclick=async()=>{
    full.disabled=data.disabled=true
    note.textContent='打包中…'
    try{
      const raw=await read()
      if(raw===null)return
      saveFile(await packCommentary(JSON.parse(raw)),name+'.zip')
      dialog.close()
    }catch(error){status.textContent='匯出失敗：'+(error as Error).message}
    finally{
      full.disabled=data.disabled=false
      note.textContent=''
    }
  }
  dialog.querySelector<HTMLButtonElement>('.cancel')!.onclick=()=>dialog.close()
  dialog.onclose=()=>dialog.remove()
  main.append(dialog)
  dialog.showModal()
  data.focus()
  void text().then(raw=>{
    let config
    try{config=JSON.parse(raw!).config}catch{}
    return config?hasCommentary(config):false
  }).then(has=>{
    if(!dialog.open)return
    full.disabled=!has
    note.textContent=has?'':has===null?'需用 npm run dev 開啟才能匯出實況語音':'這場沒有實況語音'
  })
}
function exportButton(name:string,text:()=>Promise<string|null>){
  const button=document.createElement('button')
  button.textContent='匯出'
  button.onclick=()=>exportDialog(name,text)
  return button
}
// 重做實況 opens a small dialog: 重新配音 keeps the script and voices it with the picked card's voice;
// 重寫講稿 has the picked card's caster write a new script, and that is voiced again too. go replays the race,
// making the commentary on the waiting screen; the old one stays if that fails.
function redoDialog(name:string,record:()=>Promise<RaceRecord|undefined>,go:(redo:Redo)=>void){
  const dialog=document.createElement('dialog')
  dialog.id='redoDialog'
  dialog.className='choiceDialog'
  dialog.setAttribute('aria-labelledby','redoTitle')
  dialog.innerHTML=`<strong id="redoTitle">重做實況</strong><small class="choiceName"></small>
    <p class="redoWho">檢查中…</p>
    <div class="choiceOptions">
      <button class="voice" disabled><b>重新配音</b><small>保留現在的講稿，用目前主播卡的聲音重轉語音</small><em>檢查中…</em></button>
      <button class="script" disabled><b>重寫講稿</b><small>由目前的主播重寫一份講稿，配音也會整個重轉</small><small class="cost">會呼叫主播 agent，會花額度</small><em>檢查中…</em></button>
    </div>
    <small class="choiceNote">完成後會取代這場現有的實況；失敗則保留原本的。想留舊版，請先用「匯出」裡的「完整」存一份。</small>
    <div class="historyActions"><button class="cancel">取消</button></div>`
  dialog.querySelector('.choiceName')!.textContent=name
  const [voice,script]=dialog.querySelectorAll<HTMLButtonElement>('.choiceOptions button')
  const pick=(redo:Redo)=>()=>{
    dialog.close()
    go(redo)
  }
  voice.onclick=pick('voice')
  script.onclick=pick('script')
  dialog.querySelector<HTMLButtonElement>('.cancel')!.onclick=()=>dialog.close()
  dialog.onclose=()=>dialog.remove()
  main.append(dialog)
  dialog.showModal()
  dialog.querySelector<HTMLButtonElement>('.cancel')!.focus()
  const allow=(button:HTMLButtonElement,problem?:string)=>{
    button.disabled=!!problem
    button.querySelector('em')!.textContent=problem??''
  }
  askCaster(async()=>{
    const found=await record()
    const state=found && await commentaryState(found.config)
    if(!dialog.open)return
    const status=casterStatus,card=pickedCard(status)
    const server=!status || !state?'需用 npm run dev 開啟':!status.tts?'找不到語音工具 uv':!card?'還沒有主播卡':undefined
    allow(voice,server??(!state!.lines?'這場還沒有講稿':undefined))
    allow(script,server??(!status!.prompt?'缺少提示詞檔':!status!.agents.find(a=>a.name===card!.agent)?.found?`找不到經紀公司 ${card!.agent}`:undefined))
    // Who called it and who will call it again: the card picked in the caster settings.
    const was=state?.caster?.name??(state?.cached?'舊版主播':'還沒有實況')
    dialog.querySelector('.redoWho')!.textContent=card?`原本：${was} → 重做：${card.name||card.id}（換主播請到實況轉播設定）`:`原本：${was}`
  })
}
const recordName=(record:RaceRecord)=>recordFileName(record).replace(/\.json$/,'')
const recordText=(record:RaceRecord)=>async()=>JSON.stringify(record,null,2)
function summary(record:RaceRecord){
  const {config,results}=record
  const winner=results[0],place=results.findIndex(r=>r.id===0)+1
  return `${config.cars.length} 台 · ${config.laps} 圈 · 冠軍 ${names[winner.id]} ${winner.time.toFixed(3)} s${place?` · 你第 ${place} 名`:''}`
}
function when(savedAt:string){
  return new Date(savedAt).toLocaleString('zh-TW',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false})
}
const favoritePage=30
// Asks in place, next to the star, before a race leaves the favourites. Resolves true to remove it.
function confirmRemoval(button:HTMLButtonElement){
  return new Promise<boolean>(resolve=>{
    const ask=document.createElement('span')
    ask.className='confirmRemoval'
    ask.setAttribute('role','group')
    ask.setAttribute('aria-label','確認移出我的最愛')
    ask.innerHTML='<small>移出最愛？</small><button class="remove">移出</button><button>取消</button>'
    const [remove,cancel]=ask.querySelectorAll('button')
    const finish=(answer:boolean)=>{
      ask.remove()
      button.hidden=false
      button.focus()
      resolve(answer)
    }
    remove.onclick=()=>finish(true)
    cancel.onclick=()=>finish(false)
    button.hidden=true
    button.after(ask)
    cancel.focus()
  })
}
// A star for the unlimited favourites list. toggle does the storage work and reports whether it succeeded.
function star(on:boolean,toggle:(on:boolean)=>Promise<boolean>,changed=()=>{},labelled=false){
  const button=document.createElement('button')
  button.className='star'
  const sync=()=>{
    button.setAttribute('aria-pressed',String(on))
    button.title=on?'移出我的最愛':'加入我的最愛'
    button.innerHTML=ui.star+(labelled?`<span>${on?'已加入最愛':'加入最愛'}</span>`:'')
    if(!labelled)button.setAttribute('aria-label',button.title)
  }
  button.onclick=async()=>{
    if(on && !await confirmRemoval(button))return
    button.disabled=true
    const done=await toggle(!on)
    button.disabled=false
    if(!done)return
    on=!on
    sync()
    changed()
  }
  sync()
  return button
}
const cannotSave='我的最愛無法儲存，請稍後再試'
// known is the favourites list already fetched for the rows being drawn.
function favoriteButton(record:RaceRecord,known:FavoriteEntry[],report:(message:string)=>void,changed=()=>{},labelled=false){
  const {entry,text}=newFavorite(record)
  return star(isFavorite(known,record),async on=>{
    const store=await favorites()
    const done=await (on?store.save(entry,text):store.remove(entry.id))
    if(!done)report(cannotSave)
    return done
  },changed,labelled)
}
function historyDialog(){
  const dialog=document.createElement('dialog')
  dialog.id='history'
  dialog.setAttribute('aria-labelledby','historyTitle')
  dialog.innerHTML=`<strong id="historyTitle">比賽紀錄</strong>
    <div class="tabs" role="group" aria-label="紀錄分類"><button data-tab="recent">最近 ${historyLimit} 場</button><button data-tab="favorites"></button></div>
    <ol></ol>
    <small class="status" role="status"></small>
    <div class="historyActions"><button id="loadRecord" title="比賽紀錄 .json，或含實況語音的 .zip">載入紀錄重播</button><button id="closeHistory" class="go">關閉</button></div>
    <input type="file" accept=".json,.zip,application/json,application/zip" hidden>`
  const list=dialog.querySelector('ol')!,status=dialog.querySelector('.status')!
  const file=dialog.querySelector<HTMLInputElement>('input[type=file]')!
  const tabs=[...dialog.querySelectorAll<HTMLButtonElement>('.tabs button')]
  const report=(message:string)=>{status.textContent=message}
  // Only races from the recent list go back into it; loaded files and favourites replay without saving.
  const replay=(record:RaceRecord,save:boolean,redo?:Redo)=>{dialog.close();start(record.config,save,record.look,true,{redo})}
  // 重做實況 needs the dev server: the rows drop it once the page knows there is none.
  const redoButton=(name:string,record:()=>Promise<RaceRecord|undefined>,go:(redo:Redo)=>void)=>{
    const button=action('重做實況',()=>redoDialog(name,record,go))
    button.className='redo'
    return button
  }
  askCaster(()=>dialog.classList.toggle('noCaster',!casterStatus))
  const count=async()=>{
    const list=await (await favorites()).list()
    tabs[1].textContent='我的最愛'+(list?` ${list.length}`:'')
  }
  const action=(label:string,onclick:()=>void)=>{
    const button=document.createElement('button')
    button.textContent=label
    button.onclick=onclick
    return button
  }
  const row=(title:string,detail:HTMLElement|string,buttons:HTMLElement[])=>{
    const item=document.createElement('li')
    item.innerHTML='<div><b></b></div>'
    item.querySelector('b')!.textContent=title
    if(typeof detail==='string'){
      const small=document.createElement('small')
      small.textContent=detail
      item.firstElementChild!.append(small)
    }else item.firstElementChild!.append(detail)
    item.append(...buttons)
    return item
  }
  let stopWatching=()=>{}
  // One favourite: its name and memo only. The race JSON is read when it is replayed or exported.
  // gone runs after the player confirms removing the race and its row has been taken out.
  const favoriteRow=(entry:FavoriteEntry,gone:()=>void)=>{
    const memo=document.createElement('input')
    memo.className='memo'
    memo.value=entry.memo??''
    memo.maxLength=80
    memo.placeholder='加上備註'
    memo.setAttribute('aria-label',`${entry.name} 的備註`)
    memo.onchange=async()=>{if(!await (await favorites()).memo(entry.id,memo.value))report(cannotSave)}
    let text:string|null=null
    // The race JSON is fetched on first use only.
    const load=async()=>text??=await (await favorites()).text(entry.id)
    const remove=async()=>{
      const done=await (await favorites()).remove(entry.id)
      if(!done)report(cannotSave)
      return done
    }
    const open=async(act:(record:RaceRecord)=>void)=>{
      const found=readFavorite(await load())
      if(!found.record)return report(`${entry.name}：${found.error}`)
      try{act(await checkRecord(found.record))}
      catch(error){report(`${entry.name}：${(error as Error).message}`)}
    }
    const item=row(entry.name,memo,[star(true,remove,()=>{item.remove();gone()}),action('重播',()=>open(record=>replay(record,false))),
      redoButton(entry.name,async()=>readFavorite(await load()).record,redo=>void open(record=>replay(record,false,redo))),
      exportButton(entry.name,load)])
    return item
  }
  // The list is unlimited, so rows are drawn a page at a time as it scrolls.
  const showFavorites=(known:FavoriteEntry[])=>{
    list.replaceChildren()
    const entries=known.filter(e=>typeof e?.id==='string')
    let shown=0,removed=0
    const more=document.createElement('li')
    more.className='more'
    const watcher=new IntersectionObserver(seen=>{if(seen.some(e=>e.isIntersecting))page()},{root:list})
    const label=()=>{more.textContent=`已顯示 ${shown-removed} / ${entries.length-removed}`}
    const gone=()=>{
      removed++
      label()
      void count()
      if(removed===entries.length)list.innerHTML='<li class="empty">還沒有我的最愛，在紀錄旁點星號加入</li>'
    }
    const page=()=>{
      const rows=entries.slice(shown,shown+favoritePage).map(entry=>favoriteRow(entry,gone))
      shown+=rows.length
      more.before(...rows)
      label()
      if(shown>=entries.length){watcher.disconnect();more.remove()}
    }
    list.append(more)
    page()
    if(more.isConnected)watcher.observe(more)
    stopWatching=()=>watcher.disconnect()
  }
  let showing=0
  const show=async(tab:string)=>{
    tabs.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.tab===tab)))
    stopWatching()
    report('')
    // A slower answer for a tab the player already left must not replace the newer one.
    const turn=++showing
    const known=await (await favorites()).list()
    if(turn!==showing)return
    let empty='還沒有完成的比賽'
    if(tab==='recent'){
      const records=loadHistory()
      if(records.length)return list.replaceChildren(...records.map(record=>row(when(record.savedAt),summary(record),
        [favoriteButton(record,known??[],report,count),action('重播',()=>replay(record,true)),
          redoButton(recordName(record),async()=>record,redo=>replay(record,true,redo)),exportButton(recordName(record),recordText(record))])))
    }else{
      if(known?.length)return showFavorites(known)
      empty=known?'還沒有我的最愛，在紀錄旁點星號加入':'我的最愛資料無法讀取'
    }
    list.innerHTML=`<li class="empty">${empty}</li>`
  }
  tabs.forEach(b=>{b.onclick=()=>void show(b.dataset.tab!)})
  void count()
  void show('recent')
  dialog.querySelector<HTMLButtonElement>('#loadRecord')!.onclick=()=>file.click()
  file.onchange=async()=>{
    const selected=file.files?.[0]
    file.value=''
    if(!selected)return
    try{
      const bytes=new Uint8Array(await selected.arrayBuffer())
      if(bytes[0]!==0x50 || bytes[1]!==0x4b)return replay(await checkRecord(parseRecord(JSON.parse(new TextDecoder().decode(bytes)))),false)
      // A .zip from 匯出 › 含實況語音: the race, plus the commentary handed to the dev server.
      const entries=await unzip(bytes,64<<20)
      const found=entries.find(e=>e.name==='record.json')
      if(!found)throw Error('壓縮檔裡沒有 record.json')
      const record=await checkRecord(parseRecord(JSON.parse(new TextDecoder().decode(found.data))))
      if(!entries.some(e=>e.name.startsWith('commentary/')))return replay(record,false)
      report('載入實況語音中…')
      try{await importCommentary(bytes)}
      catch(error){
        report(`實況語音無法載入：${(error as Error).message}　`)
        status.append(action('只重播數據',()=>replay(record,false)))
        return
      }
      dialog.close()
      start(record.config,false,record.look,true,{cast:true})
    }
    catch(error){report(error instanceof SyntaxError?'JSON 格式錯誤':(error as Error).message)}
  }
  dialog.querySelector<HTMLButtonElement>('#closeHistory')!.onclick=()=>dialog.close()
  dialog.onclose=()=>{stopWatching();dialog.remove()}
  main.append(dialog)
  dialog.showModal()
}
function carPickers(){
  const picker=main.querySelector('#skills')!
  picker.replaceChildren(...names.slice(0,carCount).map((name,i)=>{
    const label=document.createElement('div')
    label.innerHTML=`<span><em style="background:${colors[i]}"></em>${name}${i?'':' (你)'}</span>
      <select class="model" aria-label="${name}的車款">
        ${modelIds.map(key=>`<option value="${key}">${models[key].name}</option>`).join('')}
      </select>
      <select class="ability" aria-label="${name}的技能">
        <option value="">無技能</option><option value="warp">亞空間跳躍</option><option value="dash">暴走衝鋒</option>
      </select>`
    const [model,select]=label.querySelectorAll('select')
    model.value=carModels[i]
    model.onchange=()=>{
      carModels[i]=modelIds[model.selectedIndex]
      updateGrid()
    }
    select.value=skills[i]??''
    select.onchange=()=>{skills[i]=choices[select.selectedIndex]}
    return label
  }))
}
function updateGrid(){
  applyPaint(0,playerLook(carModels[0]))
  // Only skins of this model are offered; the picker hides while the model has none.
  const choices=skinsFor(carModels[0]),worn=playerSkin(carModels[0])
  const pick=main.querySelector<HTMLElement>('.skinPick')!,select=pick.querySelector('select')!
  pick.hidden=!choices.length
  select.replaceChildren(new Option('不套造型（塗裝）',''),...choices.map(skin=>new Option(skin.name,skin.id)))
  select.value=worn??''
  const paintLabel=worn===undefined?`幫${names[0]}換塗裝`:`調整${findSkin(worn)!.name}配色`
  const paint=main.querySelector<HTMLButtonElement>('#paint')!
  paint.title=paintLabel
  paint.querySelector('span')!.textContent=paintLabel
  const marker=main.querySelector<HTMLElement>('#skills em')
  if(marker)marker.style.background=colors[0]
  race.cars.forEach(c=>{c.model=carModels[c.id]})
  main.querySelector('#team')!.innerHTML=`<small>比賽設定</small>${carCount} 台 · ${lapCount} 圈`
  const spec=models[carModels[0]]
  main.querySelector('#modelName')!.innerHTML=`<em style="background:${colors[0]}"></em><strong>${names[0]}</strong><small>${spec.name}</small>`
  const stat=(label:string,value:number,ratio:number)=>`<div class="stat"><small>${label}</small><span class="bar"><span style="width:${Math.round(ratio*100)}%"></span></span><span class="value">${value.toFixed(1)}</span></div>`
  main.querySelector('#modelStats')!.innerHTML=stat('極速',spec.top*3.6,spec.top/fastest)+stat('彎速',spec.turn*3.6,spec.turn/grippiest)
  const num=(label:string,value:string)=>`<div><small>${label}</small><span class="value">${value}</span></div>`
  main.querySelector('#modelNums')!.innerHTML=num('極速',(spec.top*3.6).toFixed(1))+num('彎速',(spec.turn*3.6).toFixed(1))+
    num('變道損失',spec.lanePenalty*100+'%')+num('側擦損失',spec.sideLoss*100+'%')
  main.querySelector('#modelMore')!.innerHTML=`<small>速度單位 km/h</small>
    <small>變道損失 ${spec.lanePenalty*100}% · 側擦損失 ${spec.sideLoss*100}%</small>
    <small>馬力 ${spec.power} · 重量 ${spec.mass}${carModels[0]==='duck'?'（洩氣時降至 '+spec.mass*.7+'）· 氣飽飽：滿氣動力 +3%，85% 時 +2%，70% 時 +1%，55% 以下無加成且不能發動技能。暴走衝鋒每秒回充 '+duckDashRegen+' 點，衝刺不額外耗胎':''}${spec.awd?' · 四驅：不甩尾、不打滑':''}</small>`
  main.querySelectorAll('#gridSize button').forEach((button,i)=>{
    button.setAttribute('aria-pressed',String(i+1===carCount))
  })
}
function switchModel(step:number){
  carModels[0]=modelIds[(modelIds.indexOf(carModels[0])+step+modelIds.length)%modelIds.length]
  carPickers()
  updateGrid()
}
// Keep the pack in view while each driver changes pace within its own lane.
let cruiseTime=0
const phases=Array.from({length:maxCars},()=>Math.random()*2*Math.PI)
function cruise(dt:number){
  cruiseTime+=Math.min(dt,.1)
  race.tick=Math.floor(cruiseTime*hz)
  for(const c of race.cars){
    const rate=.65+.09*c.id
    const phase=cruiseTime*rate+phases[c.id]
    c.d=straight+18*cruiseTime+4*Math.sin(phase)
    c.v=18+4*rate*Math.cos(phase)
    c.vx=.24*Math.cos(phase*.8)
    c.x=c.aim+.3/rate*Math.sin(phase*.8)
  }
}
function garage(){
  broadcast?.stop()
  broadcast=undefined
  use(newest)
  enterGarage()
  race=new Race(solo(0,0))
  cruise(0)
  active=false
  mode=id=0
  zoom=1
  main.innerHTML=`<div class="garage">
  <div class="topbar">
    <header class="brand"><i aria-hidden="true"></i><span class="title">AUTO CRASH</span><small>全自動肇事</small></header>
    <div class="menu">
      <button id="menuButton" aria-label="選單" aria-expanded="false" aria-controls="menuList">${ui.menu}</button>
      <div id="menuList" hidden>
        <button id="preview">${ui.camera}預覽鏡頭</button>
        <button id="records" aria-haspopup="dialog">${ui.clock}比賽紀錄</button>
        <button id="casterOpen" aria-haspopup="dialog">${ui.mic}實況轉播設定</button>
        <div class="broadcast"><small>實況轉播</small><button id="casterToggle" aria-pressed="false" aria-label="實況轉播開關">關</button></div>
        <div class="themes" role="group" aria-label="介面風格"><small>介面風格</small>
          ${themes.map(t=>`<button data-pick="${t.id}" aria-pressed="${t.id===theme}">${t.name}</button>`).join('')}
        </div>
      </div>
    </div>
  </div>
  <div class="dock">
    <div class="dockRow">
      <div id="carCard">
        <div class="carHead"><button aria-label="上一款車">${ui.prev}</button><div id="modelName" aria-live="polite"></div><button aria-label="下一款車">${ui.next}</button></div>
        <div id="modelStats"></div>
        <div id="modelNums"></div>
        <label class="skinPick" hidden>造型<select id="skin"></select></label>
        <details><summary>詳細數據</summary><div id="modelMore"></div></details>
        <button id="paint" aria-haspopup="dialog" title="幫${names[0]}換塗裝">${ui.brush}<span>幫${names[0]}換塗裝</span></button>
      </div>
      <div class="trackChip">${ui.pin}<span><small>賽道</small>${trackName}<span class="value">${Math.round(length)} m</span></span></div>
    </div>
    <section class="tray"><div class="label"><strong>選擇一個零件</strong><button id="refresh">${ui.refresh}免費刷新</button></div>
    <div class="cards"></div>
    <div class="actions"><button id="team" aria-haspopup="dialog"></button>
    <button class="go" disabled>開始比賽${ui.go}</button></div></section>
  </div></div>
  <dialog aria-labelledby="teamTitle">
  <strong id="teamTitle">比賽設定</strong>
  <div id="gridSize" role="group" aria-label="參賽總車數（含玩家）">
    <small>參賽車數（含你）</small>
    ${Array.from({length:maxCars},(_,i)=>`<button>${i+1}</button>`).join('')}
  </div>
  <label class="lapSetting">比賽圈數
    <span><input id="lapCount" type="text" inputmode="numeric" maxlength="3" aria-label="比賽圈數"> 圈</span>
  </label>
  <button id="shuffleCars" title="隨機分配每台車的車款與技能">${ui.refresh}隨機車款與技能</button>
  <div class="columns"><small>車輛</small><small>型號</small><small>奇蹟技能</small></div>
  <div id="skills" role="group" aria-label="各車款與技能"></div>
  <button id="done" class="go">完成</button></dialog>
  <dialog class="notice" aria-labelledby="noticeText"><strong id="noticeText"></strong>
  <button class="go">好啦</button></dialog>`
  const go=main.querySelector<HTMLButtonElement>('.actions .go')!
  main.querySelector<HTMLButtonElement>('#paint')!.onclick=()=>editPaint(carModels[0],updateGrid)
  main.querySelector<HTMLSelectElement>('#skin')!.onchange=e=>{
    const value=(e.target as HTMLSelectElement).value
    setPlayerSkin(carModels[0],value||undefined)
    updateGrid()
  }
  const dialog=main.querySelector('dialog')!
  const noticeBox=main.querySelector<HTMLDialogElement>('dialog.notice')!
  noticeBox.querySelector('button')!.onclick=()=>noticeBox.close()
  const notice=(text:string)=>{
    noticeBox.querySelector('#noticeText')!.textContent=text
    noticeBox.showModal()
  }
  const picker=dialog.querySelector<HTMLInputElement>('#lapCount')!
  const showLaps=()=>{picker.value=String(lapCount)}
  showLaps()
  picker.oninput=()=>{picker.value=picker.value.replace(/\D/g,'')}
  picker.onchange=()=>{
    const laps=Number(picker.value)
    if(laps>maxLaps)notice('跑到過勞?')
    else if(laps>=1)lapCount=laps
    showLaps()
    updateGrid()
  }
  main.querySelector<HTMLButtonElement>('#records')!.onclick=()=>{
    closeMenu()
    historyDialog()
  }
  main.querySelector<HTMLButtonElement>('#menuButton')!.onclick=()=>toggleMenu()
  casterMenu()
  main.querySelector<HTMLButtonElement>('#casterOpen')!.onclick=()=>{
    closeMenu()
    casterDialog()
  }
  main.querySelectorAll<HTMLButtonElement>('.themes button').forEach(button=>{
    button.onclick=()=>{
      setTheme(button.dataset.pick as Theme)
      main.querySelectorAll('.themes button').forEach(b=>b.setAttribute('aria-pressed',String(b===button)))
    }
  })
  main.querySelector<HTMLButtonElement>('#team')!.onclick=()=>dialog.showModal()
  main.querySelector<HTMLButtonElement>('#done')!.onclick=()=>dialog.close()
  main.querySelector<HTMLButtonElement>('#shuffleCars')!.onclick=()=>{
    const any=<T,>(list:readonly T[])=>list[Math.floor(Math.random()*list.length)]
    for(let i=0;i<carCount;i++){
      carModels[i]=any(modelIds)
      skills[i]=any(choices)
    }
    carPickers()
    updateGrid()
  }
  main.querySelectorAll<HTMLButtonElement>('#gridSize button').forEach((button,i)=>{
    button.onclick=()=>{
      carCount=i+1
      carPickers()
      updateGrid()
    }
  })
  main.querySelectorAll<HTMLButtonElement>('.carHead button').forEach((button,i)=>{
    button.onclick=()=>switchModel(i?1:-1)
  })
  switchModel(0)
  const cards=main.querySelector('.cards')!
  function refresh(){
    go.disabled=true
    const raceSeed=seed()
    cards.replaceChildren(...draw(seed()).map(index=>{
      const p=rollPart(index,equipmentSeed(raceSeed,0)),button=document.createElement('button')
      button.dataset.grade=String(p.grade)
      button.innerHTML=`<svg viewBox="0 0 40 40"><path d="${icons[index]}"/></svg><span><b>${p.quality}</b> ${p.name}<small>${p.effect}</small></span>`
      button.onclick=()=>{
        cards.querySelector('.selected')?.classList.remove('selected')
        button.classList.add('selected')
        go.disabled=false
        go.onclick=()=>start(configured(raceSeed,index))
      }
      return button
    }))
  }
  main.querySelector<HTMLButtonElement>('#refresh')!.onclick=refresh
  main.querySelector('#records')!.after(soundButton)
  main.querySelector<HTMLButtonElement>('#preview')!.onclick=()=>{
    closeMenu()
    change(1)
  }
  refresh()
}
// Every race runs on the simulator of its own ruleset, so a replay matches the race it records.
// look is the player's car as a replayed record shows it; new races use the current look.
let starting=false
// cast plays the race's cached commentary even with the switch off: a loaded pack brought its own.
// redo makes that commentary again before the race, also with the switch off.
type Cast={cast?:boolean,redo?:Redo}
async function start(config:RaceConfig,save=true,look?:Paint,replay=false,cast:Cast={}){
  // A second click while the first is still loading or finding a caster would start two races.
  if(starting)return
  starting=true
  try{await begin(config,save,look,replay,cast)}finally{starting=false}
}
async function begin(config:RaceConfig,save:boolean,look:Paint|undefined,replay:boolean,{cast=false,redo}:Cast){
  const sim=await simulator(config.version)
  broadcast?.stop()
  const forced=cast || !!redo
  if((casterSettings().on || forced) && casterStatus===undefined)casterStatus=await fetchStatus()
  broadcast=casterReady() || forced && casterStatus?await findCaster(sim,config,redo):undefined
  use(sim)
  closePreview()
  saving=save
  replaying=replay
  line=replay?timeline(sim,config,names):undefined
  if(pausedAt!==undefined)holdSound(false)
  pausedAt=undefined
  current=structuredClone(config)
  race=new sim.Race(structuredClone(config))
  currentLook=look?.model===config.cars[0].model?look:playerLook(config.cars[0].model)
  applyPaint(0,currentLook)
  active=snap=true
  mode=1
  // With an opening the cars wait on the grid until it is spoken; the last 3 s are the countdown.
  last=performance.now()+(broadcast?.lead??3)*1000
  beginSound()
  main.innerHTML=`<aside></aside><footer></footer><div id="countdown"></div>${broadcast?'<p id="caption" aria-live="polite" hidden></p>':''}
    <div id="paused" hidden>暫停中</div>${line?scrubBar(line,-(broadcast?.lead??3)):''}
    <div class="raceTools">${replay?'<button id="pauseRace" aria-pressed="false">暫停　[空白鍵]</button>':''}<button id="abortRace">中斷比賽</button>
    <details id="debug"><summary>Debug　[D]</summary>
      <label><input type="checkbox" id="hitboxes"> 顯示碰撞框</label>
      <table><thead><tr><th>車輛 / 零件</th><th>速度<br>km/h</th><th>目標<br>km/h</th>
      <th>加速度<br>m/s²</th><th>累積<br>m</th><th>橫移 m<br>內− 外+</th><th>實際<br>重量</th><th>碰撞框 m<br>寬 × 長</th><th>碰撞</th><th>胎量</th><th>抓地力<br>倍率</th><th>抓地力<br>使用率</th></tr></thead><tbody></tbody></table>
    </details></div>`
  main.querySelector<HTMLButtonElement>('#pauseRace')?.addEventListener('click',togglePause)
  wireScrub()
  main.querySelector<HTMLButtonElement>('#abortRace')!.onclick=()=>{
    if(pausedAt!==undefined)togglePause()
    stopRaceSound()
    broadcast?.stop()
    closePreview()
    garage()
  }
  main.querySelector('details')!.ontoggle=telemetry
  hud()
}
function togglePause(){
  if(!active || !replaying || race.done)return
  const now=performance.now()
  if(pausedAt===undefined)pausedAt=now
  else{
    last+=now-pausedAt
    pausedAt=undefined
  }
  const paused=pausedAt!==undefined
  holdSound(paused)
  main.querySelector('#paused')?.toggleAttribute('hidden',!paused)
  const button=main.querySelector<HTMLButtonElement>('#pauseRace')
  if(button){
    button.textContent=paused?'繼續　[空白鍵]':'暫停　[空白鍵]'
    button.setAttribute('aria-pressed',String(paused))
  }
}
// Seconds since GO on the race clock; negative on the grid.
const raceSeconds=()=>((pausedAt??performance.now())-last)/1000
const kindNames={crash:'碰撞',pass:'超車',skill:'技能'}
// Lap starts and highlights sit over the slider where its thumb would be at that time.
function scrubBar(line:Timeline,start:number){
  const at=(t:number)=>((t-start)/(line.duration-start)).toFixed(4)
  const laps=line.laps.map(({lap,t})=>{
    const last=lap===current!.laps
    return `<i class="lap${last?' final':''}" style="--at:${at(t)}" title="${last?'最後一圈':`第 ${lap} 圈`} · ${timeLabel(t)}"></i>`
  }).join('')
  const marks=line.moments.map(m=>{
    const label=`${timeLabel(m.t)} ${kindNames[m.kind]}：${m.lines.join('、')}`
    return `<button class="mark ${m.kind}" style="--at:${at(m.t)}" data-t="${m.t}" title="${label}" aria-label="跳到 ${label}"></button>`
  }).join('')
  return `<div id="scrub" role="group" aria-label="重播進度">
    <span class="now">${timeLabel(start)}</span>
    <div class="rail"><div class="marks"><i class="lap go" style="--at:${at(0)}" title="GO"></i>${laps}${marks}</div>
      <input type="range" min="${start}" max="${line.duration}" step="0.1" value="${start}" aria-label="重播時間" title="拖曳跳轉 · ← → 前後 5 秒"></div>
    <span class="total">${timeLabel(line.duration)}</span></div>`
}
// Dragging pauses the replay and lets it play on afterwards if it was playing.
function wireScrub(){
  const bar=main.querySelector<HTMLElement>('#scrub')
  if(!bar)return
  const range=bar.querySelector('input')!
  let resume=false
  range.addEventListener('pointerdown',()=>{bar.classList.add('held')})
  range.addEventListener('input',()=>{
    if(pausedAt===undefined){
      togglePause()
      resume=true
    }
    seek(Number(range.value))
  })
  range.addEventListener('change',()=>{
    bar.classList.remove('held')
    if(resume && pausedAt!==undefined)togglePause()
    resume=false
  })
  // A highlight starts a moment early, so the lead-up is seen.
  bar.querySelectorAll<HTMLButtonElement>('.mark').forEach(mark=>mark.onclick=()=>seek(Number(mark.dataset.t)-1.5))
}
// A press on the slider that never moves it fires no change, so letting go anywhere ends the hold.
window.addEventListener('pointerup',()=>main.querySelector('#scrub')?.classList.remove('held'))
function updateScrub(seconds:number){
  const bar=main.querySelector<HTMLElement>('#scrub')
  if(!bar)return
  const range=bar.querySelector('input')!
  if(!bar.classList.contains('held'))range.value=String(seconds)
  const shown=Number(range.value),min=Number(range.min),max=Number(range.max)
  bar.style.setProperty('--p',String((shown-min)/(max-min)))
  const now=bar.querySelector('.now')!,text=timeLabel(shown)
  if(now.textContent!==text)now.textContent=text
}
// Jumps the replay to seconds since GO. Going back runs the race again from the start: the same
// config on the same ruleset always runs the same way, and a whole race takes a few dozen ms.
function seek(seconds:number){
  if(!active || !replaying || !line || race.done)return
  seconds=Math.max(-(broadcast?.lead??3),Math.min((line.ticks-1)/hz,seconds))
  const target=Math.max(0,Math.floor(seconds*hz))
  if(target<race.tick)race=new rules.Race(structuredClone(current!))
  while(!race.done && race.tick<target)race.step()
  last=(pausedAt??performance.now())-seconds*1000
  snap=true
  seekSound(Math.min(4,Math.max(0,Math.ceil(-seconds))))
  broadcast?.seek(seconds)
  if(seconds<.65 && !main.querySelector('#countdown'))main.querySelector('footer')!.insertAdjacentHTML('afterend','<div id="countdown"></div>')
  standings()
  updateScrub(seconds)
}
function skillStatus(c:Race['cars'][number]){
  const finished=isFinite(c.time)
  if(!c.warp && !c.dash)return finished?'':'<small class="skill empty">無技能</small>'
  const name=c.dash?'暴走衝鋒':'亞空間跳躍'
  function meter(state:string,ratio?:number){
    const bar=ratio===undefined?'':`<progress aria-label="${name}進度" max="1" value="${ratio}"></progress>`
    return `<small class="skill${c.dash?' dash':''}"><span>${name}</span><span>${state}</span>${bar}</small>`
  }
  if(!finished && !c.dashLeft && !c.charge && rules.skillLocked(c,race))return meter('嚴重漏氣 · 技能停用')
  const seconds=(s:number)=>(Math.ceil(s*10)/10).toFixed(1)+' 秒'
  if(c.dash){
    if(finished)return meter(`發動 ${c.dashCount} 次`)
    if(c.dashLeft)return meter('衝刺 '+seconds(c.dashLeft/hz),c.dashLeft/race.dashDuration)
    const remaining=rules.dashRules.cap-c.energy
    if(remaining<1e-8)return meter('就緒 · 等直線',1)
    const fraction=c.energy/rules.dashRules.cap
    return meter(`${Math.floor(fraction*100)}% · 約 ${seconds(remaining/c.dashRegen)}`,fraction)
  }
  if(race.laps===1)return meter('單圈不觸發')
  if(race.cars.length===1)return meter('單車不觸發')
  if(finished)return meter(`已用 ${c.warpUses}/${rules.warpLimit(race.laps)} · 成功 ${c.jumpCount} 次`)
  if(c.charge)return meter(`蓄力 ${seconds(c.charge/hz)} · 撞 ${c.warpHits}/${rules.warpHitLimit}`,1-c.charge/rules.chargeTicks)
  if(c.jumpCount && race.tick-c.jumpTick<2*hz)return meter(`跳躍 ${c.jumpSeconds} 秒 · ${Math.round(c.exitD-c.entryD)} m`)
  const interrupted=c.warpHits>=rules.warpHitLimit?'打斷 · ':''
  if(c.nextWarpLap>race.laps)return meter(interrupted+'本場已用完')
  const distance=(c.nextWarpLap-1)*rules.length-c.d
  if(distance<=0)return meter('就緒 · 等落後',1)
  const interval=(c.nextWarpLap===2?1:rules.warpInterval)*rules.length
  return meter(`${interrupted}第 ${c.nextWarpLap} 圈 · ${Math.ceil(distance)} m`,1-distance/interval)
}
function board(results=false){
  return race.order.map((c,i)=>`<div class="row"><b>${i+1}</b><em style="background:${colors[c.id]}"></em>${names[c.id]}${c.id?'':' (你)'}${c.draft>.01?'<span class="accelerate" title="尾流加速">»</span>':''}<small>${isFinite(c.time)?c.time.toFixed(3)+' s':c.spin?'打轉':race.tick-c.wallTick<42?'撞牆':c.skidding?'打滑':c.earlyBrake?'提前煞車':c.drifting?'甩尾':c.curve?'抓地過彎':c.spec.equipment.name}</small></div>
    <div class="tire" style="--rubber:var(${c.tire>=80?'--good':c.tire>=50?'--warn':'--bad'})">
      胎量 ${Math.round(c.tire)}%<span><span style="width:${c.tire}%"></span></span>
    </div>${results?`<small data-grade="${c.spec.equipment.grade}"><b>${c.spec.equipment.quality}</b> ${c.spec.equipment.name} · ${c.spec.equipment.effect}</small>`:''}${skillStatus(c)}`).join('')
}
function telemetry(){
  const debug=main.querySelector('details')
  if(!debug?.open)return
  const order=race.order
  debug.querySelector('tbody')!.innerHTML=race.cars.map(c=>{
    const a=c.acceleration
    const part=c.spec.equipment
    const usage=c.capacity>0 && !isFinite(c.time)?c.demand/c.capacity:null
    const tags=liveStatus(c,race).map(t=>`<span class="${t.tone}">${t.text}</span>`).join('')
    return `<tr><th style="color:${colors[c.id]}">P${order.indexOf(c)+1} ${names[c.id]} · ${models[c.model].name}<small data-grade="${part.grade}"><b>${part.quality}</b> ${part.name}<br>${part.effect}</small></th>
      <td>${(c.v*3.6).toFixed(1)}</td><td>${(c.target*3.6).toFixed(1)}</td>
      <td class="${a<0?'brake':a>0?'accelerate':''}">${a>0?'+':''}${a.toFixed(1)}</td>
      <td>${c.d.toFixed(1)}</td><td>${c.x.toFixed(1)}</td><td>${rules.mass(c,race).toFixed(2)}</td><td>${c.box.width.toFixed(2)} × ${c.box.length.toFixed(2)}</td><td>${c.hits}</td>
      <td>${c.tire.toFixed(1)}%</td><td>${(100*rules.tireFactors(c.tire).grip).toFixed(1)}%</td>
      <td class="${usage!==null && usage>1?'brake':''}">${usage===null?'—':(usage*100).toFixed(1)+'%'}</td></tr>
      <tr class="statuses"><td colspan="12"><div class="tags">${tags}</div></td></tr>`
  }).join('')
}
function standings(){
  const {laps}=race
  const lap=Math.min(laps,1+Math.floor(race.cars[0].d/rules.length))
  const html=`<strong>第 ${lap} / ${laps} 圈</strong>${board()}`
  const panel=main.querySelector('aside')!
  panel.innerHTML=html
  telemetry()
}
const canvas=document.querySelector('canvas')!
const orbit={yaw:0,pitch:0}
function resetOrbit(){
  orbit.yaw=orbit.pitch=0
}
function hud(){
  canvas.classList.toggle('orbit',mode===1)
  if(active)standings()
  main.querySelector('footer')!.innerHTML=views.map((v,i)=>`<button class="${mode===i+1?'selected':''}">${i+1}　${v}</button>`).join('')+`<button>Tab　${names[id]}</button><small>${mode===2?'按 1 返回跟拍':'右鍵拖曳旋轉 · 滾輪縮放'}</small>`
  main.querySelector('footer')!.append(soundButton)
}
function toggleMenu(open?:boolean){
  const list=main.querySelector<HTMLElement>('#menuList'),button=main.querySelector('#menuButton')
  if(!list || !button)return false
  const show=open??list.hidden
  const changed=show===list.hidden
  list.hidden=!show
  button.setAttribute('aria-expanded',String(show))
  return changed
}
const closeMenu=()=>toggleMenu(false)
document.addEventListener('pointerdown',e=>{
  if(!(e.target instanceof Node) || !main.querySelector('.menu')?.contains(e.target))closeMenu()
})
function closePreview(){
  resetOrbit()
  canvas.classList.remove('orbit')
  main.querySelector('.preview')?.remove()
  main.querySelector('#records')?.after(soundButton)
  mode=id=0
  zoom=1
  snap=true
}
function change(key:number){
  if(!active && !mode){
    main.insertAdjacentHTML('beforeend','<div class="preview"><button id="back">‹ 返回選件　Esc</button><footer></footer></div>')
    main.querySelector<HTMLButtonElement>('#back')!.onclick=closePreview
  }
  if(key===3) id=(id+1)%race.cars.length
  else mode=key
  snap=true
  hud()
}
main.addEventListener('click',e=>{
  if(e.target!==soundButton && e.target instanceof HTMLButtonElement && e.target.closest('footer'))change([...main.querySelectorAll('footer button')].indexOf(e.target)+1)
})
window.addEventListener('keydown',e=>{
  if(main.querySelector('dialog[open]') || main.querySelector('.casterWait') || e.target instanceof HTMLSelectElement)return
  if(e.key==='Escape' && closeMenu())return
  if(race.done || e.ctrlKey || e.metaKey || e.altKey)return
  if(!active && !mode && (e.key==='ArrowUp'||e.key==='ArrowDown')){
    e.preventDefault()
    if(!e.repeat)switchModel(e.key==='ArrowUp'?-1:1)
    return
  }
  if(active && replaying && e.code==='Space'){
    e.preventDefault()
    if(!e.repeat)togglePause()
    return
  }
  // Also when the seek bar has focus, so its own tiny steps never run.
  if(active && replaying && (e.key==='ArrowLeft' || e.key==='ArrowRight')){
    e.preventDefault()
    seek(raceSeconds()+(e.key==='ArrowLeft'?-5:5))
    return
  }
  if(active && e.code==='KeyD' && !e.repeat){
    const debug=main.querySelector('details')!
    debug.open=!debug.open
    return
  }
  if(!active && e.key==='Escape')return closePreview()
  if(!['1','2','4','Tab'].includes(e.key) || (!mode && e.key==='Tab'))return
  e.preventDefault()
  if(!e.repeat)change(e.key==='Tab'?3:e.key==='4'?2:Number(e.key))
})
let drag:{id:number,x:number,y:number}|undefined
canvas.addEventListener('contextmenu',e=>{
  if(canvas.classList.contains('orbit'))e.preventDefault()
})
canvas.addEventListener('pointerdown',e=>{
  if(!e.isPrimary || (e.pointerType==='mouse'?e.button!==2:e.button!==0) || !canvas.classList.contains('orbit'))return
  canvas.classList.add("dragging")
  canvas.setPointerCapture(e.pointerId)
  drag={id:e.pointerId,x:e.clientX,y:e.clientY}
})
canvas.addEventListener('lostpointercapture',()=>{
  canvas.classList.remove('dragging')
  drag=undefined
})
canvas.addEventListener('pointermove',e=>{
  if(drag?.id!==e.pointerId || !canvas.classList.contains('orbit'))return
  orbit.yaw-=(e.clientX-drag.x)*.008
  orbit.pitch=Math.max(-.65,Math.min(1.1,orbit.pitch+(e.clientY-drag.y)*.006))
  drag.x=e.clientX
  drag.y=e.clientY
})
canvas.addEventListener('wheel',e=>{
  if(!mode || race.done)return
  e.preventDefault()
  if(mode===1)zoom=Math.min(4,Math.max(.7,zoom+Math.sign(e.deltaY)*.09))
},{passive:false})
let previous=0
function frame(now:number){
  if(renderEditor()){
    previous=now
    requestAnimationFrame(frame)
    return
  }
  let count=0
  if(!active && !race.done)cruise((now-previous)/1000)
  // A paused replay keeps drawing, so the camera still moves, but its clock stands still.
  const clock=pausedAt??now
  if(active){
    const tick=Math.floor((clock-last)*hz/1000)
    const old=race.tick
    while(!race.done && race.tick<tick)race.step()
    // 4 is the wait before the countdown (the opening): red lights, no number, no beep.
    count=Math.min(4,Math.max(0,Math.ceil((last-clock)/1000)))
    const banner=main.querySelector('#countdown')
    if(banner){
      if(clock>last+650)banner.remove()
      else banner.textContent=count>3?'':count?String(count):'GO!'
    }
    raceSound(race,id,mode===2,count)
    if(race.done){
      canvas.classList.remove('orbit')
      active=false
      const record=createRecord(current!,race,undefined,currentLook)
      const saved=saving && saveHistory(pushRecord(loadHistory(),record)),replayed=!saving
      main.innerHTML=`<section class="results"><strong>最終排名</strong>${board(true)}
        <small class="seed">${record.config.cars.length} 台 · ${record.config.laps} 圈${replayed?' · 重播不存入最近紀錄':saved?' · 已存入比賽紀錄':' · 瀏覽器無法儲存，請匯出 JSON'}</small>
        <div class="resultActions"><button id="replay">重播此場</button><button id="exportRecord">匯出</button></div>
        <button class="go">重新開始</button></section>`
      const note=main.querySelector('.results .seed')!
      void favorites().then(store=>store.list()).then(known=>{
        main.querySelector('.resultActions')?.append(favoriteButton(record,known??[],message=>{note.textContent=message},undefined,true))
      })
      main.querySelector<HTMLButtonElement>('#replay')!.onclick=()=>start(record.config,!replayed,record.look,true)
      main.querySelector<HTMLButtonElement>('#exportRecord')!.onclick=()=>exportDialog(recordName(record),recordText(record))
      const caster=broadcast
      if(caster){
        const button=document.createElement('button')
        button.className='wide'
        button.textContent='下載轉播音軌'
        button.onclick=async()=>{
          button.disabled=true
          button.textContent='合併中…'
          try{
            const link=document.createElement('a')
            link.href=await caster.merge()
            link.download=`auto-crash-commentary-${caster.key}.mp3`
            link.click()
            button.textContent='下載轉播音軌'
          }catch(error){
            button.textContent='合併失敗：'+(error as Error).message
          }
          button.disabled=false
        }
        const redo=document.createElement('button')
        redo.className='wide'
        redo.textContent='重做實況'
        redo.onclick=()=>redoDialog(recordName(record),async()=>record,how=>start(record.config,!replayed,record.look,true,{redo:how}))
        main.querySelector('.resultActions')!.append(button,redo)
      }
      main.querySelector<HTMLButtonElement>('.results .go')!.onclick=garage
      main.querySelector('.results')!.append(soundButton)
    }else if(Math.floor(old/6)!==Math.floor(tick/6)){
      standings()
    }
  }
  // Commentary runs on seconds since GO: silent through the countdown, and it keeps going on the
  // results screen so the closing line is heard.
  if(active)updateScrub((clock-last)/1000)
  if(broadcast && (active || race.done)){
    const caption=main.querySelector<HTMLElement>('#caption'),text=broadcast.update((clock-last)/1000)
    if(caption && caption.textContent!==(text??'')){
      caption.textContent=text??''
      caption.hidden=!text
    }
  }
  render(race,mode,id,zoom,pausedAt===undefined?(now-previous)/1000:0,snap,orbit,count,active && !!main.querySelector('#hitboxes:checked'))
  snap=false
  previous=now
  requestAnimationFrame(frame)
}
garage()
requestAnimationFrame(frame)
