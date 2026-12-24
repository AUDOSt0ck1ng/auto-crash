import type {RaceConfig} from '../game/race'
import {html,soloLineup,type Lineup} from '../game/lineup'
import type {StartRace} from '../game/raceController'
import {colors,stockColors} from '../rendering/scene'
import {main} from '../ui/chrome'
import {drawGrid} from './gridDraw'
import './gridDraw.css'

function die(face:number){
  const dots=[]
  if(face%2)dots.push([16,16])
  if(face>=2)dots.push([8,24],[24,8])
  if(face>=4)dots.push([8,8],[24,24])
  if(face===6)dots.push([8,16],[24,16])
  return `<svg role="img" aria-label="${face} 點" viewBox="0 0 32 32" width="30" height="30">
    <rect width="32" height="32" rx="6" fill="#fff"/>
    ${dots.map(([x,y])=>`<circle cx="${x}" cy="${y}" r="3" fill="#161925"/>`).join('')}</svg>`
}
// lineup is who takes part when several people do.
export function drawDialog(config:RaceConfig,lineup?:Lineup){
  const {me,names,looks,humans}=lineup??soloLineup()
  const {grid,rolls}=drawGrid(config.seed,config.cars.length)
  config.grid=grid
  const dialog=document.createElement('dialog')
  dialog.id='gridDraw'
  dialog.classList.toggle('pack',config.mode==='chaos')
  dialog.setAttribute('aria-label','起跑抽籤')
  dialog.innerHTML=`<h2>起跑抽籤</h2><small>點數高的先出發 · 同點加骰 · ${config.mode==='chaos'?'前四位排前排':'由外往內排列'}</small>
    <ol>${grid.map((slot,id)=>`<li${id===me?' class="mine"':''} style="--car:${lineup?looks[id]?.paint.colors.body??stockColors[id]:colors[id]}">
      <strong class="who"><span>${html(names[id])}</span><span class="tag">${id===me?'（你）':humans?.[id]===false?'（電腦）':''}</span></strong>
      <span>${rolls[id].map(die).join('')}</span>
      <b>第 ${slot+1} ${config.mode==='chaos'?'位':'道'}</b></li>`).join('')}</ol>
    <button>跳過抽籤</button><p class="receiving" role="status" hidden></p>`
  main.append(dialog)
  const rows=Array.from(dialog.querySelectorAll('li'))
  const reveal=()=>{
    dialog.classList.add('revealed')
    rows.forEach((row,id)=>row.style.order=String(grid[id]))
  }
  return {dialog,reveal}
}
export function showDraw(config:RaceConfig,start:StartRace,lineup?:Lineup){
  if(config.cars.length===1)return start(config,true,lineup)
  const {dialog,reveal}=drawDialog(config,lineup),button=dialog.querySelector('button')!
  const shown=window.setTimeout(()=>{
    reveal()
    button.textContent='立即出發'
  },650)
  const finish=window.setTimeout(()=>dialog.close(),2600)
  button.onclick=()=>dialog.close()
  dialog.onclose=()=>{
    clearTimeout(shown)
    clearTimeout(finish)
    dialog.remove()
    start(config,true,lineup)
  }
  dialog.showModal()
}
