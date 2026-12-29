

export const main=document.querySelector('main')!
export const teamColors=['#2f9bff','#ff4b4b']
export const teamNames=['藍隊','紅隊']
export const views=['自由跟拍','全場俯瞰']
// The same width as in phone.css and phoneRace.css, which fold away what a phone held upright has no room for.
const phone=matchMedia('(max-width:560px) and (orientation:portrait)')
export const onPhone=()=>phone.matches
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
  friends:glyph('<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.8a3.5 3.5 0 0 1 0 6.4M18 14.5a6.5 6.5 0 0 1 3.5 5.5"/>'),
  pause:glyph('<path d="M8 5v14M16 5v14"/>'),
  play:glyph('<path d="M7 4.5l12 7.5-12 7.5z"/>'),
  qr:glyph('<path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2M20 14v2M14 20h2M18 18h2v2"/>'),
  copy:glyph('<rect x="8" y="8" width="12" height="12" rx="1.5"/><path d="M16 8V4H4v12h4"/>'),
  check:glyph('<path d="M5 12.5l4.5 4.5L19 7.5"/>'),
  eye:glyph('<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>'),
  info:glyph('<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.5M12 7.5v.5"/>'),
  gear:glyph('<circle cx="12" cy="12" r="3"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1"/>'),
  bars:glyph('<path d="M4 6h16M4 12h10M4 18h13"/>'),
  close:glyph('<path d="M5 5l14 14M19 5L5 19"/>'),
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
