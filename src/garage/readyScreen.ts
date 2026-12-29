import {html} from '../game/names'
import {duckDashRegen} from '../game/race'
import {growthRules,type CarConfig} from '../game/vehicles'
import {soundButton} from '../audio/sound'
import {shiftView} from '../rendering/scene'
import {closeMenu,main,onPhone,toggleMenu,ui} from '../ui/chrome'
import {debugRow,wireDebug} from '../ui/debugSetting'
import {openDialog} from '../ui/dialog'
import {impactFx,setImpactFx} from '../ui/impactSetting'
import {speedBlurRow,wireSpeedBlur} from '../ui/speedBlur'
import {setTheme,theme,themes,type Theme} from '../ui/theme'
import {formatLoss,modelCatalog} from './looks'
import {compareCar,statsHtml} from './partCompare'

// The page where a car gets ready for a race: the same one for a single player and for everybody in a room.
// garage.ts and roomScreen.ts fill it and decide what its buttons do.
type Page={
  // What stands in the top bar next to the menu.
  bar:string,
  // Menu rows only one of the two has.
  settings?:string,tools?:string,
  model:(step:number)=>void,
  records:()=>void,
  // Whether the scene shows the starting grid, which takes more room than cars on the move.
  grid:()=>boolean
}
let sizes:ResizeObserver|undefined
export function readyPage({bar,settings='',tools='',model,records,grid}:Page){
  main.innerHTML=`<div class="garage">
  <div class="topbar">
    <header class="brand"><i aria-hidden="true"></i><span class="title">AUTO CRASH</span><small>全自動肇事</small></header>
    <div class="roomBar">${bar}
      <div class="menu">
        <button id="menuButton" aria-label="選單" aria-expanded="false" aria-controls="menuList">${ui.menu}</button>
        <div id="menuList" hidden>
          <section class="menuGroup" aria-labelledby="menuSettings"><small class="menuHead" id="menuSettings">設定</small>
            <div class="toggleRow" id="soundRow"><small>聲音</small></div>
            <div class="toggleRow impactToggle"><small>撞擊特效</small><button id="impactToggle" aria-pressed="${impactFx}" aria-label="撞擊特效開關">${impactFx?'開':'關'}</button></div>
            ${speedBlurRow()}${settings}
            <div class="themes" role="group" aria-label="介面風格"><small>介面風格</small>
              <span class="segments">${themes.map(t=>`<button data-pick="${t.id}" aria-pressed="${t.id===theme}">${t.name}</button>`).join('')}</span>
            </div>
            ${debugRow()}
          </section>
          <section class="menuGroup" aria-labelledby="menuTools"><small class="menuHead" id="menuTools">功能</small>
            <button id="records" aria-haspopup="dialog">${ui.clock}比賽紀錄</button>${tools}
            <button id="about" aria-haspopup="dialog">${ui.info}關於遊戲</button>
          </section>
        </div>
      </div>
    </div>
  </div>
  <section class="roster" aria-label="參賽名單"></section>
  <div class="fit" hidden></div>
  <div class="dock"><section class="tray">
    <div class="label"><strong></strong><button id="showStats" class="phoneOnly" aria-haspopup="dialog">數據</button><button id="refresh"></button></div>
    <div class="kit">
      <div class="ride"><div class="carHead"><button aria-label="上一款車">${ui.prev}</button><div id="modelName" aria-live="polite"></div><button aria-label="下一款車">${ui.next}</button></div>
        <div class="rideMore"></div></div>
      <div class="cards"></div>
    </div>
    <div class="carStats"><div class="statsBody"></div><button id="carDetails" class="plain" aria-haspopup="dialog">詳細數據</button></div>
    <div class="actions"><div class="raceInfo"></div><button class="go" id="mainAction"></button></div>
    <p class="say" role="status"></p>
  </section></div></div>`
  const on=(selector:string,run:()=>void)=>{main.querySelector<HTMLButtonElement>(selector)!.onclick=run}
  main.querySelector('#soundRow')!.append(soundButton)
  on('#menuButton',()=>toggleMenu())
  on('#impactToggle',()=>{
    const button=main.querySelector('#impactToggle')!
    setImpactFx(!impactFx)
    button.setAttribute('aria-pressed',String(impactFx))
    button.textContent=impactFx?'開':'關'
  })
  wireSpeedBlur(main)
  wireDebug(main)
  main.querySelectorAll<HTMLButtonElement>('.themes button').forEach(button=>button.onclick=()=>{
    setTheme(button.dataset.pick as Theme)
    main.querySelectorAll('.themes button').forEach(b=>b.setAttribute('aria-pressed',String(b===button)))
  })
  on('#records',()=>{
    closeMenu()
    records()
  })
  on('#about',()=>{
    closeMenu()
    about()
  })
  main.querySelectorAll<HTMLButtonElement>('.carHead button').forEach((button,i)=>button.onclick=()=>model(i?1:-1))
  // The panels change size with the window, the fonts, the theme and what they hold.
  sizes?.disconnect()
  sizes=new ResizeObserver(()=>centerView(grid()))
  for(const selector of ['.garage','.topbar','.roster','.tray','.fit'])sizes.observe(main.querySelector(selector)!)
}
// Moves the cars to the middle of what the panels leave free.
export function centerView(grid:boolean){
  const tray=main.querySelector<HTMLElement>('.garage .tray'),bar=main.querySelector('.garage>.topbar')
  if(!tray)return
  // The preview camera hides the panels and looks at the scene as it is.
  if(!tray.checkVisibility())return shiftView(0)
  // The hangar borrows the bar, and covers the scene meanwhile.
  if(!bar)return
  // The list of cars stands on the tray.
  main.querySelector<HTMLElement>('.fit')?.style.setProperty('--tray',innerHeight-tray.getBoundingClientRect().top+'px')
  const top=main.querySelector(innerWidth<innerHeight || theme==='pitwall' || grid?'.roster':'.garage>.topbar')!.getBoundingClientRect().bottom
  // On a phone its list is as wide as the scene.
  const list=onPhone()?main.querySelector('.fitList'):null
  const bottom=(list??tray).getBoundingClientRect().top,middle=(top+bottom)/2
  if(!grid)return shiftView(middle-innerHeight*.36)
  // The grid with its plates takes about a third of a wide screen, and sits a little below the middle of any.
  const upright=innerHeight>innerWidth,wider=Math.max(1,innerHeight*(upright?.17:.37)/(bottom-top))
  shiftView(middle-innerHeight*(.5+(upright?.05:.117)/wider),wider)
}

