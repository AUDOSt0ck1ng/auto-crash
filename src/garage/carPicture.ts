import {carPaint,missingAnimals,type CarCard} from './carCard'
import type {Paint} from './paint'
import {pictureCar} from '../rendering/scene'

// Pictures for the catalogue, drawn when first seen and kept until the page closes.
const kept=new Map<string,string>()
let queue:Promise<unknown>=Promise.resolve()
// One after the other. Resolves with nothing when it is no longer wanted by the time it is its turn.
export function paintPicture(paint:Paint,key:string,wanted:()=>boolean):Promise<string|undefined>{
  const picture=queue.then(async()=>{
    if(!wanted())return
    let url=kept.get(key)
    if(!url)kept.set(key,url=await pictureCar(paint))
    return url
  })
  queue=picture.catch(()=>{})
  return picture
}
export function carPicture(card:CarCard,wanted:()=>boolean){
  const paint=carPaint(card)
  return paintPicture(paint,JSON.stringify([paint,card.skin.revision,missingAnimals(card)]),wanted)
}
