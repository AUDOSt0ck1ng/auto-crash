import {teamOf} from './chaos.ts'
import {defaultPaint,parsePaint,type Model,type Paint} from '../garage/paint.ts'
import {isStarter} from '../garage/looks.ts'
import {parseSkinCard,type SkinCard} from '../garage/skinCard.ts'
import {parseAnimalCard,riderOf,type AnimalCard} from '../garage/animalCard.ts'
import {maxCrew,ridersOf} from '../garage/riders.ts'
import type {CarStory} from '../garage/carStory.ts'
import type {RaceRecord} from '../history/history.ts'
import {names} from './names.ts'

export * from './names.ts'
export {moveSeat,seatPlayers} from './seats.ts'

// How a car looks. card is the skin of another player, which this browser has not collected. So are animals,
// which only the own car leaves out: its animals are in the own collection. story is what the own car card says.
export type Look={paint:Paint,card?:SkinCard,animals?:AnimalCard[],story?:CarStory}
// Who is in the race. me is the own car, or -1 for a spectator. humans is only there when several people take part.
export type Lineup={me:number,names:string[],looks:(Look|undefined)[],humans?:boolean[]}

// me is the seat of the player, who picks a team in chaos races.
export const soloLineup=(paint?:Paint,story?:CarStory,me=0):Lineup=>({me,names:[...names],
  looks:paint?[...Array<undefined>(me).fill(undefined),{paint,...story&&{story}}]:[]})

export function teamLabels({me}:Pick<Lineup,'me'>):[string,string]{
  if(me<0)return ['藍隊','紅隊']
  return teamOf(me)===0?['我方','敵方']:['敵方','我方']
}

export const maxLook=400*1024
// The animals that ride on the car, each once. Their models are checked when they are drawn.
function readAnimals(raw:unknown,paint:Paint){
  const aboard=new Set<string>(ridersOf(paint)),found:AnimalCard[]=[]
  for(const value of Array.isArray(raw)?raw.slice(0,maxCrew):[]){
    try{
      const card=parseAnimalCard(value)
      if(aboard.delete(riderOf(card)))found.push(card)
    }catch{ /* One broken animal leaves its seat empty. */ }
  }
  return found
}
// Checks the look another player sent. It is only ever drawn, never added to the own skins.
export function readLook(raw:unknown,model:Model):Look{
  if(!raw || typeof raw!=='object')throw Error('缺少造型')
  if(JSON.stringify(raw).length>maxLook)throw Error('造型過大')
  const {paint,card,animals}=raw as Look
  if(card!==undefined){
    const skin=parseSkinCard(card)
    const checked=parsePaint(paint,model,skin.id,skin)
    return {paint:checked,card:skin,animals:readAnimals(animals,checked)}
  }
  // Without its card the skin has to be one every browser has.
  if(paint?.skin!==undefined && !isStarter(paint.skin))throw Error('缺少造型卡')
  const checked=parsePaint(paint,model,paint?.skin)
  return {paint:checked,animals:readAnimals(animals,checked)}
}

// Whoever never painted their car gets the colour of their seat, or a room full of new players would be all red.
export function inSeatColor(look:Look,color:string):Look{
  const {paint}=look,{model,skin,colors}=paint
  if(look.card || (skin!==undefined && !isStarter(skin)))return look
  const stock=defaultPaint(model,skin).colors
  if(JSON.stringify(Object.entries(colors).sort())!==JSON.stringify(Object.entries(stock).sort()))return look
  return {...look,paint:{...paint,colors:{...colors,body:color}}}
}
export function lineupOf({players,look,story,me:seat}:Pick<RaceRecord,'players'|'look'|'story'|'me'>):Lineup{
  if(!players)return soloLineup(look,story,seat)
  const {me,names,humans}=players,looks:Lineup['looks']=[]
  if(look && me>=0){
    looks.length=me
    looks.fill(undefined)
    looks.push({paint:look,...story&&{story}})
  }
  return {me,names,looks,humans}
}