// Names come from other people: this is where they are escaped. note and state are HTML of the game itself.
type Seat={color?:string,name:string,note:string,state:string,own?:boolean,computer?:boolean,
  // Tells whose it is, such as data-id="…".
  data?:string,
  // What a click does. Without it the seat is no button.
  click?:string}
export function seatHtml({color,name,note,state,own,computer,data,click}:Seat){
  const tag=click?'button':'div'
  return `<${tag} class="seat${own?' me':''}${computer?' computer':''}"${data?' '+data:''}${click?` title="${click}"`:''}>${color?`<em style="background:${color}"></em>`:ui.eye}<span class="who"><span>${html(name)}</span>${own?'<span class="tag">(你)</span>':''}</span><small>${note}</small>${state}</${tag}>`
}
export const seatGroup=(name:string,cells:string,color='',team?:number)=>`<div class="group"${team===undefined?'':` data-team="${team}"`}${color?` style="--team:${color}"`:''}><span class="groupName">${name}</span><div class="seats">${cells}</div></div>`
export const rosterHead='<div class="rosterHead"><strong>參賽名單</strong><b aria-hidden="true">ENTRY LIST</b></div>'

export const skillOptions='<option value="">無技能</option><option value="warp">亞空間跳躍</option><option value="dash">暴走衝鋒</option>'
// The driving strategies a player can pick, the standard one first: id, name, what it is like in a word, and how it
// differs from the standard one.
const drivings=[
  ['','標準','',[]],
  ['aggressive','瘋狗','駕照雞腿換的',['入彎：晚煞車，衝更快','甩尾：能甩就甩','超車：硬擠，常撞車','換胎：撐到快沒胎才換','代價：容易打滑']],
  ['safe','保險','車貸還沒繳完',['入彎：早煞車，慢慢過','甩尾：能不甩就不甩','超車：車多就不擠','換胎：還有胎就先換','代價：短程比較慢']]
] as const
// The ? opens its words on hover (dropdowns.css). It holds no text, so browsers with plain lists just show the names.
export const drivingOptions=drivings.map(([value,name,motto,points])=>
  `<option value="${value}">${name}${motto?`<span class="why" data-tip="${[`「${motto}」`,...points].join('\n')}"></span>`:''}</option>`).join('')
// For the entry list. Nothing for the standard driver, to keep the notes short.
export const drivingName=(driving:CarConfig['driving'])=>driving?drivings.find(([value])=>value===driving)![1]:''
export const readDriving=(value:string)=>drivings.map(([id])=>id).find(id=>id===value)||undefined
const drivingLabel=`<label><span>策略</span><select id="driving" aria-label="駕駛策略">${drivingOptions}</select></label>`
// Chaos races have no racing skills. With one, a phone shows a button for both choices, which opens them (phone.css);
// elsewhere they stand side by side.
export const rideMoreHtml=(skill:boolean)=>
  `${skill?`<button id="picksOpen" class="phoneOnly" popovertarget="picks" aria-label="技能與駕駛策略"><span></span><small></small></button>
  <div id="picks" popover><label><span>技能</span><select id="skill" aria-label="技能">${skillOptions}</select></label>${drivingLabel}<p class="phoneOnly">${drivings.filter(([id])=>id).map(([,name,motto,points])=>`<b>${name}「${motto}」</b>${points.join('<br>')}`).join('')}</p><button class="go phoneOnly" popovertarget="picks" popovertargetaction="hide">完成</button></div>`:
    drivingLabel}<button id="paint" aria-haspopup="dialog" title="格納庫" aria-label="格納庫">${ui.wrench}</button>`
