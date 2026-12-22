import '@fontsource/noto-sans-tc/500.css'
import '@fontsource/noto-sans-tc/700.css'
import '@fontsource/noto-sans-tc/900.css'
import '@fontsource/barlow-condensed/600.css'
import '@fontsource/barlow-condensed/700.css'
import '@fontsource/barlow-condensed/800-italic.css'
import '@fontsource/lilita-one/400.css'

// The interface looks the player can switch between; style.css keys each one off <html data-theme>.
export const themes=[
  {id:'pitwall',name:'轉播看板'},
  {id:'paddock',name:'賽事手冊'},
  {id:'toybox',name:'玩具盒'}
] as const
export type Theme=typeof themes[number]['id']
const key='autoCrash.theme'
const known=(value:unknown):value is Theme=>themes.some(t=>t.id===value)
function stored():Theme{
  try{
    const value=localStorage.getItem(key)
    return known(value)?value:'pitwall'
  }catch{
    return 'pitwall'
  }
}
export let theme=stored()
export function setTheme(next:Theme){
  theme=next
  document.documentElement.dataset.theme=next
  try{localStorage.setItem(key,next)}catch{}
}
setTheme(theme)
