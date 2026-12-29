import {Race,solo,laps as raceLaps,maxLaps} from '../game/race'
import {dragSeats} from './dragSeat'
import {chaosConfig,chaosTracks,changedTuning,fullTuning} from '../game/chaos'
import {rollPart} from '../game/vehicles'
import {modelIds} from '../game/modelIds'
import {cityIds,cityTracks,type TrackId} from '../game/cityTracks'
import {currentTrack} from '../game/track'
import {html,maxName,names as stockNames} from '../game/names'
import {inSeatColor,readLook,type Look} from '../game/lineup'
import {sharedLook} from './look'
import {setStage,show} from '../game/raceController'
import {applyPaint,colors,loadTrack,resetPaint,setSigns,shiftView,stockColors} from '../rendering/scene'
import {isStarter,modelCatalog} from '../garage/looks'
import {playerLook} from '../garage/paintEditor'
import {installed} from '../garage/skinCard'
import {openHangar} from '../garage/hangar'
import {settingsPanel} from '../garage/chaosSettings.ts'
import {cruise} from '../garage/garage'
import {showFit} from '../garage/fitPanel'
import {partCards} from '../garage/partCards'
import {carNumbers,centerView,drivingName,modelNameHtml,raceInfoHtml,readDriving,readyPage,rideMoreHtml,rosterHead,seatGroup,seatHtml,showPicks} from '../garage/readyScreen'
import {qrSvg} from './qr'
import {closeMenu,main,onPhone,teamColors,ui} from '../ui/chrome'
import {openDialog} from '../ui/dialog'
import type {Connection} from './connection'
import {inviteLink,rememberName} from './memory'
import {limits,type ErrorCode,type MemberView,type RoomCar,type RoomView,type Settings} from './protocol'

type Handlers={leave:()=>void,free:()=>void,watch:()=>void,records:()=>void,car:(car:RoomCar)=>void}
// Who sits in a car while the room gets ready. Without a member the computer drives.
type Seat={member?:MemberView,name:string,model:RoomCar['model']}
// The room's race while this screen is up although it is on.
type Missing={shown:boolean,ready:boolean}

const refusals:Partial<Record<ErrorCode,string>>={
  'no-refresh':'刷新次數用完了',locked:'要改車先取消準備',busy:'比賽進行中，結束再改','not-host':'只有房主可以改','not-ready':'還有人沒準備好',
  'choose-first':'先選一個零件','unknown-member':'他已經離開了',settings:'這個設定不能用','too-many':'動作太快了','team-full':'那隊已經滿了'
}
const trackName=(track:Settings['track'])=>track==='forest'?currentTrack.name:cityTracks[track].name
const chaosRoom=({settings}:RoomView)=>settings.mode==='chaos'
const joined=(members:MemberView[],team?:0|1)=>members.filter(m=>m.playing && (team===undefined || m.team===team))
// The same order the server seats a race in.
function seatsOf(view:RoomView):Seat[]{
  const chaos=chaosRoom(view),field=chaos?[0,1].flatMap(team=>{
    const side=joined(view.members,team as 0|1)
    return Array.from({length:limits.members/2},(_,i):MemberView|undefined=>side[i])
  }):joined(view.members)
  const count=chaos?limits.members:Math.max(view.settings.cars,field.length)
  return Array.from({length:count},(_,i)=>{
    const member=field[i]
    return {member,name:member?.name??stockNames[i],model:member?.car.model??'standard'}
  })
}

