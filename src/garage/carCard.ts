import {installed,parseSkinCard,type SkinCard} from './skinCard.ts'
import {defaultPaint,parsePaint,type Paint} from './paint.ts'

export type CarCard={version:1,name:string,author:string,description:string,paint:Paint,definition?:SkinCard,special?:Paint,specialOriginal?:Paint,applied?:boolean}
export function parseCarCard(raw:unknown):CarCard{
  if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('請提供車輛卡 JSON')
  const {version,name,author='',description='',paint,special,specialOriginal,applied}=raw as CarCard
  if(version!==1)throw Error('不支援的車輛卡版本')
  if(typeof name!=='string'||!name.trim()||name.length>40)throw Error('請輸入 1 至 40 字的車名')
  if(typeof author!=='string'||author.length>40||typeof description!=='string'||description.length>200)
    throw Error('作者限 40 字，簡介限 200 字')
  const base=parsePaint(paint)
  const card:CarCard={version,name:name.trim(),author:author.trim(),description:description.trim(),paint:base}
  // Older cards stored only the visible paint.
  if(base.skin){
    card.paint=defaultPaint(base.model)
    card.special=base
    card.applied=true
  }else if(special!==undefined){
    const embedded=(raw as CarCard).definition
    const definition=embedded===undefined?installed(special?.skin??''):parseSkinCard(embedded)
    const look=parsePaint(special,base.model,special?.skin,definition)
    if(definition)card.definition=definition
    if(!look.skin||look.model!==base.model)throw Error('造型不屬於這張車輛卡')
    card.special=look
    if(specialOriginal!==undefined)card.specialOriginal=parsePaint(specialOriginal,base.model,look.skin,definition)
    card.applied=applied===true
  }
  return card
}
