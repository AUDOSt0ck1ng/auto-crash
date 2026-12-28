import {riderName} from './animalCard.ts'
import type {CarCard} from './carCard.ts'
import {findSkin,modelCatalog,type Model} from './looks.ts'
import {ridersOf} from './riders.ts'

export type CarEntry={id:string,card:CarCard}
export type CarFilter={text:string,model:Model|'',crew:''|'with'|'without',favorite:boolean}
export const noFilter:CarFilter={text:'',model:'',crew:'',favorite:false}

const wordsOf=(card:CarCard)=>[card.name,card.author,card.description,modelCatalog[card.model].spec.name,
  card.skin.name??findSkin(card.skin.id)?.name,...ridersOf(card).map(id=>riderName(id,card.animalNames))].join(' ').toLowerCase()

export function carMatches({id,card}:CarEntry,{text,model,crew,favorite}:CarFilter,favorites:ReadonlySet<string>){
  if(model&&card.model!==model||favorite&&!favorites.has(id))return false
  if(crew&&(ridersOf(card).length>0)!==(crew==='with'))return false
  const words=wordsOf(card)
  return text.trim().toLowerCase().split(/\s+/).every(word=>words.includes(word))
}
// How many cards each model in the collection would show with the other filters as they are.
export function modelCounts(entries:readonly CarEntry[],filter:CarFilter,favorites:ReadonlySet<string>){
  const counts=new Map<Model,number>()
  for(const entry of entries)
    counts.set(entry.card.model,(counts.get(entry.card.model)??0)+Number(carMatches(entry,{...filter,model:''},favorites)))
  return counts
}