export class RoomScreen{
  visible=false
  private readonly link:Connection
  private readonly on:Handlers
  private car:RoomCar
  private race?:Race
  private track?:TrackId
  // What is painted on each car and drawn in each part of the page, to touch only what changed.
  private painted:unknown[]=[]
  private drawn=new Map<string,string>()
  private sentLook?:string
  private missing?:Missing
  private settings?:HTMLDialogElement
  private offline?:HTMLDialogElement
  private numbers?:ReturnType<typeof carNumbers>
  private readonly clock:ReturnType<typeof setInterval>
  private spoken?:ReturnType<typeof setTimeout>
  constructor(link:Connection,on:Handlers){
    this.link=link
    this.on=on
    this.car=this.mine().car
    this.clock=setInterval(()=>this.tick(),500)
    const race=this.stage()
    show(race,()=>{
      this.visible=true
      this.build()
    })
  }
  private get view(){return this.link.view!}
  private mine(){return this.view.members.find(m=>m.id===this.view.you)!}
  // Settled for the race: nothing about the own car changes until ready is taken back.
  private locked(me:MemberView){return !!this.view.race || (me.ready && !this.hosting)}
  private get hosting(){return this.view.host===this.view.you}
  close(){
    shiftView(0)
    clearInterval(this.clock)
    clearTimeout(this.spoken)
    this.visible=false
  }
  // The race takes the page over.
  hide(){
    this.visible=false
    shiftView(0)
  }
  private q<T extends HTMLElement=HTMLElement>(selector:string){return main.querySelector<T>(selector)!}
  // Fills a part of the page unless it already says so. True if it changed.
  private fill(selector:string,text:string){
    if(this.drawn.get(selector)===text)return false
    this.drawn.set(selector,text)
    this.q(selector).innerHTML=text
    return true
  }

  private stage(){
    const {view}=this,chaos=chaosRoom(view),seats=seatsOf(view)
    const race=this.race=new Race(chaos?{...chaosConfig(0,1,{model:'standard',part:0}),grid:[0,2,4,6,1,3,5,7]}:solo(0,0,seats.length))
    this.painted=[]
    return chaos?{race,grid:true}:{race,step:(dt:number)=>cruise(dt,race,this.track),track:()=>this.track}
  }
  private paint(){
    const {view,link}=this,seats=seatsOf(view)
    if(!!this.race!.chaos!==chaosRoom(view) || this.race!.cars.length!==seats.length)setStage(this.stage())
    seats.forEach(({member,model},i)=>{
      const own=member?.id===view.you,raw=own?this.sentLook:member && link.looks.get(member.id)
      const car=own?this.car.model:model
      this.race!.cars[i].model=car
      const before=this.painted[i] as [unknown,unknown]|undefined
      if(before && before[0]===raw && before[1]===car)return
      this.painted[i]=[raw,car]
      let look:Look|undefined
      if(own)look={paint:playerLook(car)}
      else if(raw)try{look=readLook(raw,car)}catch{}
      if(look){
        look=inSeatColor(look,stockColors[i])
        applyPaint(i,look.paint,undefined,look.card,look.animals)
      }else resetPaint(i)
    })
    const labels=JSON.stringify(seats.map(s=>s.name))
    if(this.drawn.get('signs')!==labels || !this.drawn.has('signs')){
      this.drawn.set('signs',labels)
      setSigns(seats.map(s=>s.name),true)
    }
    const track=view.settings.mode==='race' && view.settings.track!=='forest'?view.settings.track:undefined
    if(track!==this.track){
      this.track=undefined
      if(track)void loadTrack(track).then(()=>{
        const {settings}=this.view
        if(settings.mode==='race' && settings.track===track)this.track=track
      }).catch(()=>{})
    }
  }

