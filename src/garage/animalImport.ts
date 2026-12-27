import {alreadyCollected,installAnimal,maxAnimalBytes,parseAnimalCard,riderOf,type AnimalCard} from './animalCard'
import {openAnimal} from './animalModel'
import type {CustomRider} from './riders'

function pickFile(){
  const input=document.createElement('input')
  input.type='file'
  input.accept='.json,application/json'
  return new Promise<File|undefined>(resolve=>{
    input.onchange=()=>resolve(input.files?.[0])
    input.oncancel=()=>resolve(undefined)
    input.click()
  })
}
async function readFile(file:File){
  if(file.size>maxAnimalBytes)throw Error('檔案超過 80 KB。')
  let raw:unknown
  try{raw=JSON.parse(await file.text())}catch{throw Error('檔案內容不是 JSON。')}
  return validate(raw)
}
async function validate(raw:unknown){
  const card=parseAnimalCard(raw)
  await openAnimal(card)
  // It can keep every rule and still not load, and nobody would ever see it on a car.
  const {animalModel}=await import('../rendering/rider')
  try{await animalModel(card)}catch(cause){throw Error('遊戲無法開啟這個動物模型。',{cause})}
  return {card,owned:alreadyCollected(card)}
}

export async function importCommunityAnimal(raw:AnimalCard){
  const {card,owned}=await validate(raw)
  return preview(card,owned)
}

type Missing={id:CustomRider,name:string}
// Shows the animal before it is collected. ride tells whether it also takes the seat.
function preview(card:AnimalCard,owned:boolean,missing?:Missing){
  const id=riderOf(card),other=missing&&missing.id!==id,dialog=document.createElement('dialog')
  dialog.className='animalPreview'
  dialog.setAttribute('aria-label','匯入動物')
  dialog.innerHTML=`<div class="animalHead"><strong>匯入動物</strong><button type="button" class="close" aria-label="關閉">×</button></div>
    <p class="notThis" hidden></p>
    <div class="animalAbout"><canvas tabindex="0" role="img"></canvas><div><h3></h3><small></small><p></p></div></div>
    <p class="animalError" role="alert"></p>
    <div class="animalActions"><button type="button" class="close">取消</button><button type="button" class="keep">只收藏</button><button type="button" class="go"></button></div>`
  const el=<E extends HTMLElement>(selector:string)=>dialog.querySelector<E>(selector)!
  const canvas=el<HTMLCanvasElement>('canvas'),go=el('.go'),keep=el('.keep')
  canvas.setAttribute('aria-label',card.name+'，拖曳或按左右鍵旋轉')
  el('h3').textContent=card.name
  el('.animalAbout small').textContent=card.author&&'作者：'+card.author
  el('.animalAbout p').textContent=[owned&&'這隻已經在你的收藏裡。',card.description].filter(Boolean).join('\n')
  if(other){
    el('.notThis').hidden=false
    el('.notThis').textContent='這不是缺少的「'+missing.name+'」'
  }
  go.textContent=other?'改坐這隻':owned?'上車':'加入並上車'
  keep.hidden=owned
  dialog.onkeydown=e=>e.stopPropagation()
  document.body.append(dialog)
  dialog.showModal()
  go.focus()
  let stop:(()=>void)|undefined
  void import('../rendering/animalThumbs').then(({showAnimal})=>showAnimal(canvas,card)).then(close=>{
    if(dialog.open)stop=close
    else close()
  }).catch(error=>console.warn('動物預覽無法顯示',error))
  return new Promise<{id:CustomRider,ride:boolean}|undefined>(resolve=>{
    let result:{id:CustomRider,ride:boolean}|undefined
    async function save(ride:boolean){
      dialog.inert=true
      try{
        await installAnimal(card)
        result={id,ride}
        dialog.close()
      }catch(error){el('.animalError').textContent=error instanceof Error?error.message:String(error)}
      finally{dialog.inert=false}
    }
    go.onclick=()=>void save(true)
    keep.onclick=()=>void save(false)
    dialog.querySelectorAll<HTMLButtonElement>('.close').forEach(button=>{button.onclick=()=>dialog.close()})
    dialog.onclose=()=>{
      stop?.()
      dialog.remove()
      resolve(result)
    }
  })
}
// Has to be called right from a click, or the browser will not open its file dialog. Undefined when the player gives up.
export async function importAnimal({missing}:{missing?:Missing}={}):Promise<{id:CustomRider,ride:boolean}|undefined>{
  const file=await pickFile()
  if(!file)return
  let read:Awaited<ReturnType<typeof readFile>>
  try{read=await readFile(file)}
  catch(error){throw Error('無法匯入「'+file.name+'」：'+(error instanceof Error?error.message:String(error)),{cause:error})}
  return preview(read.card,read.owned,missing)
}
