

export const main=document.querySelector('main')!
// Racing uses the first four. In chaos races they are the player's team and the rest are the rivals.
export const names=['赤焰','海浪','芒果','葡萄','薄荷','櫻花','墨魚','薯條']
export const teamNames=['我方','敵方']
export const teamColors=['#2f9bff','#ff4b4b']
export const views=['自由跟拍','全場俯瞰']
// Stroke icons for the garage chrome, drawn on a 24-unit grid.
const glyph=(path:string)=>`<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${path}</svg>`
export const ui={
  menu:glyph('<path d="M4 7h16M4 12h16M4 17h16"/>'),
  camera:glyph('<rect x="3" y="7" width="13" height="10" rx="1.5"/><path d="M16 11l5-3v8l-5-3"/>'),
  clock:glyph('<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>'),
  wrench:glyph('<path d="M21 6.5a6 6 0 0 1-7.7 7.7l-6.6 6.6a2.5 2.5 0 0 1-3.5-3.5l6.6-6.6A6 6 0 0 1 17.5 3l-4 4 3.5 3.5z"/>'),
  pin:glyph('<path d="M12 21s-7-6.5-7-12a7 7 0 0 1 14 0c0 5.5-7 12-7 12z"/><circle cx="12" cy="9" r="2.5"/>'),
  refresh:glyph('<path d="M20 12a8 8 0 1 1-2.3-5.6"/><path d="M20 4v5h-5"/>'),
  prev:glyph('<path d="M15 5l-7 7 7 7"/>'),
  next:glyph('<path d="M9 5l7 7-7 7"/>'),
  go:glyph('<path d="M5 5l7 7-7 7M12 5l7 7-7 7"/>'),
  mic:glyph('<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/>'),
  info:glyph('<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.5M12 7.5v.5"/>'),
  star:glyph('<path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9-4.3-4.1 5.9-.8z"/>')
}
export function toggleMenu(open?:boolean){
  const list=main.querySelector<HTMLElement>('#menuList'),button=main.querySelector('#menuButton')
  if(!list || !button)return false
  const show=open??list.hidden
  const changed=show===list.hidden
  list.hidden=!show
  button.setAttribute('aria-expanded',String(show))
  return changed
}
export const closeMenu=()=>toggleMenu(false)
document.addEventListener('pointerdown',e=>{
  if(!(e.target instanceof Node) || !main.querySelector('.menu')?.contains(e.target))closeMenu()
})