  private build(){
    this.drawn.clear()
    readyPage({
      bar:`<button class="roomCode" title="複製房號"><small>房號</small><strong>${this.link.code}</strong>${ui.copy}</button>
        <button id="invite">${ui.copy}<span>複製邀請連結</span></button>
        <button id="roomQr" aria-haspopup="dialog" title="顯示 QR code" aria-label="顯示 QR code">${ui.qr}</button>
        <button id="leaveRoom" class="plain">離開房間</button>`,
      model:step=>{
        const at=modelIds.indexOf(this.car.model)+step
        this.change({...this.car,model:modelIds[(at+modelIds.length)%modelIds.length]})
      },
      records:this.on.records,grid:()=>chaosRoom(this.view)
    })
    this.numbers=carNumbers(slot=>{
      const {model,skill}=this.car,{offers,partSeed}=this.view.mine
      return {car:{model,tuning:{},part:slot===undefined?0:offers[slot],partSeed,...skill?{skill}:{}},noSkill:!chaosRoom(this.view) && !skill}
    },()=>this.mine().playing?this.view.mine.choice??undefined:undefined)
    this.q('#invite').onclick=()=>void this.invite()
    this.q('#roomQr').onclick=()=>this.roomDialog()
    this.q('.roomCode').onclick=()=>onPhone()?this.roomDialog():void this.copyCode()
    this.q('#leaveRoom').onclick=this.on.leave
    this.q('#refresh').onclick=()=>this.link.send({type:'refresh'})
    this.q('#mainAction').onclick=()=>this.act()
    this.arrange()
    this.q('.roster').onclick=e=>{
      const seat=(e.target as Element).closest<HTMLElement>('[data-id]')
      if(seat)this.personDialog(seat.dataset.id!)
      else if((e.target as Element).closest('[data-join]'))this.changeTeam()
      else if((e.target as Element).closest('#watchers'))this.watchersDialog()
      else if((e.target as Element).closest('#bannedList'))this.bannedDialog()
    }
  }
  // The host drags people to the other team: onto somebody to change places, anywhere else to join it.
  private arrange(){
    const other=(id:string)=>this.view.members.find(m=>m.id===id)?.team?0:1
    dragSeats(this.q('.roster'),{
      can:id=>this.hosting && chaosRoom(this.view) && !this.view.race && this.link.online && !!this.view.members.find(m=>m.id===id)?.playing,
      target:(id,over)=>{
        const group=over.closest<HTMLElement>('.group')
        return Number(group?.dataset.team)===other(id)?over.closest('.seat')??group!:undefined
      },
      drop:(id,target)=>{
        const swap=(target as HTMLElement).dataset.id
        this.link.send({type:'team',id,team:other(id),...swap?{with:swap}:{}})
      }
    })
  }
  private async copyCode(){
    const button=this.q('.roomCode'),label=button.querySelector('small')!
    try{await navigator.clipboard.writeText(this.link.code)}catch{
      // It is short enough to copy by hand.
      getSelection()?.selectAllChildren(button.querySelector('strong')!)
      return
    }
    label.textContent='已複製'
    setTimeout(()=>{label.textContent='房號'},2000)
  }
  private async invite(){
    const url=inviteLink(this.link.code),label=this.q('#invite span')
    try{
      await navigator.clipboard.writeText(url)
      label.textContent='已複製，貼給朋友'
    }catch{
      // Without the clipboard the link can still be copied by hand.
      const dialog=openDialog('friends','邀請連結','<strong>把這個連結傳給朋友</strong><input readonly><button class="go">好了</button>')
      const box=dialog.querySelector('input')!
      box.value=url
      box.select()
      dialog.querySelector('button')!.onclick=()=>dialog.close()
      return
    }
    setTimeout(()=>{label.textContent='複製邀請連結'},2000)
  }
  // The invitation to scan or copy. A phone keeps it and the way out behind the room code.
  private roomDialog(){
    const {code}=this.link
    const dialog=openDialog('person','房間',`<strong>房號 ${code}</strong>${qrSvg(inviteLink(code),`加入房間 ${code} 的 QR code`)}
      <small class="scan">${/(^|\.)localhost$/.test(location.hostname)?'這是本機網址，別的手機掃了開不起來':'朋友用手機掃一下就能進房'}</small><button class="go" value="link">${ui.copy}複製邀請連結</button><button value="code">複製房號</button>
      <input readonly hidden aria-label="長按複製"><button value="leave" class="danger phoneOnly">離開房間</button><button value="close" class="plain">關閉</button>`)
    dialog.onclick=async e=>{
      const button=(e.target as Element).closest('button')
      if(!button)return
      if(button.value==='leave' || button.value==='close'){
        dialog.close()
        if(button.value==='leave')this.on.leave()
        return
      }
      const text=button.value==='link'?inviteLink(code):code
      try{
        await navigator.clipboard.writeText(text)
        button.textContent=button.value==='link'?'已複製，貼給朋友':'已複製'
      }catch{
        // Browsers inside other apps often refuse the clipboard.
        const box=dialog.querySelector('input')!
        box.hidden=false
        box.value=text
        box.select()
      }
    }
  }
  private change(car:RoomCar){
    if(!this.link.send({type:'me',car}))return
    this.car=car
    this.on.car(car)
    this.update(this.missing)
  }
  // The others see the car as it is dressed here.
  private showLook(){
    const me=this.mine()
    if(me.look && this.locked(me))return
    const paint=playerLook(this.car.model),card=paint.skin && !isStarter(paint.skin)?installed(paint.skin):undefined
    const {look,dropped}=sharedLook(paint,card),text=JSON.stringify([look,paint])
    if(text===this.sentLook)return
    this.sentLook=text
    if(!look)return this.say('這個造型太大，朋友會看到基本外觀')
    if(dropped)this.say('自製動物太大，朋友看不到')
    this.link.send({type:'look',look})
  }

