import {casterSharing} from './casterSharing'
import {helpHint} from '../ui/helpHint'
import {type RaceConfig} from '../game/race'
import {WaitText,readStory} from './waitText'
import {playAd} from './adBreak'
import {settings as casterSettings,saveSettings as saveCaster,fetchStatus,prepare,fetchProgress,hasCommentary,saveCard,pickedCard,pickedPartner,type Progress,type Broadcast,type Status,type Redo,type CardKit} from './broadcast'
import type {OwnCar} from './preview'
import {StaffRoom} from './staffRoom'
import {main,ui} from '../ui/chrome'
import {localServer} from '../ui/localServer'
import {names} from '../game/lineup'
import {cardEditor,face} from './casterEditor'

// What the dev server offers; null when there is none (static build), undefined before asking.
export let casterStatus:Status|null|undefined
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
export function askCaster(then:()=>void){
  if(casterStatus!==undefined)return then()
  void fetchStatus().then(status=>{
    casterStatus=status
    then()
  })
}
// Redraws the menu's on/off switch; the settings dialog switches commentary too.
let showCasterToggle=()=>{}
// The menu only switches commentary on and off; the caster and files live in their own dialog.
export function casterMenu(){
  const toggle=main.querySelector<HTMLButtonElement>('#casterToggle')
  if(!toggle)return
  toggle.parentElement!.querySelector('small')!.append(helpHint('等一下是真的會花錢烙人的'))
  // Without a server there is no caster, so the menu does not offer one.
  const offer=(yes:boolean)=>{
    toggle.parentElement!.style.display=main.querySelector<HTMLElement>('#casterOpen')!.style.display=yes?'':'none'
  }
  const show=()=>{
    if(casterStatus!==undefined)offer(!!casterStatus)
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
  else void localServer().then(here=>{if(casterStatus===undefined)offer(here)})
  main.querySelector('#menuButton')?.addEventListener('click',()=>askCaster(show))
}
// zh-TW reads 中文（台灣）; a code the browser does not know is shown as it is.
const languageLabel=(code:string)=>{
  try{return new Intl.DisplayNames(['zh-Hant-TW'],{type:'language'}).of(code)??code}catch{return code}
}
const voiceLabel=(v:{name:string,gender?:string})=>
  v.name.replace(/^Microsoft /,'')+(v.gender==='male'?'（男）':v.gender==='female'?'（女）':'')
const dubLabel=(name:string)=>({windows:'Windows 語音',voicestudio:'VoiceStudio'} as Record<string,string>)[name]??name
export function casterDialog(){
  const dialog=document.createElement('dialog')
  dialog.id='casterSettings'
  dialog.setAttribute('aria-labelledby','casterTitle')
  // A caster card: the caster's face and who they are on top, their kit as the card's stats, and
  // the files they come from behind ⓘ. The portrait is kept for a picture to be uploaded later.
  // The cards line up above to pick who calls the next new race, with ＋ last to make another.
  dialog.innerHTML=`<div class="head"><strong id="casterTitle">實況轉播 · 主播卡</strong>
      <span class="tools"><button id="casterRefresh" aria-label="重新查詢語音清單" title="重新查詢">${ui.refresh}</button></span></div>
    <div class="desk" role="group" aria-label="誰來轉播" hidden>
      <button class="seat" data-seat="caster"><span class="seatFace" aria-hidden="true"></span><span><small>主播<span> · 報賽況</span></small><b></b></span></button>
      <button class="swap" aria-label="主播和賽評對調" title="對調">⇄</button>
      <button class="seat" data-seat="partner"><span class="seatFace" aria-hidden="true"></span><span><small>賽評<span> · 負責吐槽</span></small><b></b></span></button>
    </div>
    <div class="deskHint" hidden><span></span><button class="alone">不找賽評</button></div>
    <div class="cardPicker" role="group" aria-label="選擇主播卡" hidden></div>
    <p class="sameVoice" hidden>兩位用的是同一個聲音，聽起來會分不出是誰。請幫其中一位換聲音。</p>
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
    <div class="casterSharing"></div>
    <small class="cardNote">已經有實況的比賽，重播時一律是當初報的主播；換人只影響新比賽和「重做實況」。</small>
    <button id="closeCaster" class="go">關閉</button>`
  const pick=dialog.querySelector<HTMLSelectElement>('#casterAgent')!
  const dub=dialog.querySelector<HTMLSelectElement>('#casterDub')!
  const voice=dialog.querySelector<HTMLSelectElement>('#casterVoice')!
  const picker=dialog.querySelector<HTMLElement>('.cardPicker')!
  // The seat the cards below fill, and whose card is shown.
  let seat:'caster'|'partner'='caster'
  const card=()=>seat==='caster'?pickedCard(casterStatus):pickedPartner(casterStatus)
  // Seats a card. One that already has the other seat trades places; the caster's is never left empty.
  const sit=(id:string,at=seat)=>{
    const value={...casterSettings(),caster:pickedCard(casterStatus)?.id??null,partner:pickedPartner(casterStatus)?.id??null}
    const other=at==='caster'?'partner':'caster'
    if(value[other]===id){
      if(at==='partner' && !value.partner)return
      value[other]=value[at]
    }
    value[at]=id
    saveCaster(value)
    show()
    showCasterToggle()
  }
  const pickedDub=()=>casterStatus?.dubs.find(d=>d.name===card()?.dub)
  const simplify=dialog.querySelector<HTMLButtonElement>('#casterSimplify')!
  simplify.after(helpHint('送給生成模型唸的台詞先轉成簡體，給唸繁體常唸錯的模型用；字幕不變'))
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
  const refreshSharing=casterSharing(dialog,()=>casterStatus,card,made=>{
    casterStatus?.cards.push(made)
    // Pin the current selection even if the new folder sorts before it on reload.
    saveCaster(casterStatus?.cards.length===1?{on:false,caster:null,partner:null}:{...casterSettings(),caster:pickedCard(casterStatus)?.id??null})
    show()
    showCasterToggle()
  })
  const show=()=>{
    refreshSharing()
    const value=casterSettings(),status=casterStatus,current=card()
    const cards=status?.cards??[]
    picker.hidden=!status
    const caster=pickedCard(status),partner=pickedPartner(status)
    desk.hidden=deskHint.hidden=!caster
    for(const [at,sitting] of [['caster',caster],['partner',partner]] as const){
      const button=desk.querySelector<HTMLButtonElement>(`[data-seat=${at}]`)!,place=button.querySelector<HTMLElement>('.seatFace')!
      button.setAttribute('aria-pressed',String(seat===at))
      button.classList.toggle('empty',!sitting)
      if(sitting)face(place,sitting.avatar,sitting.framing,false)
      else place.textContent='＋'
      button.querySelector('b')!.textContent=sitting?sitting.name||sitting.id:'不找'
    }
    swap.disabled=!partner
    alone.hidden=seat==='caster' || !partner
    deskHint.querySelector('span')!.textContent=seat==='caster'?'選誰當主播':'選誰當賽評（不找就是單人轉播）'
    dialog.querySelector<HTMLElement>('.sameVoice')!.hidden=!partner || caster?.dub!==partner.dub || caster.voice!==partner.voice
    dialog.querySelector<HTMLElement>('.casterCard')!.hidden=seat==='partner' && !partner
    const add=document.createElement('button')
    add.className='miniCard add'
    add.innerHTML='<span class="miniPortrait" aria-hidden="true">＋</span><b>新增</b>'
    add.title='新增主播卡'
    add.onclick=()=>cardEditor(casterStatus,null,card(),made=>{
      casterStatus?.cards.push(made)
      sit(made.id)
    })
    picker.replaceChildren(...cards.map(c=>{
      const button=document.createElement('button')
      button.className='miniCard'
      button.setAttribute('aria-pressed',String(c.id===current?.id))
      const role=c.id===pickedCard(status)?.id?'主播':c.id===partner?.id?'賽評':''
      button.innerHTML=`<span class="miniPortrait" aria-hidden="true"></span><b></b>${role?`<span class="role${role==='賽評'?' side':''}">${role}</span>`:''}`
      // The only caster cannot leave their seat for the empty one.
      button.disabled=seat==='partner' && !partner && role==='主播'
      face(button.querySelector('.miniPortrait')!,c.avatar,c.framing,false)
      button.querySelector('b')!.textContent=c.name||c.id
      button.onclick=()=>sit(c.id)
      return button
    }),add)
    const edit=dialog.querySelector<HTMLButtonElement>('.editCard')!
    edit.hidden=!current
    edit.onclick=()=>current && cardEditor(casterStatus,current,current,saved=>{
      if(casterStatus)casterStatus.cards=casterStatus.cards.map(c=>c.id===saved.id?saved:c)
      show()
    },gone=>{
      try{localStorage.removeItem('auto-crash.publication.caster:'+gone)}catch{ /* Local storage unavailable. */ }
      if(casterStatus)casterStatus.cards=casterStatus.cards.filter(c=>c.id!==gone)
      // The partner moves up when the caster is the one who went.
      const value=casterSettings()
      saveCaster({...value,...value.partner===gone && {partner:null},...seat==='caster' && {caster:pickedPartner(casterStatus)?.id??casterStatus?.cards[0]?.id??null,partner:null}})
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
  const desk=dialog.querySelector<HTMLElement>('.desk')!,deskHint=dialog.querySelector<HTMLElement>('.deskHint')!
  const swap=desk.querySelector<HTMLButtonElement>('.swap')!,alone=deskHint.querySelector<HTMLButtonElement>('.alone')!
  desk.querySelectorAll<HTMLButtonElement>('.seat').forEach(button=>button.onclick=()=>{
    seat=button.dataset.seat as typeof seat
    show()
  })
  swap.onclick=()=>{
    const partner=pickedPartner(casterStatus)
    if(partner)sit(partner.id,'caster')
  }
  alone.onclick=()=>{
    saveCaster({...casterSettings(),partner:null})
    show()
  }
  pick.onchange=()=>void change({agent:pick.value})
  // Another dub starts with its first voice, so the card always names the voice it uses.
  dub.onchange=()=>void change({dub:dub.value,voice:casterStatus?.dubs.find(d=>d.name===dub.value)?.voices?.[0]?.id??null,simplify:false})
  simplify.onclick=()=>void change({simplify:!simplifyOn()})
  voice.onchange=()=>void change({voice:voice.value})
  // The server looked the voices up when it started; this asks it to look again (a new VoiceStudio
  // voice or model, a newly installed Windows voice, a VoiceStudio started later).
  const refresh=dialog.querySelector<HTMLButtonElement>('#casterRefresh')!
  refresh.after(helpHint('語音清單在伺服器啟動時就查好了；在 VoiceStudio 新增聲音、換模型，或裝了新的 Windows 語音後，按這裡重新查詢'))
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
// Every story file in the folder, so adding one is all it takes.
const stories=Object.values(import.meta.glob<string>('./stories/*.txt',{query:'?raw',import:'default',eager:true})).map(readStory)
// Covers the garage with a marquee while the commentary is written and voiced, with the staff
// chatting on a mic they forgot was live. "不等主播" or any failure starts the race without commentary.
// redo makes the race's cached commentary again first; if that fails, the old one is kept.
// made: the race was called before, so nothing is put on: it starts as soon as the voices are loaded.
function findCaster(sim:Parameters<typeof prepare>[0],config:RaceConfig,made:boolean,redo?:Redo,own?:OwnCar){
  return new Promise<Broadcast|undefined>(resolve=>{
    const controller=new AbortController()
    const wait=document.createElement('div')
    wait.className='casterWait'
    wait.setAttribute('role','status')
    wait.innerHTML=`<div class="marquee"><span></span></div><p class="staffCaption" hidden></p>
      <div class="waitActions"><button id="quietStaff">跳過閒聊</button><button id="skipCaster">不等主播</button></div>`
    wait.hidden=made
    main.append(wait)
    const line=wait.querySelector<HTMLElement>('.staffCaption')!
    const caption=(text:string)=>{
      line.textContent=text
      line.hidden=!text
    }
    let done=false,room:StaffRoom|undefined
    // A long race takes minutes to voice: the marquee says how far it has got.
    const marqueeText=wait.querySelector('.marquee span')!
    const text=new WaitText(pickedCard(casterStatus)?.name??'',stories,pickedPartner(casterStatus)?.name)
    let now:Progress={phase:null},failed=false
    const show=()=>{
      marqueeText.textContent=text.show(now.phase==='voice'?now:undefined)
    }
    show()
    const watch=setInterval(()=>void fetchProgress(config).then(latest=>{
      if(done || failed || !latest?.phase)return
      now=latest
      show()
    }),2000)
    // A new line each time the last has scrolled past; one that stands still is changed by the clock.
    // Between two stories comes a commercial, unless the player wants less motion.
    const calm=matchMedia('(prefers-reduced-motion:reduce)').matches
    let ad:ReturnType<typeof playAd>|undefined
    // Started afresh: setting its time back would count as having scrolled past.
    const rewind=()=>marqueeText.getAnimations().forEach(a=>{
      a.cancel()
      a.play()
    })
    // Set once the caster is ready: what is on, a story or a commercial, is then the last.
    let lastEnds:(()=>void)|undefined
    const nextLine=()=>{
      if(failed || ad)return
      text.next()
      if(text.between && lastEnds)return lastEnds()
      if(text.between && !calm){
        text.adBreak()
        const playing=ad=playAd(wait)
        rewind()
        void playing.done.then(()=>{
          ad=undefined
          if(done || failed)return
          if(lastEnds)return lastEnds()
          text.next()
          show()
          rewind()
        })
      }
      show()
    }
    marqueeText.addEventListener('animationiteration',nextLine)
    const still=calm?setInterval(nextLine,6000):undefined
    const finish=(value?:Broadcast)=>{
      if(done)return
      done=true
      clearInterval(watch)
      clearInterval(still)
      ad?.stop()
      room?.stop()
      wait.remove()
      resolve(value)
    }
    const quiet=wait.querySelector<HTMLButtonElement>('#quietStaff')!
    quiet.onclick=()=>{
      room?.quiet()
      quiet.disabled=true
    }
    const skip=wait.querySelector<HTMLButtonElement>('#skipCaster')!
    skip.onclick=()=>{
      controller.abort()
      finish()
    }
    void StaffRoom.open().then(opened=>{
      if(done || made || !opened)return
      room=opened
      if(quiet.disabled)room.quiet()
      else room.talk(caption)
    })
    prepare(sim,config,names,pickedCard(casterStatus)?.id??'none',pickedPartner(casterStatus)?.id??null,controller.signal,redo,own).then(async broadcast=>{
      if(done)return
      if(!made){
        now={phase:null}
        show()
        skip.textContent='直接開賽'
        skip.onclick=()=>finish(broadcast)
        await new Promise<void>(resolve=>{lastEnds=resolve})
        if(done)return
      }
      quiet.disabled=true
      // Someone notices the mic is live; the race starts once they are cut off.
      await room?.caught()
      finish(broadcast)
    },async error=>{
      if(done)return
      console.warn('Commentary',error)
      quiet.disabled=true
      const sorry=room?.sorry()
      failed=true
      wait.hidden=false
      ad?.stop()
      marqueeText.textContent=text.fail(!!redo)
      caption(sorry?.text??'')
      const {message}=error as Error,agent=pickedCard(casterStatus)?.agent
      // Only a failure of the agent's own program may be about its quota.
      const quota=agent && message.startsWith(agent)?'也可能是 LLM 的使用額度已用完。':''
      const hint=helpHint(`${redo?'重做實況失敗，原本的實況已保留':'實況生成失敗'}，這場改為無轉播。原因：${message}${/[。！？]$/.test(message)?'':'。'}${quota}`)
      hint.classList.add('reason')
      wait.querySelector('.marquee')!.after(hint)
      await (sorry?.done??new Promise(resolve=>setTimeout(resolve,1800)))
      // Still reading why: start once the pointer or focus leaves the "?".
      while(!done && hint.matches(':hover,:focus'))await new Promise(resolve=>setTimeout(resolve,200))
      finish()
    })
  })
}
export async function prepareCast(sim:Parameters<typeof prepare>[0],config:RaceConfig,forced:boolean,redo?:Redo,own?:OwnCar){
  if((casterSettings().on || forced) && casterStatus===undefined)casterStatus=await fetchStatus()
  if(casterReady() || forced && casterStatus)return findCaster(sim,config,!redo && await hasCommentary(config)===true,redo,own)
}
