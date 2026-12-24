import type {RaceConfig} from '../game/race'
import {cleanName,names,readLook,seatPlayers,type Lineup} from '../game/lineup'
import type {CarConfig} from '../game/vehicles'
import {defaultPaint,type Paint} from '../garage/paint'
import {bodyShell,findSkin,starterId} from '../garage/looks'
import {playerLook} from '../garage/paintEditor'

type Person={name:string,model:CarConfig['model'],body:string,rider?:Paint['rider'],own?:boolean}
// Names a real room could bring: short, twelve wide letters, markup, emoji.
const people:Person[]=[
  {name:'小明',model:'standard',body:'#18c9ff',rider:'cat'},
  {name:'一二三四五六七八九十十一',model:'duck',body:'#ffd400'},
  {name:'<b>阿凱</b>',model:'jeep',body:'#6bbf3a',rider:'shiba'},
  {name:'WWWWWWWWWWWW',model:'agile',body:'#ff8ac2'},
  {name:'阿玲🚗',model:'growth',body:'#8a5cff'},
  // A skin of its own, which this browser has not collected.
  {name:'騎士',model:'motorcycle',body:'#101820',rider:'fox',own:true}
]
function wear({model,body,rider,own}:Person){
  const id=starterId(model),paint=defaultPaint(model,id),skin=findSkin(id)!
  paint.colors.body=body
  if(rider)paint.rider=rider
  if(!own)return readLook({paint},model)
  const card={...skin,id:'fake-friend',name:'朋友的造型',version:1,revision:1,author:'',description:'',shell:bodyShell[skin.body],
    defaults:{...skin.defaults,body}}
  return readLook({paint:{...paint,skin:card.id},card},model)
}
// The same race with people in most seats. seat is where the player sits; 'watch' is a spectator.
export function fakeRoom(config:RaceConfig,seat:string):{config:RaceConfig,lineup:Lineup}{
  const cars=config.cars.length,me=seat==='watch'?-1:Math.min(cars-1,/^\d$/.test(seat)?Number(seat):4)
  const own=config.cars[0],lineup:Lineup={me,names:names.slice(0,cars),looks:Array(cars).fill(undefined),humans:Array(cars).fill(false)}
  const seats:(CarConfig|undefined)[]=[],waiting=[...people]
  for(let i=0;i<cars;i++){
    // The last car but one is left to the computer.
    if(i!==me && i===cars-2)continue
    const person=i===me?undefined:waiting.shift()
    if(i!==me && !person)continue
    lineup.humans![i]=true
    lineup.names[i]=cleanName(person?.name??'阿德')
    lineup.looks[i]=person?wear(person):{paint:playerLook(own.model)}
    seats[i]={...config.cars[i],...person?{model:person.model}:own}
  }
  return {config:seatPlayers(config,seats),lineup}
}