  update(missing?:Missing){
    this.missing=missing
    if(!this.visible)return
    const {race}=this.view,me=this.mine()
    // The own car follows the server unless a change is on its way there.
    if(this.locked(me))this.car=me.car
    this.showLook()
    this.paint()
    this.roster()
    this.kit(me)
    this.info(me)
    this.fit(me)
    this.tick()
    centerView(chaosRoom(this.view))
    this.numbers?.draw()
    if(this.settings?.isConnected){
      if(this.hosting && !race)this.fillSettings()
      else this.settings.close()
    }
  }
  private stateOf(m:MemberView){
    if(!m.online)return `<span class="state lost">${m.until?`重連中 ${this.secondsTo(m.until)} 秒`:'斷線'}</span>`
    if(this.view.race)return `<span class="state">${m.playing?'比賽中':'觀戰'}</span>`
    if(!m.playing)return '<span class="state">下一場優先</span>'
    return m.ready?`<span class="state ok">${ui.check}<span>準備好了</span></span>`:'<span class="state wait">挑零件中</span>'
  }
  private secondsTo(at:number){return Math.max(0,Math.ceil((at-this.link.now())/1000))}
  private person(m:MemberView,color:string|undefined){
    const {view}=this,own=m.id===view.you
    const note=[m.id===view.host?'房主':'',modelCatalog[own?this.car.model:m.car.model].spec.name,drivingName(own?this.car.driving:m.car.driving)].filter(Boolean).join('・')
    // The own entry changes the name; the host's click on others moves or removes them.
    return seatHtml({color,name:m.name,note,state:this.stateOf(m),own,data:`data-id="${m.id}"`,
      click:own?chaosRoom(view) && m.playing?this.hosting?'拖到對面換隊，點一下可改名字':'改名字或換隊':'改名字':this.hosting?chaosRoom(view) && m.playing?'拖到對面換隊，點一下可請他離開':'請他離開':onPhone()?'看他的車和狀態':undefined})
  }
  private roster(){
    const {view}=this,seats=seatsOf(view),chaos=chaosRoom(view)
    const watching=view.members.filter(m=>!m.playing),me=this.mine()
    // An empty seat of the other team is a way over to it.
    const open=(i:number)=>chaos && me.playing && !this.locked(me) && i>>2!==me.team
    const cell=({member,name}:Seat,i:number)=>member?this.person(member,colors[i]):
      seatHtml({color:colors[i],name,note:open(i)?'點一下換隊':'空位補電腦，策略隨機',state:'<span class="state">電腦</span>',computer:true,
        ...open(i)?{data:'data-join',click:'換到這隊'}:{}})
    let text:string
    if(chaos){
      const label=(team:number)=>!me.playing?['藍隊','紅隊'][team]:team===me.team?'我方':'敵方'
      const order=me.playing && me.team===1?[1,0]:[0,1]
      text=order.map(team=>seatGroup(label(team),seats.map((s,i)=>i>>2===team?cell(s,i):'').join(''),teamColors[team],team)).join('')
    }else{
      text=rosterHead+seatGroup('上場',seats.map(cell).join(''))
      if(watching.length)text+=seatGroup('觀戰',watching.map(m=>this.person(m,undefined)).join(''))
    }
    if(watching.length)text+=`<button id="watchers" class="phoneOnly" aria-haspopup="dialog">${ui.eye}觀戰 ${watching.length}</button>`
    if(view.banned?.length)text+=`<button id="bannedList" class="plain">已請離開 ${view.banned.length} 人</button>`
    this.fill('.roster',text)
    this.q('.roster').className=`roster ${chaos?'teams':'field'}${chaos && this.hosting && !view.race?' movable':''}${this.q('.roster').classList.contains('dragging')?' dragging':''}${watching.length?' watched':''}`
  }
  private kit(me:MemberView){
    const {view}=this,{mine,race}=view,chaos=chaosRoom(view),fixed=this.locked(me) || !this.link.online
    const title=race?'比賽進行中':!me.playing?'這場先觀戰，下一場優先上場':me.ready && !this.hosting?'準備好了，等房主開始':'改你的車'
    this.fill('.label strong',title)
    const refresh=this.q<HTMLButtonElement>('#refresh')
    this.fill('#refresh',ui.refresh+(mine.refreshes?`<span>刷新<span class="wideOnly">零件</span></span><span class="left">剩 ${mine.refreshes} 次</span>`:'<span><span class="wideOnly">刷新</span>次數用完了</span>'))
    refresh.disabled=fixed || !mine.refreshes
    refresh.hidden=!me.playing
    this.fill('#modelName',modelNameHtml(this.car.model,colors[seatsOf(view).findIndex(s=>s.member===me)]??playerLook(this.car.model).colors.body))
    if(this.fill('.rideMore',rideMoreHtml(!chaos && me.playing))){
      this.q('#paint').onclick=()=>this.hangar()
      const skill=main.querySelector<HTMLSelectElement>('#skill')
      if(skill)skill.onchange=()=>{
        const car={...this.car}
        if(skill.value)car.skill=skill.value as 'warp'|'dash'
        else delete car.skill
        this.change(car)
      }
      const style=main.querySelector<HTMLSelectElement>('#driving')!
      style.onchange=()=>{
        const car={...this.car},driving=readDriving(style.value)
        if(driving)car.driving=driving
        else delete car.driving
        this.change(car)
      }
    }
    showPicks(this.car)
    for(const control of main.querySelectorAll<HTMLButtonElement|HTMLSelectElement>('.ride button,.ride select'))control.disabled=fixed
    const cards=this.q('.cards')
    if(!me.playing){
      if(this.drawn.get('.cards')!=='watch'){
        this.drawn.set('.cards','watch')
        cards.innerHTML=`<div class="wait"><b>競速一場最多 ${limits.racers} 台車</b><small>可以先選好車款和造型，輪到你上場時再挑零件。</small></div>`
      }
      return
    }
    const key=JSON.stringify([mine.offers,mine.partSeed,this.car.model])
    if(this.drawn.get('.cards')!==key){
      this.drawn.set('.cards',key)
      const {model}=this.car
      cards.replaceChildren(...partCards(mine.offers,index=>rollPart(index,mine.partSeed,model),index=>rollPart(index,19),slot=>this.link.send({type:'choose',slot}),(via,slot)=>this.numbers?.preview(via,slot)))
      this.numbers?.forget()
    }
    ;[...cards.children].forEach((card,slot)=>{
      const button=card as HTMLButtonElement
      button.classList.toggle('selected',slot===mine.choice)
      button.setAttribute('aria-pressed',String(slot===mine.choice))
      button.disabled=fixed
    })
  }
  private info(me:MemberView){
    const {view}=this,{settings,race}=view,chaos=chaosRoom(view)
    this.fill('.raceInfo',raceInfoHtml({track:trackName(settings.track),chaos,cars:Math.max(settings.cars,joined(view.members).length),laps:settings.laps,
      custom:chaos && !!settings.chaos,editable:this.hosting}))
    const edit=main.querySelector<HTMLButtonElement>('#editRace')
    if(edit){
      edit.onclick=()=>this.settingsDialog()
      edit.disabled=!!race
    }
    const field=joined(view.members),ready=field.filter(m=>m.online && m.ready)
    const waiting=field.filter(m=>m.id!==view.you && !(m.online && m.ready)),count=`（${ready.length}／${field.length}）`
    const go=this.q<HTMLButtonElement>('#mainAction')
    const [text,enabled,calm]=((): [string,boolean,boolean?]=>{
      if(race){
        if(this.missing?.shown)return ['回去看比賽'+ui.go,true]
        return ['正在接收比賽…',false]
      }
      const choose=me.playing && view.mine.choice===null
      if(this.hosting){
        if(choose)return ['先選一個零件',false]
        if(waiting.length)return [waiting.length===1?`等${html(waiting[0].name)}準備好${count}`:`等 ${waiting.length} 個人準備好${count}`,false]
        return [(field.length>1?'大家都好了，開始比賽':'開始比賽')+ui.go,true]
      }
      if(!me.playing)return [`等房主開始${field.every(m=>m.ready)?`（${field.length}／${field.length} 準備好了）`:''}`,false]
      if(me.ready)return ['取消準備',true,true]
      return choose?['先選一個零件',false]:['我準備好了'+ui.go,true]
    })()
    this.fill('#mainAction',`<span>${text}</span>`)
    go.disabled=!enabled || !this.link.online
    go.classList.toggle('calm',!!calm)
  }
  private fit(me:MemberView){
    const {settings:{track,laps},mine}=this.view
    showFit({place:{track,laps},name:trackName(track),model:this.car.model,offers:me.playing?mine.offers:[],
      ...this.locked(me)||!this.link.online?{}:{pick:model=>this.change({...this.car,model})}})
  }
  private act(){
    const {view}=this
    if(view.race)return this.on.watch()
    if(this.hosting)this.link.send({type:'start'})
    else this.link.send({type:'ready',on:!this.mine().ready})
  }
  private hangar(){
    openHangar(this.car.model,model=>{
      // Its close event also comes when the room is already gone.
      if(!this.visible)return
      if(model!==this.car.model)this.change({...this.car,model})
      this.update(this.missing)
      this.on.free()
    })
  }

