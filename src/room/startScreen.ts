import {maxName,html} from '../game/names'
import {main,ui} from '../ui/chrome'
import {openDialog} from '../ui/dialog'
import {codeLength,readCode} from './protocol'
import {playerName,rememberName} from './memory'

type Choices={alone:()=>void,create:()=>void,join:()=>void,back?:{code:string,go:()=>void}}
// The first thing on opening the game. Everything else is a click away from here.
export function startScreen({alone,create,join,back}:Choices){
  const choice=(id:string,title:string,note:string)=>`<button id="${id}"><span><b>${title}</b><small>${note}</small></span>${ui.go}</button>`
  main.innerHTML=`<div class="start"><section class="startPanel">
    <header class="startTitle"><i aria-hidden="true"></i><h1>AUTO CRASH</h1><small>全自動肇事</small></header>
    <nav class="startChoices" aria-label="開始">
      ${back?choice('goBack',`回到房間 ${back.code}`,'你的座位和零件還在'):''}
      ${choice('goAlone','自己開','和電腦比，馬上選車出賽')}
      ${choice('goCreate','建立房間','當房主，找朋友進來')}
      ${choice('goJoin','加入房間','輸入朋友給的房號')}
    </nav></section></div>`
  const on=(id:string,run:()=>void)=>{
    const button=main.querySelector<HTMLButtonElement>('#'+id)
    if(button)button.onclick=run
  }
  on('goAlone',alone)
  on('goCreate',create)
  on('goJoin',join)
  if(back)on('goBack',back.go)
}

type Friends={create?:()=>void,join?:(code:string)=>void,code?:string}
// Asks for a name, and whether to open a room or which one to join. Leaves out what is not offered.
export function friendsDialog({create,join,code}:Friends){
  const both=create && join,known=!create && code
  const dialog=openDialog('friends','和朋友一起玩',`<form method="dialog">
    <div class="friendsHead"><strong>${both?'和朋友一起玩':create?'建立房間':known?`加入房間 ${code}`:'加入房間'}</strong><button type="button" class="plain" id="friendsCancel">取消</button></div>
    <label>大家會看到的名字<input id="playerName" autocomplete="nickname" maxlength="${maxName*2}" value="${html(playerName())}"></label>
    <div class="friendsWays${both?'':' one'}">
      ${create?`<section>${both?'<b>我來開房間</b><p>沿用你現在選的模式和賽道，進去再改也行。</p>':''}<button class="go" value="create">建立房間${ui.go}</button></section>`:''}
      ${join?`<section>${both?'<b>朋友給我房號</b>':''}
        ${known?'':`<label>${codeLength} 個字的房號<input id="roomCode" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="${codeLength+4}"></label>`}
        <button value="join"${both?'':' class="go"'}>加入${both?'':ui.go}</button></section>`:''}
    </div><p class="problem" role="alert"></p></form>`)
  const name=dialog.querySelector<HTMLInputElement>('#playerName')!,codeBox=dialog.querySelector<HTMLInputElement>('#roomCode')
  const problem=dialog.querySelector('.problem')!
  if(codeBox && code)codeBox.value=code
  if(codeBox && name.value)codeBox.focus()
  else name.focus()
  dialog.querySelector<HTMLButtonElement>('#friendsCancel')!.onclick=()=>dialog.close()
  // Enter in the code box joins, and in the name box takes the first way there is.
  codeBox?.addEventListener('keydown',e=>{
    if(e.key!=='Enter')return
    e.preventDefault()
    dialog.querySelector<HTMLButtonElement>('[value=join]')!.click()
  })
  dialog.querySelector('form')!.onsubmit=e=>{
    e.preventDefault()
    const way=(e.submitter as HTMLButtonElement|null)?.value
    rememberName(name.value)
    if(!playerName()){
      problem.textContent='先取個名字，朋友才認得你'
      return name.focus()
    }
    if(way==='create'){
      dialog.close()
      return create!()
    }
    const wanted=known?code:readCode(codeBox!.value)
    if(!wanted){
      problem.textContent=`房號是 ${codeLength} 個英文字母或數字，請再看一次朋友給的房號`
      return codeBox!.focus()
    }
    dialog.close()
    join!(wanted)
  }
  return dialog
}
