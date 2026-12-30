import type {Card} from '../commentary/casterStore.ts'
import {casterHome,keepCaster} from '../commentary/keepCaster.ts'
import {alreadyCollected,installAnimal,riderOf} from './animalCard.ts'
import type {Found} from './anyCard.ts'
import {nameAnimals,parseCarCard,type CarCard} from './carCard.ts'
import type {CarEntry} from './carFilter.ts'
import {loadCars,storeCar} from './carStore.ts'
import {findSkin} from './looks.ts'
import type {CustomRider} from './riders.ts'
import {installSkin,sameSkin,uninstallSkin,type SkinCard} from './skinCard.ts'

export type Kept={type:'car',entry:CarEntry}|{type:'skin',card:SkinCard}|{type:'animal',id:CustomRider}|{type:'caster',card:Card}

async function keepCar(card:CarCard,skin?:SkinCard):Promise<Kept>{
  const fresh=!!skin&&!findSkin(skin.id)
  if(skin)await installSkin(skin)
  try{return {type:'car',entry:await storeCar(nameAnimals(card))}}
  catch(error){
    // Do not leave a skin behind that came for a car nobody has.
    if(fresh)await uninstallSkin(skin.id)
    throw error
  }
}
async function keep(found:Found):Promise<Kept>{
  if(found.type==='car')return keepCar(found.card,found.skin)
  if(found.type==='caster')return {type:'caster',card:await keepCaster(found.card)}
  if(found.type==='animal'){
    await installAnimal(found.card)
    return {type:'animal',id:riderOf(found.card)}
  }
  await installSkin(found.card)
  return {type:'skin',card:found.card}
}
const listeners=new Set<(kept:Kept)=>void>()
// Heard for every card that is stored, also when whoever asked for it has closed since. Returns how to stop.
export function onKept(listener:(kept:Kept)=>void){
  listeners.add(listener)
  return ()=>{listeners.delete(listener)}
}
const busy=new WeakMap<Found,Promise<Kept>>()
// Puts a card in the collection it belongs to. Asking twice for the same one keeps it once.
export function keepCard(found:Found):Promise<Kept>{
  let kept=busy.get(found)
  if(!kept){
    kept=keep(found).then(made=>{
      for(const listener of listeners)listener(made)
      return made
    })
    busy.set(found,kept)
    kept.catch(()=>busy.delete(found))
  }
  return kept
}

const carText=(card:CarCard)=>JSON.stringify(parseCarCard(nameAnimals(card)))
const casterText=({name,persona,gags}:{name:string,persona:string,gags:string[]})=>JSON.stringify([name,persona,gags])
// Reads the collections once and tells which cards are already there. Casters come from the dev server and can be left out.
export async function ownedCheck(casters=true):Promise<(found:Found)=>boolean>{
  const [cars,people]=await Promise.all([
    loadCars().then(({entries})=>new Set(entries.map(({card})=>carText(card))),()=>new Set<string>()),
    casters?casterHome().then(status=>new Set(status?.cards.map(casterText))):new Set<string>()
  ])
  return found=>{
    if(found.type==='car')return cars.has(carText(found.card))
    if(found.type==='caster')return people.has(casterText(found.card))
    if(found.type==='skin'){
      const own=findSkin(found.card.id)
      return !!own&&sameSkin(own,found.card)
    }
    try{return alreadyCollected(found.card)}
    catch{return false}
  }
}