  say(text:string){
    if(!this.visible)return
    clearTimeout(this.spoken)
    this.q('.say').textContent=text
    this.spoken=setTimeout(()=>{if(this.visible)this.q('.say').textContent=''},6000)
  }
  refused(code:ErrorCode){
    this.car=this.mine().car
    this.say(refusals[code]??'這個動作沒有成功，再試一次')
    this.update(this.missing)
  }

  private personDialog(id:string){
    const {view}=this,member=view.members.find(m=>m.id===id)
    if(!member)return
    if(id===view.you)return this.renameDialog(member)
    if(!this.hosting && !onPhone())return
    const move=this.hosting && chaosRoom(view) && member.playing && !view.race
    const dialog=openDialog('person','玩家',`<strong class="who"><span>${html(member.name)}</span></strong>${this.about(member)}
      ${move?`<button value="team">換到${member.team===this.mine().team?'敵方':'我方'}</button>`:''}
      ${this.hosting?'<button value="kick" class="danger">請他離開</button><small class="sure"></small>':''}<button value="close" class="plain">${this.hosting?'取消':'關閉'}</button>`)
    let sure=false
    dialog.onclick=e=>{
      const button=(e.target as Element).closest('button')
      if(!button)return
      if(button.value==='kick' && !sure){
        sure=true
        button.textContent='確定請他離開'
        dialog.querySelector('.sure')!.textContent=view.race?'他的車會跑完這場。之後他不能再進來，除非你解除。':'他不能再進來，除非你解除。'
        return
      }
      if(button.value==='kick')this.link.send({type:'kick',id})
      if(button.value==='team')this.link.send({type:'team',id,team:member.team?0:1})
      dialog.close()
    }
  }
  // The names on a phone leave no room for the car and the state.
  private about(m:MemberView){
    const {skill,model}=m.car,name=skill==='warp'?'亞空間跳躍':skill==='dash'?'暴走衝鋒':'無技能'
    return `<div class="about phoneOnly"><small>${[m.id===this.view.host?'房主':'',modelCatalog[model].spec.name,chaosRoom(this.view)?'':name,drivingName(m.car.driving)].filter(Boolean).join('・')}</small>${this.stateOf(m)}</div>`
  }
  private watchersDialog(){
    const dialog=openDialog('person','觀戰',`<strong>觀戰</strong>${this.view.members.filter(m=>!m.playing).map(m=>this.person(m,undefined)).join('')}<button class="plain close">關閉</button>`)
    dialog.onclick=e=>{
      const seat=(e.target as Element).closest<HTMLElement>('[data-id]')
      if(!seat && !(e.target as Element).closest('.close'))return
      dialog.close()
      if(seat)this.personDialog(seat.dataset.id!)
    }
  }
  private changeTeam(){
    const {id,team}=this.mine()
    this.link.send({type:'team',id,team:team?0:1})
  }
  private renameDialog(member:MemberView){
    const {view}=this,teams=chaosRoom(view) && member.playing
    if(this.locked(member))return this.say(view.race?'比賽進行中，結束再改':`要改名字${teams?'或換隊':''}先取消準備`)
    const full=joined(view.members,member.team?0:1).length>=limits.members/2
    const dialog=openDialog('friends','改名字',`<form method="dialog"><div class="friendsHead"><strong>改名字</strong><button type="button" class="plain">取消</button></div>
      <label>大家會看到的名字<input id="playerName" maxlength="${maxName*2}" value="${html(member.name)}"></label><button class="go" value="save">好了</button>
      ${teams?`<button type="button" class="team"${full?' disabled':''}>${full?'敵方滿了，請房主幫忙換':'換到敵方'}</button>`:''}</form>`)
    const box=dialog.querySelector('input')!
    box.select()
    dialog.querySelector<HTMLButtonElement>('.plain')!.onclick=()=>dialog.close()
    dialog.querySelector<HTMLButtonElement>('.team')?.addEventListener('click',()=>{
      dialog.close()
      this.changeTeam()
    })
    dialog.querySelector('form')!.onsubmit=()=>{
      if(!box.value.trim())return
      rememberName(box.value)
      this.link.send({type:'me',name:box.value})
    }
  }
  private bannedDialog(){
    const {banned=[]}=this.view
    const dialog=openDialog('person','已請離開',`<strong>已請離開</strong>${banned.map(({id,name})=>`<div class="bannedRow"><span class="who"><span>${html(name)}</span></span><button value="${id}">讓他回來</button></div>`).join('')}
      <small>解除後，他可以用原本的連結再進來。</small><button value="" class="plain">關閉</button>`)
    dialog.onclick=e=>{
      const button=(e.target as Element).closest('button')
      if(!button)return
      if(button.value)this.link.send({type:'unban',id:button.value})
      dialog.close()
    }
  }

