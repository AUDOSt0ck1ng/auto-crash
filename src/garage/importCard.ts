import {cardTypes,readAnyFile,type Found} from './anyCard'
import {cardPane,type Outcome,type Seat} from './cardPane'
import {ownedCheck} from './keepCard'

// Has to be called right from a click, or the browser will not open its file dialog.
export function pickFile(){
  const input=document.createElement('input')
  input.type='file'
  input.accept='.json,application/json'
  return new Promise<File|undefined>(resolve=>{
    input.onchange=()=>resolve(input.files?.[0])
    input.oncancel=()=>resolve(undefined)
    input.click()
  })
}
export async function readPicked(file:File):Promise<Found>{
  try{return await readAnyFile(file)}
  catch(error){throw Error('無法匯入「'+file.name+'」：'+(error instanceof Error?error.message:String(error)),{cause:error})}
}
export const recognised=(found:Found)=>'認出來了：'+cardTypes[found.type]

// Takes a file of any kind, shows what it is, and keeps it when the player agrees.
// Resolves with nothing when they do not. Call it right from a click.
export async function importCard({seat}:{seat?:Seat}={}):Promise<Outcome|undefined>{
  const first=await pickFile()
  if(!first)return
  const dialog=document.createElement('dialog')
  dialog.className='cardImport'
  dialog.setAttribute('aria-labelledby','cardImportTitle')
  dialog.innerHTML=`<div class="galleryHead"><strong id="cardImportTitle">匯入檔案</strong><button type="button" class="close" aria-label="關閉" title="關閉">×</button></div>
    <p class="paneNote" role="status"></p><div class="cardPane"></div>
    <div class="importActions"><button type="button" class="cancel">取消</button><button type="button" class="another">選其他檔案</button></div>`
  const el=<E extends HTMLElement>(selector:string)=>dialog.querySelector<E>(selector)!
  const status=el('[role=status]')
  let outcome:Outcome|undefined,stop:(()=>void)|undefined,turn=0
  async function show(file:File){
    const mine=++turn
    stop?.()
    stop=undefined
    el('.cardPane').replaceChildren()
    status.className='paneNote'
    status.textContent='讀取中…'
    try{
      const found=await readPicked(file),owned=(await ownedCheck(found.type==='caster'))(found)
      if(mine!==turn||!dialog.open)return
      status.classList.add('good')
      status.textContent=recognised(found)
      stop=cardPane(el('.cardPane'),found,{seat,owned,done(made){
        outcome=made
        dialog.close()
      }})
    }catch(error){
      if(mine!==turn)return
      status.classList.add('bad')
      status.textContent=error instanceof Error?error.message:String(error)
    }
  }
  el('.another').onclick=async()=>{
    const file=await pickFile()
    if(file)await show(file)
  }
  el('.close').onclick=el('.cancel').onclick=()=>dialog.close()
  dialog.onkeydown=e=>e.stopPropagation()
  document.body.append(dialog)
  dialog.showModal()
  void show(first)
  return new Promise(resolve=>{
    dialog.onclose=()=>{
      stop?.()
      dialog.remove()
      resolve(outcome)
    }
  })
}
