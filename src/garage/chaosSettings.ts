import {chaosDefaults,chaosLimits,changedTuning,fateIds,fullTuning,leastInterval,mostPoints,validSetting,type FateId,type ChaosNumber,type ChaosTuning} from '../game/chaos.ts'
import {fateText,odds} from '../game/fateText.ts'

// The advanced settings of chaos mode: a folded panel in the race settings. The browser remembers them.
export const settingsKey='auto-crash.chaos'
const percent=(v:number)=>`${Math.round(v*100)}%`
const seconds=(v:number)=>`${v} 秒`
type Row=[key:ChaosNumber,label:string,show:(value:number)=>string]
const groups:[title:string,rows:Row[]][]=[
  ['突發事件',[['every','多久擲一次',seconds]]],
  ['碰撞',[
    ['calm','起跑不互撞',seconds],['force','撞擊力道',percent],['weight','重量影響',v=>v?String(v):'不計'],
    ['daze','失控時間',seconds],['spin','重撞後打轉',v=>v?seconds(v):'不打轉']]],
  ['加速板',[
    ['pads','加速板數量',v=>v?`${v} 塊`:'不放'],['rush','暴衝時間',seconds],['speed','暴衝時速',v=>`${v} 公里`],
    ['slide','甩尾難度',percent]]],
  ['衝鋒',[['charge','充能速度',v=>v?percent(v):'關閉']]],
  ['撞飛',[
    ['flight','最遠飛行距離',v=>`${v} 公尺`],['chain','落地連環彈',v=>v?`最多 ${v} 次`:'不連環']]],
  ['AI',[['hunt','追撞敵人',percent],['want','搶加速板',percent]]],
  ['計分',[['window','終點倒數',seconds]]]
]
// The interval must leave room for the longest event on the die.
const spaced=(tuning:ChaosTuning):ChaosTuning=>({...tuning,every:Math.max(tuning.every,leastInterval(tuning.dice))})
// Drops anything a damaged or older entry holds that the rules would refuse.
export function loadTuning(storage:Pick<Storage,'getItem'>=localStorage):ChaosTuning{
  try{
    const saved:unknown=JSON.parse(storage.getItem(settingsKey)??'{}')
    if(!saved || typeof saved!=='object')return fullTuning()
    return spaced(fullTuning(Object.fromEntries(Object.entries(saved).filter(([key,value])=>validSetting(key,value)))))
  }catch{return fullTuning()}
}
function saveTuning(tuning:ChaosTuning){
  const changed=changedTuning(tuning)
  try{
    if(changed)localStorage.setItem(settingsKey,JSON.stringify(changed))
    else localStorage.removeItem(settingsKey)
  }catch{/* Without storage the settings last until the page closes. */}
}
export function settingsPanel(panel:HTMLElement,tuning:ChaosTuning,onChange:(tuning:ChaosTuning)=>void){
  panel.innerHTML=`<summary>進階設定<small></small></summary>
    ${groups.map(([title,rows])=>`<fieldset><legend>${title}</legend>${rows.map(([key,label])=>{
      const {min,max,step}=chaosLimits[key]
      return `<label data-setting="${key}">${label}<input type="range" min="${min}" max="${max}" step="${step}"><output></output></label>`
    }).join('')}${title==='突發事件'?`<p class="everyNote" role="status" hidden></p>
      <div class="dice" data-setting="dice" role="group" aria-label="骰面">${chaosDefaults.dice.map((_,i)=>
        `<label>${i+1}<select aria-label="骰面 ${i+1}">${fateIds.map(id=>`<option value="${id}">${fateText[id].name}</option>`).join('')}</select></label>`).join('')}</div>
      <small class="odds"></small>`:''}${title==='加速板'?'<small>工業港和夜市路長，加速板為 3 倍</small>':''}${title==='撞飛'?'<label data-setting="blastMates">暴衝也撞飛隊友<input type="checkbox"></label>':''}${title==='計分'
      ?`<div class="points" data-setting="points" role="group" aria-label="各名次分數">${chaosDefaults.points.map((_,i)=>
        `<label>第 ${i+1}<input type="number" min="0" max="${mostPoints}" step="1" inputmode="numeric"></label>`).join('')}</div>`:''}</fieldset>`).join('')}
    <button class="resetSettings">恢復預設</button>`
  const at=<T extends Element>(selector:string)=>panel.querySelector<T>(selector)!
  const show=()=>{
    const changed=changedTuning(tuning)??{}
    for(const row of panel.querySelectorAll<HTMLElement>('[data-setting]'))row.classList.toggle('changed',row.dataset.setting! in changed)
    for(const [key,,text] of groups.flatMap(([,rows])=>rows)){
      at<HTMLInputElement>(`[data-setting=${key}] input`).value=String(tuning[key])
      at(`[data-setting=${key}] output`).textContent=text(tuning[key])
    }
    at<HTMLInputElement>('[data-setting=blastMates] input').checked=tuning.blastMates
    panel.querySelectorAll('select').forEach((select,i)=>{select.value=tuning.dice[i]})
    at('.odds').textContent=odds(tuning.dice)
    panel.querySelectorAll<HTMLInputElement>('.points input').forEach((input,i)=>{input.value=String(tuning.points[i])})
    const count=Object.keys(changed).length
    at('summary small').textContent=count?`已改 ${count} 項`:''
    at<HTMLButtonElement>('.resetSettings').disabled=!count
  }
  const change=(next:Partial<ChaosTuning>)=>{
    const wanted={...tuning,...next}
    tuning=spaced(wanted)
    const note=at<HTMLElement>('.everyNote')
    note.hidden=tuning.every===wanted.every
    note.textContent=`這顆骰子至少要隔 ${tuning.every} 秒，事件才不會重疊`
    saveTuning(tuning)
    show()
    onChange(tuning)
  }
  for(const [key] of groups.flatMap(([,rows])=>rows)){
    const input=at<HTMLInputElement>(`[data-setting=${key}] input`)
    input.oninput=()=>change({[key]:Number(input.value)})
  }
  panel.querySelectorAll('select').forEach((select,i)=>{
    select.onchange=()=>change({dice:tuning.dice.map((id,j)=>j===i?select.value as FateId:id)})
  })
  const mates=at<HTMLInputElement>('[data-setting=blastMates] input')
  mates.onchange=()=>change({blastMates:mates.checked})
  panel.querySelectorAll<HTMLInputElement>('.points input').forEach((input,i)=>{
    // Whole numbers in range only; an emptied box counts as zero.
    input.onchange=()=>change({points:tuning.points.map((p,j)=>
      j===i?Math.min(mostPoints,Math.max(0,Math.round(Number(input.value))||0)):p)})
  })
  at<HTMLButtonElement>('.resetSettings').onclick=()=>change(chaosDefaults)
  show()
}