// Puts the car's choices into the controls above.
export function showPicks({skill,driving}:Pick<CarConfig,'skill'|'driving'>){
  const skills=main.querySelector<HTMLSelectElement>('#skill'),style=main.querySelector<HTMLSelectElement>('#driving')!
  style.value=driving??''
  if(!skills)return
  skills.value=skill??''
  const open=main.querySelector('#picksOpen')!
  open.querySelector('span')!.textContent=skills.selectedOptions[0].text
  open.querySelector('small')!.textContent=style.selectedOptions[0].text
}
export const modelNameHtml=(model:CarConfig['model'],color:string)=>`<em style="background:${color}"></em><strong>${modelCatalog[model].spec.name}</strong>`

type Info={track:string,chaos:boolean,cars:number,laps:number,custom:boolean,editable:boolean}
export const raceInfoHtml=({track,chaos,cars,laps,custom,editable}:Info)=>
  `${ui.pin}<span class="what"><b>${track}</b><small>${chaos?'惡搞 4v4':`<span class="wideOnly">競速・</span>${cars} 台`}・${laps} 圈${custom?'・自訂':''}</small></span>${editable?'<button id="editRace" aria-haspopup="dialog">更改</button>':'<small>房主設定</small>'}`

// The numbers of the car. With a part under the pointer, in focus or picked, in that order, what it changes.
export function carNumbers(carWith:(slot?:number)=>{car:CarConfig,noSkill:boolean},picked:()=>number|undefined){
  const at:{hover?:number,focus?:number}={}
  let drawn=''
  function draw(){
    const body=main.querySelector('.statsBody')
    if(!body)return
    const slot=at.hover??at.focus??picked(),{car,noSkill}=carWith(slot),text=statsHtml(compareCar(car),slot!==undefined,noSkill)
    if(text!==drawn || !body.firstChild)body.innerHTML=drawn=text
  }
  main.querySelector<HTMLButtonElement>('#carDetails')!.onclick=()=>details(carWith().car.model)
  main.querySelector<HTMLButtonElement>('#showStats')!.onclick=()=>{
    const slot=picked(),{car,noSkill}=carWith(slot)
    details(car.model,`<div class="statsBody">${statsHtml(compareCar(car),slot!==undefined,noSkill)}</div>`)
  }
  return {
    draw,
    preview(via:'hover'|'focus',slot:number|undefined){
      at[via]=slot
      draw()
    },
    // The cards are new ones.
    forget(){
      delete at.hover
      delete at.focus
    }
  }
}
function details(model:CarConfig['model'],numbers=''){
  const {spec}=modelCatalog[model],lines=numbers?[`重量 ${spec.mass}`]:[`極速 ${(spec.top*3.6).toFixed(1)} km/h · 彎速 ${(spec.turn*3.6).toFixed(1)} km/h`,
    `變道損失 ${formatLoss(spec.lanePenalty)} · 側擦損失 ${formatLoss(spec.sideLoss)}`,`馬力 ${spec.power} · 重量 ${spec.mass}`]
  if(model==='duck')lines.push(`洩氣時重量降至 ${spec.mass*.7}`,'氣飽飽：滿氣動力 +3%，85% 時 +2%，70% 時 +1%，55% 以下無加成且不能發動技能',`暴走衝鋒每秒回充 ${duckDashRegen} 點，衝刺不額外耗胎`)
  if(model==='growth')lines.push(`長 ${growthRules.box.length} m、寬 ${growthRules.box.width} m`,'依賽程進度提升極速、動力及抗撞能力')
  if(spec.awd)lines.push('四驅：不主動甩尾，較難打滑、恢復較快')
  const dialog=openDialog('aboutGame','詳細數據',`<strong>${spec.name}</strong>${numbers}${lines.map(line=>`<p>${line}</p>`).join('')}<button class="go">關閉</button>`)
  dialog.querySelector('button')!.onclick=()=>dialog.close()
}
function about(){
  const dialog=openDialog('aboutGame','關於遊戲',`<strong>AUTO CRASH 全自動肇事</strong>
  <p>選好車、裝上零件，接下來就交給 AI 自己開、自己撞，還有 AI 實況幫你轉播。</p>
  <p><a href="https://github.com/AUDOSt0ck1ng/auto-crash" target="_blank" rel="noopener noreferrer">https://github.com/AUDOSt0ck1ng/auto-crash</a></p>
  <p>喜歡的話幫忙點個 ⭐ Star！</p>
  <button class="go">關閉</button>`)
  dialog.querySelector('button')!.onclick=()=>dialog.close()
}
