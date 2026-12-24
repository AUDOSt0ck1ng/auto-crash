import {main} from './chrome'

// A dialog that lasts until it closes. Texts are HTML: names in them have to be escaped.
export function openDialog(className:string,label:string,html:string,{fixed=false}={}){
  const dialog=document.createElement('dialog')
  dialog.className=className
  dialog.setAttribute('aria-label',label)
  dialog.innerHTML=html
  // A fixed one goes only when the game closes it.
  if(fixed)dialog.oncancel=e=>e.preventDefault()
  dialog.addEventListener('close',()=>dialog.remove())
  main.append(dialog)
  dialog.showModal()
  return dialog
}
export function notice(text:string){
  const dialog=openDialog('notice',text,'<strong></strong><button class="go">好啦</button>')
  dialog.querySelector('strong')!.textContent=text
  dialog.querySelector('button')!.onclick=()=>dialog.close()
  return dialog
}
