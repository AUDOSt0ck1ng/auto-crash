import {animalThumbOf,findAnimal,keepThumb} from './animalCard.ts'
import {isBuiltIn,riders,type BuiltInRider,type Rider} from './riders.ts'

// The built-in animals share one picture, in the order of the list. tools/pets/thumbs.mjs draws it.
const order=Object.keys(riders)
export const thumbColumns=8,thumbRows=Math.ceil(order.length/thumbColumns)
export function thumbCell(id:BuiltInRider){
  const i=order.indexOf(id)
  return {x:i%thumbColumns,y:Math.floor(i/thumbColumns)}
}
export function riderThumb(id:Rider):HTMLElement{
  const thumb=document.createElement('span')
  thumb.className='riderThumb'
  thumb.setAttribute('aria-hidden','true')
  const show=(url:string)=>{thumb.style.backgroundImage=`url("${url}")`}
  if(isBuiltIn(id)){
    const {x,y}=thumbCell(id)
    show(import.meta.env.BASE_URL+'pets/thumbs.webp')
    thumb.style.backgroundSize=`${thumbColumns*100}% ${thumbRows*100}%`
    thumb.style.backgroundPosition=`${x*100/(thumbColumns-1)}% ${y*100/(thumbRows-1)}%`
    return thumb
  }
  const card=findAnimal(id),kept=animalThumbOf(id)
  if(!card){
    thumb.classList.add('missing')
    thumb.textContent='?'
  }else if(kept?.startsWith('data:image/'))show(kept)
  else void import('../rendering/vehicles/animalThumbs').then(async({animalThumb})=>{
    const url=await animalThumb(card)
    show(url)
    await keepThumb(id,url)
  }).catch(error=>console.warn('動物縮圖無法產生或儲存',error))
  return thumb
}
