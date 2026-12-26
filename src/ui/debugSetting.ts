// Whether the race screen offers the debug tools (telemetry table, hitboxes, the D key). Off unless switched on
// in the menu. Each player's own choice: never sent to a room.
const key='autoCrash.debug'
function stored(){
  try{
    return localStorage.getItem(key)==='on'
  }catch{
    return false
  }
}
export let debugTools=stored()
export function setDebugTools(on:boolean){
  debugTools=on
  try{localStorage.setItem(key,on?'on':'off')}catch{}
}
// The menu row that switches it, next to the speed blur.
export const debugRow=()=>`<div class="toggleRow"><small>Debug 工具</small><button id="debugTools" aria-pressed="${debugTools}" aria-label="Debug 工具開關">${debugTools?'開':'關'}</button></div>`
export function wireDebug(root:ParentNode){
  const button=root.querySelector<HTMLButtonElement>('#debugTools')
  if(!button)return
  button.onclick=()=>{
    setDebugTools(!debugTools)
    button.setAttribute('aria-pressed',String(debugTools))
    button.textContent=debugTools?'開':'關'
  }
}
