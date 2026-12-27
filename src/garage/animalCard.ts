import {changeAnimal,deleteAnimal,readAnimals,type StoredAnimal} from './animalStorage.ts'
import {isBuiltIn,riders,type CustomRider,type Rider} from './riders.ts'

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

type Owned={card:AnimalCard,thumb?:string}
const library=new Map<string,Owned>()
export const animals=():readonly AnimalCard[]=>[...library.values()].map(({card})=>card)
export const findAnimal=(id:string)=>library.get(id)?.card
export const hasRider=(id:Rider)=>isBuiltIn(id)||library.has(id)
// Names of animals deleted since the page opened: their seats still show them.
const deleted=new Map<string,string>()
export const knownName=(id:CustomRider)=>findAnimal(id)?.name??deleted.get(id)
// Stored animals that cannot be read, with what is left of their names. They can only be deleted, or replaced by importing them again.
const damaged=new Map<CustomRider,string>()
export const damagedAnimals=():readonly CustomRider[]=>[...damaged.keys()]
// A stored card, unless it is damaged.
function readStored({key,card:raw}:StoredAnimal){
  try{
    const card=parseAnimalCard(raw)
    if(riderOf(card)===key)return card
  }catch{ /* One damaged record must not hide the others. */ }
}
// names are what a car card remembers of animals this browser may not have.
export function riderName(id:Rider,names?:Partial<Record<string,string>>){
  if(isBuiltIn(id))return riders[id]
  const card=findAnimal(id)
  if(!card)return names?.[id]??deleted.get(id)??(damaged.get(id)||id.slice('pet:'.length))
  return card.revision>1?`${card.name}（第 ${card.revision} 版）`:card.name
}
export const animalThumbOf=(id:CustomRider)=>library.get(id)?.thumb

const taken=({id,name}:AnimalCard)=>Error(`ID「${id}」已被你收藏的另一隻動物「${name}」使用，請更換動物卡的 ID 再匯入。`)
// Throws when another animal has the same ID and revision.
export function alreadyCollected(card:AnimalCard){
  const own=findAnimal(riderOf(card))
  if(own&&!sameAnimal(own,card))throw taken(own)
  return !!own
}
export async function installAnimal(card:AnimalCard,persist=true):Promise<'added'|'owned'>{
  if(alreadyCollected(card))return 'owned'
  const key=riderOf(card)
  let found:Owned|undefined
  if(persist){
    let clash:AnimalCard|undefined
    try{
      await changeAnimal(key,stored=>{
        const own=stored&&readStored(stored)
        clash=own&&!sameAnimal(own,card)?own:undefined
        found=own&&stored
        return own?undefined:{key,card}
      })
    }catch(error){throw Error('沒有收藏成功，請檢查瀏覽器的儲存空間。',{cause:error})}
    if(clash)throw taken(clash)
  }
  damaged.delete(key)
  library.set(key,{card,thumb:found?.thumb})
  return found?'owned':'added'
}
export async function uninstallAnimal(id:CustomRider){
  await deleteAnimal(id)
  const name=knownName(id)
  if(name)deleted.set(id,name)
  library.delete(id)
  damaged.delete(id)
}
export async function keepThumb(id:CustomRider,thumb:string){
  const own=library.get(id)
  if(!own)return
  own.thumb=thumb
  await changeAnimal(id,stored=>stored&&{...stored,thumb})
}
export async function restoreAnimals(){
  library.clear()
  deleted.clear()
  damaged.clear()
  try{
    for(const stored of await readAnimals()){
      const card=readStored(stored),{thumb}=stored
      if(card)library.set(stored.key,{card,...(typeof thumb==='string'&&{thumb})})
      else{
        const name:unknown=stored.card?.name
        damaged.set(stored.key as CustomRider,typeof name==='string'?name.trim().slice(0,40):'')
      }
    }
  }catch(error){console.warn('自製動物無法讀取，內建動物照常可用',error)}
}
