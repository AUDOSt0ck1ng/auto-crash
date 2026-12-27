import {animals,riderOf} from '../garage/animalCard.ts'
import type {Paint} from '../garage/paint.ts'
import {ridersOf} from '../garage/riders.ts'
import type {SkinCard} from '../garage/skinCard.ts'
import {limits} from './protocol.ts'

const bytes=(value:unknown)=>new TextEncoder().encode(JSON.stringify(value)).length
// What the others need to draw the own car. Whatever is too large for the room is dropped, the animals first.
export function sharedLook(paint:Paint,card?:SkinCard,limit:number=limits.look):{look?:object,dropped?:'animals'|'look'}{
  const look={paint,...(card&&{card})},aboard=ridersOf(paint),used=animals().filter(animal=>aboard.includes(riderOf(animal)))
  if(used.length){
    const full={...look,animals:used}
    if(bytes(full)<=limit)return {look:full}
  }
  if(bytes(look)>limit)return {dropped:'look'}
  return {look,...(used.length>0&&{dropped:'animals' as const})}
}
