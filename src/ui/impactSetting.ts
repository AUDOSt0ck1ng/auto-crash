// The 撞擊特效 switch: freeze, stronger shake, sparks and flash on hard crashes. On unless the player
// turned it off; kept the way the interface style is.
const key='autoCrash.impactFx'
export function readImpactFx(storage:Pick<Storage,'getItem'>|undefined=globalThis.localStorage){
  try{return storage?.getItem(key)!=='off'}catch{return true}
}
export let impactFx=readImpactFx()
export function setImpactFx(on:boolean){
  impactFx=on
  try{localStorage.setItem(key,on?'on':'off')}catch{}
}