  private settingsDialog(){
    const choice=(key:string,value:string,label:string)=>`<button data-key="${key}" data-value="${value}">${label}</button>`
    const dialog=this.settings=openDialog('raceSettings','比賽設定',`<strong>比賽設定</strong>
      <div class="trackChoices" role="group" aria-label="選擇模式"><span>${ui.go}模式</span>${choice('mode','race','競速')}${choice('mode','chaos','惡搞<small>4v4 碰碰車</small>')}</div>
      <div class="trackChoices circuits" role="group" aria-label="選擇賽道"><span>${ui.pin}賽道</span>${choice('track','forest',currentTrack.name)}${cityIds.map(id=>choice('track',id,cityTracks[id].name)).join('')}</div>
      <div id="gridSize" role="group" aria-label="參賽總車數"><small>參賽車數（不夠的由電腦補）</small>${Array.from({length:limits.racers},(_,i)=>choice('cars',String(i+1),String(i+1))).join('')}</div>
      <label class="lapSetting">比賽圈數<span><input id="lapCount" type="text" inputmode="numeric" maxlength="2" aria-label="比賽圈數"> 圈</span></label>
      <details class="advanced"></details>
      <button class="go" id="done">完成</button>`)
    const send=(settings:Partial<Settings>)=>this.link.send({type:'settings',settings})
    dialog.onclick=e=>{
      const button=(e.target as Element).closest<HTMLButtonElement>('[data-key]')
      if(!button)return
      const {key,value}=button.dataset
      if(key==='mode' && value!==this.view.settings.mode)send({mode:value as Settings['mode'],laps:value==='chaos'?chaosTracks[this.view.settings.track].laps:raceLaps})
      if(key==='track' && value!==this.view.settings.track)
        send({track:value as Settings['track'],...chaosRoom(this.view)?{laps:chaosTracks[value as Settings['track']].laps}:{}})
      if(key==='cars')send({cars:Number(value)})
    }
    const laps=dialog.querySelector<HTMLInputElement>('#lapCount')!
    laps.onchange=()=>{
      const count=Number(laps.value)
      if(Number.isInteger(count) && count>=1 && count<=maxLaps)send({laps:count})
      else laps.value=String(this.view.settings.laps)
    }
    settingsPanel(dialog.querySelector('.advanced')!,fullTuning(this.view.settings.chaos),next=>send({chaos:changedTuning(next)??null} as unknown as Partial<Settings>))
    dialog.querySelector<HTMLButtonElement>('#done')!.onclick=()=>dialog.close()
    this.fillSettings()
  }
  private fillSettings(){
    const dialog=this.settings!,{settings,members}=this.view,chaos=settings.mode==='chaos'
    dialog.querySelectorAll<HTMLButtonElement>('[data-key]').forEach(button=>{
      const {key,value}=button.dataset
      button.setAttribute('aria-pressed',String(String(settings[key as 'mode'])===value))
      // Every player gets a car, whatever the count says.
      if(key==='cars')button.disabled=Number(value)<joined(members).length
    })
    dialog.querySelector<HTMLElement>('#gridSize')!.hidden=chaos
    dialog.querySelector<HTMLElement>('.advanced')!.hidden=!chaos
    const laps=dialog.querySelector<HTMLInputElement>('#lapCount')!
    if(document.activeElement!==laps)laps.value=String(settings.laps)
  }

