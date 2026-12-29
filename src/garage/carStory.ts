import type {CarCard} from './carCard.ts'
import {findAnimal} from './animalCard.ts'
import {findSkin,isStarter,type Model} from './looks.ts'
import type {Paint} from './paint.ts'
import {isBuiltIn,riders as builtIn,ridersOf} from './riders.ts'

// What a car card says about its car, for the casters. It goes into the race record, so a replay called
// again later still hears of the card that raced.
export type CarStory={name:string,about?:string}
// What the casters are told of the own car.
export type CarIntro={carName:string,about?:string,skin?:string,riders?:string[]}

// Casters only need the gist of a long description.
export const aboutLimit=50
const short=(text:string,limit:number)=>[...text.replace(/\s+/g,' ').trim()].slice(0,limit).join('')
// Undefined for anything that is no story, such as a damaged record.
export function readStory(value:unknown):CarStory|undefined{
  const {name,about}=(value??{}) as Partial<CarStory>
  if(typeof name!=='string' || !name.trim())return undefined
  const gist=typeof about==='string'?short(about,aboutLimit):''
  return {name:short(name,40),...gist&&{about:gist}}
}
const storyOf=({name,description}:Pick<CarCard,'name'|'description'>)=>readStory({name,about:description})

// The card in use, kept beside the skin it put on: skins are stored per model, without their card.
type Raced={card:string,skin:string,story?:CarStory}
type Store=Pick<Storage,'getItem'|'setItem'>
const key=(model:Model)=>'auto-crash.story.'+model
function raced(model:Model,storage:Store):Raced|undefined{
  try{return JSON.parse(storage.getItem(key(model))??'null')??undefined}catch{return undefined}
}
export function rememberStory(id:string,card:CarCard,storage:Store=localStorage){
  try{storage.setItem(key(card.model),JSON.stringify({card:id,skin:card.skin.id,story:storyOf(card)}))}
  catch{ /* The casters then fall back on the skin. */ }
}
// An edited card tells its new story from the next race on.
export function refreshStory(id:string,card:CarCard,storage:Store=localStorage){
  if(raced(card.model,storage)?.card===id)rememberStory(id,card,storage)
}
export function rememberedStory({model,skin}:Paint,storage:Store=localStorage){
  const found=raced(model,storage)
  return found && found.skin===skin?readStory(found.story):undefined
}

// Spoken names, so without the version the gallery shows. An animal nobody has here leaves its seat empty.
const animalsOn=(paint:Paint)=>ridersOf(paint).flatMap(id=>(isBuiltIn(id)?builtIn[id]:findAnimal(id)?.name)??[])

// Without a card, or on a card without a description, the skin's own words do.
export function introduce({paint,story}:{paint:Paint,story?:CarStory}):CarIntro|undefined{
  const skin=paint.skin===undefined || isStarter(paint.skin)?undefined:findSkin(paint.skin)
  const own=skin && storyOf(skin),told=story??own
  if(!told)return undefined
  const about=told.about??own?.about,riders=animalsOn(paint)
  return {carName:told.name,...about&&{about},...own && own.name!==told.name&&{skin:own.name},...riders.length>0&&{riders}}
}
