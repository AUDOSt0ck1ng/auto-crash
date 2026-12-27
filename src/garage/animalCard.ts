import type {CustomRider} from './riders.ts'

// A rider somebody made: a GLB in the style of the built-in animals, gzipped and in base64.
export type AnimalCard={version:1,kind:'animal',id:string,revision:number,name:string,author:string,description:string,sway?:true,glb:string}
export const maxAnimalBytes=80*1024

function belongsElsewhere(raw:Record<string,unknown>){
  if(raw.type==='caster')return '這是主播卡，請在主播設定匯入。'
  if(raw.version===2&&raw.skin)return '這是車輛卡，請在車輛卡頁匯入。'
  if(raw.paintable&&raw.defaults)return '這是造型檔，請按「匯入造型」。'
}
// Checks the card itself. The model inside is checked by openAnimal, which has to unpack it.
export function parseAnimalCard(raw:unknown):AnimalCard{
  if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('請提供動物卡 JSON')
  const elsewhere=belongsElsewhere(raw as Record<string,unknown>)
  if(elsewhere)throw Error(elsewhere)
  const {version,kind,id,revision,name,author='',description='',sway,glb}=raw as Omit<AnimalCard,'sway'>&{sway?:unknown}
  if(kind!=='animal'||version!==1)throw Error('請選擇第 1 版動物卡')
  if(typeof id!=='string'||!/^[a-z0-9-]{1,64}$/.test(id)||!Number.isSafeInteger(revision)||revision<1||revision>999_999_999)
    throw Error('動物卡 ID 或版本無效')
  if(typeof name!=='string'||!name.trim()||name.length>40||typeof author!=='string'||author.length>40||
    typeof description!=='string'||description.length>200)throw Error('動物名稱限 1 至 40 字，作者限 40 字，簡介限 200 字')
  if(sway!==undefined&&typeof sway!=='boolean')throw Error('動物搖擺設定無效')
  if(typeof glb!=='string'||!/^[A-Za-z0-9+/]+={0,2}$/.test(glb))throw Error('動物卡缺少模型')
  const card:AnimalCard={version,kind,id,revision,name:name.trim(),author:author.trim(),description:description.trim(),...(sway&&{sway}),glb}
  if(new TextEncoder().encode(JSON.stringify(card)).length>maxAnimalBytes)throw Error('動物卡上限為 80 KB')
  return card
}
export const riderOf=({id,revision}:Pick<AnimalCard,'id'|'revision'>):CustomRider=>`pet:${id}@${revision}`
export const sameAnimal=(a:AnimalCard,b:AnimalCard)=>
  (['id','revision','name','author','description','sway','glb'] as const).every(key=>a[key]===b[key])
