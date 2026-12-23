import {random} from '../game/race.ts'

// Resolve ties within their original group. Only grid goes into RaceConfig.
export function drawGrid(seed:number,count:number){
  const rng=random(seed^0x47524944)
  const rolls=Array.from({length:count},():number[]=>[])
  const grid=Array<number>(count)
  function rank(ids:number[],slot:number){
    if(ids.length===1){
      grid[ids[0]]=slot
      return
    }
    const groups=Array.from({length:6},():number[]=>[])
    for(const id of ids){
      const face=1+Math.floor(rng()*6)
      rolls[id].push(face)
      groups[6-face].push(id)
    }
    for(const group of groups){
      if(group.length)rank(group,slot)
      slot+=group.length
    }
  }
  rank(rolls.map((_,id)=>id),0)
  return {grid,rolls}
}
