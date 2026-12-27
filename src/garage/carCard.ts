import {isCustom,readDriver,ridersOf,type CustomRider,type Driver} from './riders.ts'
import {findAnimal,hasRider,riderName,riderOf} from './animalCard.ts'
import {installed,skinRef,parseSkinCard,type SkinCard,type SkinRef} from './skinCard.ts'
import {isStarter,modelLooks,starterId,type Model} from './looks.ts'
import {defaultPaint} from './paint.ts'

type Reference={id:string}&Partial<Omit<SkinRef,'model'|'id'>>
// animalNames tells what a custom animal is called where nobody has collected it.
export type CarCard=Driver&{animalNames?:Partial<Record<CustomRider,string>>,version:2,name:string,author?:string,description?:string,model:Model,skin:Reference}

function reference(model:Model,value:unknown):Reference{
  if(!value||typeof value!=='object'||Array.isArray(value))throw Error('缺少造型資訊')
  const {id}=value as Reference
  if(id===starterId(model))return {id}
  if(isStarter(id))throw Error('造型與車款不符')
  const ref=skinRef({...value,model})
  return {id:ref.id,name:ref.name,revision:ref.revision,
    ...(ref.author&&{author:ref.author}),...(ref.sourceUrl&&{sourceUrl:ref.sourceUrl}),
    ...(ref.downloadUrl&&{downloadUrl:ref.downloadUrl})}
}

function readAnimalNames(value:unknown,driver:Driver):Pick<CarCard,'animalNames'>{
  if(value===undefined)return {}
  if(!value||typeof value!=='object'||Array.isArray(value))throw Error('動物名稱無效')
  const names=Object.entries(value).filter(([id])=>isCustom(id)&&ridersOf(driver).includes(id))
  if(names.some(([,name])=>typeof name!=='string'||!name.trim()||name.length>40))throw Error('動物名稱須為 1 至 40 字')
  return names.length?{animalNames:Object.fromEntries(names)}:{}
}
export function parseCarCard(raw:unknown):CarCard{
  if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('請提供車輛卡 JSON')
  const {version,name,author='',description='',model,skin}=raw as CarCard
  if(version!==2)throw Error('僅支援 v2 車輛卡')
  if(typeof model!=='string'||!Object.hasOwn(modelLooks,model))throw Error('無效的車款')
  if(typeof name!=='string'||!name.trim()||name.length>40)throw Error('請輸入 1 至 40 字的車名')
  if(typeof author!=='string'||author.length>40||typeof description!=='string'||description.length>200)
    throw Error('作者限 40 字，簡介限 200 字')
  const driver=readDriver(raw as CarCard)
  return {version,...driver,...readAnimalNames((raw as CarCard).animalNames,driver),name:name.trim(),...(author.trim()&&{author:author.trim()}),
    ...(description.trim()&&{description:description.trim()}),model,skin:reference(model,skin)}
}

export function carSkin(model:Model,id:string){
  const skin=installed(id)
  if(skin&&skin.model!==model)throw Error('造型與車款不符')
  return reference(model,skin??{id})
}

export function hasCarSkin({model,skin}:CarCard){
  if(skin.id===starterId(model))return true
  const local=installed(skin.id)
  return local?.model===model&&local.revision===skin.revision
}

export function carPaint(card:CarCard){
  if(!hasCarSkin(card))throw Error('缺少相符的造型或版本')
  return {...defaultPaint(card.model,card.skin.id),...readDriver(card)}
}

// Writes down the names of the animals collected here and keeps the names of the others.
export function nameAnimals(card:CarCard):CarCard{
  const names={...card.animalNames}
  for(const id of ridersOf(card)){
    const animal=isCustom(id)&&findAnimal(id)
    if(animal)names[riderOf(animal)]=animal.name
  }
  return Object.keys(names).length?{...card,animalNames:names}:card
}
export const missingAnimals=(card:CarCard)=>[...new Set(ridersOf(card))].filter(id=>!hasRider(id)).map(id=>riderName(id,card.animalNames))

// Local cards reference the library. A shared car carries the complete custom skin.
export const maxCarBytes=24*1024
export function packCar(card:CarCard):CarCard{
  if(!hasCarSkin(card))throw Error('找不到這張車輛卡的造型')
  return {...card,skin:installed(card.skin.id)??card.skin}
}
export function unpackCar(raw:unknown):{card:CarCard,skin?:SkinCard}{
  const card=parseCarCard(raw)
  if(card.skin.id===starterId(card.model))return {card}
  const skin=parseSkinCard((raw as CarCard).skin)
  if(skin.model!==card.model)throw Error('造型與車款不符')
  if(new TextEncoder().encode(JSON.stringify(skin)).length>16384)throw Error('造型卡上限為 16 KB')
  return {card,skin}
}
