// Whether the chase view blurs its edges at speed. Each player's own choice: never sent to a room.
const key='autoCrash.speedBlur'
function stored(){
  try{
    return localStorage.getItem(key)!=='off'
  }catch{
    return true
  }
}
export let speedBlur=stored()
export function setSpeedBlur(on:boolean){
  speedBlur=on
  try{localStorage.setItem(key,on?'on':'off')}catch{}
}
// The menu row that switches it, next to the interface looks.
export const speedBlurRow=()=>`<div class="toggleRow"><small>速度模糊</small><button id="speedBlur" aria-pressed="${speedBlur}" aria-label="速度模糊開關">${speedBlur?'開':'關'}</button></div>`
export function wireSpeedBlur(root:ParentNode){
  const button=root.querySelector<HTMLButtonElement>('#speedBlur')
  if(!button)return
  button.onclick=()=>{
    setSpeedBlur(!speedBlur)
    button.setAttribute('aria-pressed',String(speedBlur))
    button.textContent=speedBlur?'開':'關'
  }
}
