import {teamOf} from './chaos.ts'
import {parsePaint,type Model,type Paint} from '../garage/paint.ts'
import {isStarter} from '../garage/looks.ts'
import {parseSkinCard,type SkinCard} from '../garage/skinCard.ts'
import type {RaceRecord} from '../history/history.ts'
import {names} from './names.ts'

export * from './names.ts'
export {seatPlayers} from './seats.ts'

// How a car looks. card is the skin of another player, which this browser has not collected.
export type Look={paint:Paint,card?:SkinCard}
// Who is in the race. me is the own car, or -1 for a spectator. humans is only there when several people take part.
export type Lineup={me:number,names:string[],looks:(Look|undefined)[],humans?:boolean[]}

export const soloLineup=(paint?:Paint):Lineup=>({me:0,names:[...names],looks:paint?[{paint}]:[]})

export function teamLabels({me}:Pick<Lineup,'me'>):[string,string]{
  if(me<0)return ['藍隊','紅隊']
  return teamOf(me)===0?['我方','敵方']:['敵方','我方']
}

export const maxLook=400*1024
// Checks the look another player sent. It is only ever drawn, never added to the own skins.
export function readLook(raw:unknown,model:Model):Look{
  if(!raw || typeof raw!=='object')throw Error('缺少造型')
  if(JSON.stringify(raw).length>maxLook)throw Error('造型過大')
  const {paint,card}=raw as Look
  if(card!==undefined){
    const skin=parseSkinCard(card)
    return {paint:parsePaint(paint,model,skin.id,skin),card:skin}
  }
  // Without its card the skin has to be one every browser has.
  if(paint?.skin!==undefined && !isStarter(paint.skin))throw Error('缺少造型卡')
  return {paint:parsePaint(paint,model,paint?.skin)}
}

export function lineupOf({players,look}:Pick<RaceRecord,'players'|'look'>):Lineup{
  if(!players)return soloLineup(look)
  const {me,names,humans}=players,looks:Lineup['looks']=[]
  if(look && me>=0){
    looks.length=me
    looks.fill(undefined)
    looks.push({paint:look})
  }
  return {me,names,looks,humans}
}
