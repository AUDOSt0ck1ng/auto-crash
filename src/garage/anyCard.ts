import {casterBytes,readCaster,type CasterText} from '../commentary/casterText.ts'
import {maxAnimalBytes,parseAnimalCard,type AnimalCard} from './animalCard.ts'
import {postJson} from './animalPost.ts'
import {maxCarBytes,unpackCar,type CarCard} from './carCard.ts'
import {maxSkinBytes,parseSkinCard,type SkinCard} from './skinCard.ts'

export type Found=
  {type:'car',card:CarCard,raw:CarCard,skin?:SkinCard}|
  {type:'skin',card:SkinCard}|
  {type:'animal',card:AnimalCard}|
  {type:'caster',card:CasterText}
export type CardType=Found['type']
export const cardTypes:Record<CardType,string>={car:'車輛卡',skin:'造型',animal:'動物卡',caster:'主播卡'}

const limits:Record<CardType,[number,string]>={
  car:[maxCarBytes,'56 KiB'],skin:[maxSkinBytes,'48 KiB'],animal:[maxAnimalBytes,'80 KB'],caster:[casterBytes,'24 KiB']
}
const maxFile=1024*1024
const record='這是比賽紀錄，請到「☰ → 比賽紀錄」匯入。'
const isObject=(value:unknown)=>!!value&&typeof value==='object'&&!Array.isArray(value)

// Only the content counts: file names, titles and categories can be changed by anybody.
function typeOf(raw:unknown):CardType{
  if(isObject(raw)){
    const {type,kind,version,skin,body,paintable,config,results}=raw as Record<string,unknown>
    if(isObject(config)&&Array.isArray(results))throw Error(record)
    if(type==='caster')return 'caster'
    if(kind==='animal')return 'animal'
    if(version===2&&isObject(skin))return 'car'
    if(version===1&&typeof body==='string'&&Array.isArray(paintable))return 'skin'
  }
  throw Error('認不出這是哪一種卡。可以匯入車輛卡、造型、動物卡和主播卡。')
}
export function readAny(raw:unknown,bytes:number):Found{
  const type=typeOf(raw),[limit,label]=limits[type]
  if(bytes>limit)throw Error(`這是${cardTypes[type]}，但超過 ${label} 上限。`)
  try{
    if(type==='caster')return {type,card:readCaster(raw)}
    if(type==='animal')return {type,card:parseAnimalCard(raw)}
    if(type==='skin')return {type,card:parseSkinCard(raw)}
    return {type,...unpackCar(raw),raw:raw as CarCard}
  }catch(error){
    throw Error(`這是${cardTypes[type]}，但內容有誤：${error instanceof Error?error.message:String(error)}`,{cause:error})
  }
}
export async function readAnyFile(file:Blob):Promise<Found>{
  if(await file.slice(0,2).text()==='PK')throw Error(record)
  if(file.size>maxFile)throw Error('檔案太大，不是遊戲的卡片。')
  let raw:unknown
  try{raw=JSON.parse(await file.text())}catch{throw Error('檔案內容不是 JSON，請確認下載是否完整。')}
  return readAny(raw,file.size)
}
export function readAnyPost(body:string):Found{
  const raw=postJson(body)
  return readAny(raw,new TextEncoder().encode(JSON.stringify(raw)).length)
}
