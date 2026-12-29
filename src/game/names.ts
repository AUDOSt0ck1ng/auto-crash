// What cars and players are called. No DOM and no other modules here, so the room server can use it too.
// Racing uses the first four. In chaos races they are one team and the rest are the other.
export const names=['赤焰','海浪','芒果','葡萄','薄荷','櫻花','墨魚','薯條']
// The teams have the same names and the same order for everybody, wherever they sit.
export const teamNames=['藍隊','紅隊']

export const maxName=12
// Plain text on one line. Marks that reverse or hide text go, so nobody can pass for another player that way.
export function cleanName(raw:unknown){
  if(typeof raw!=='string')return ''
  const text=raw.slice(0,200).normalize('NFC').replace(/\s+/g,' ').replace(/\p{C}/gu,'').trim()
  return [...text].slice(0,maxName).join('').trim()
}
const entities:Record<string,string>={'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}
export const html=(text:string)=>text.replace(/[&<>"']/g,c=>entities[c])