  // Everything that moves on by itself: seats that run out, and a connection that is gone.
  private tick(){
    if(!this.visible || !this.link.view)return
    if(this.view.members.some(m=>m.until))this.roster()
    const {lostAt,online}=this.link
    if(online || lostAt===undefined){
      this.offline?.close()
      this.offline=undefined
      return
    }
    // Short gaps mend themselves.
    if(!this.offline && Date.now()-lostAt<1500)return
    if(!this.offline){
      closeMenu()
      const dialog=this.offline=openDialog('offline','連線斷了',`<strong>連線斷了，正在重連</strong><p></p>
        <div class="countdown"><b></b><span>秒後釋出座位</span><span class="bar"><span></span></span></div>
        <div class="offlineActions"><button value="leave">離開房間</button><button class="go" value="again">立刻重試${ui.go}</button></div>`,{fixed:true})
      dialog.onclick=e=>{
        const value=(e.target as Element).closest('button')?.value
        if(value==='again')this.link.again()
        if(value==='leave'){
          dialog.close()
          this.on.leave()
        }
      }
    }
    const left=Math.max(0,Math.ceil((lostAt+limits.seat-Date.now())/1000)),racing=!!this.view.race
    this.offline.querySelector('p')!.textContent=racing?'比賽照常進行，座位會留到賽後。':left?'座位幫你留 60 秒。零件和剩下的刷新次數都還在。':'座位已經讓出來了，還是可以連回來。如果一直連不上，可能是今天的連線額度用完了。'
    const box=this.offline.querySelector<HTMLElement>('.countdown')!
    box.hidden=racing || !left
    box.querySelector('b')!.textContent=String(left)
    box.querySelector<HTMLElement>('.bar span')!.style.width=`${left/limits.seat*100_000}%`
  }
}
