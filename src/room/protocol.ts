import type {RaceConfig} from '../game/race.ts'
import type {CarConfig} from '../game/vehicles.ts'
import type {ChaosTuning} from '../game/chaos.ts'
import type {TrackId} from '../../rulesets/v26/courses.ts'
import {cleanName} from '../game/names.ts'

// What browsers and the room server say to each other. No DOM and nothing from Cloudflare here.
export const protocolVersion=4
export const limits={
  members:8,racers:4,refreshes:3,
  // Bytes. Everything but looks and recordings is tiny.
  message:4096,look:400*1024,recording:8*1024*1024,part:512*1024,
  // Milliseconds: a seat waits for its player, everyone waits for the slowest, the host works the race out,
  // the lights come on after the signal, and an empty room is kept.
  seat:60_000,slowest:15_000,making:30_000,lead:4000,empty:30*60_000,
  // Browsers say ping this often, and count as gone without one for this long.
  ping:25_000,silent:150_000,
  raceSeconds:3600
} as const
// Without letters and digits that look or sound alike.
export const codeLetters='ACDEFGHJKMNPQRTUVWXY34679',codeLength=4
export function readCode(text:string){
  const code=text.trim().toUpperCase()
  return code.length===codeLength && [...code].every(c=>codeLetters.includes(c))?code:undefined
}

export type ErrorCode='bad-message'|'too-many'|'no-room'|'full'|'kicked'|'outdated'|'name'|'not-host'|'busy'|'locked'|'no-refresh'|
  'not-ready'|'choose-first'|'unknown-member'|'settings'|'upload'|'replaced'|'team-full'
export class RoomError extends Error{
  readonly code:ErrorCode
  constructor(code:ErrorCode){
    super(code)
    this.code=code
  }
}
export type RoomCar={model:CarConfig['model'],skill?:CarConfig['skill'],driving?:CarConfig['driving']}
export type Settings={mode:'race'|'chaos',track:TrackId|'forest',laps:number,cars:number,chaos?:Partial<ChaosTuning>}

export type Hello={type:'hello',version:number,ruleset:number,name:string,car:RoomCar,token?:string,have?:number}
export type ClientMessage=Hello
  |{type:'me',name?:string,car?:RoomCar}
  // look is what readLook checks. The server only passes it on.
  |{type:'look',look:object}
  |{type:'refresh'}|{type:'choose',slot:number}|{type:'ready',on:boolean}
  |{type:'settings',settings:Partial<Record<keyof Settings,unknown>>}
  // The host can name who changes places with them.
  |{type:'team',id:string,team:0|1,with?:string}|{type:'kick',id:string}|{type:'unban',id:string}
  |{type:'start'}|{type:'leave'}|{type:'received',race:number}
  // Then the packed recording in binary messages of at most limits.part bytes. The server sends the same.
  |{type:'recording',race:number,size:number,seconds:number}

export type MemberView={id:string,name:string,car:RoomCar,ready:boolean,online:boolean,playing:boolean,team:0|1,
  // Counts the looks this member sent. Until the first one it is 0.
  look:number,
  // When the seat is given up, for somebody who lost the connection.
  until?:number}
export type RaceView={id:number,config:RaceConfig,
  // The member in each car, or null for the computer.
  seats:(string|null)[],names:string[],humans:boolean[],host:string,
  // The host works it out, everybody receives it, and it is on from startsAt to endsAt.
  phase:'making'|'waiting'|'running',received:string[],startsAt?:number,endsAt?:number}
export type RoomView={type:'state',now:number,code:string,you:string,host:string,settings:Settings,members:MemberView[],
  mine:{offers:number[],partSeed:number,choice:number|null,refreshes:number},race:RaceView|null,
  // The last race that was called off, so its screen can close.
  cancelled:number,
  // Only the host sees who was sent away.
  banned?:{id:string,name:string}[]}
export type ServerMessage=RoomView
  |{type:'welcome',id:string,token:string}
  |{type:'look',id:string,rev:number,look:object}
  |{type:'recording',race:number,size:number,seconds:number}
  |{type:'error',code:ErrorCode}

const models:readonly string[]=['standard','agile','duck','jeep','growth','motorcycle'] satisfies CarConfig['model'][]
function readCar(raw:unknown):RoomCar{
  const {model,skill,driving}=(raw??{}) as RoomCar
  if(!models.includes(model) || (skill!==undefined && skill!=='warp' && skill!=='dash') ||
    (driving!==undefined && driving!=='aggressive' && driving!=='safe'))throw new RoomError('bad-message')
  return {model,...skill?{skill}:{},...driving?{driving}:{}}
}
function readName(raw:unknown){
  const name=cleanName(raw)
  if(!name)throw new RoomError('name')
  return name
}
// Only known fields of the right kind get through.
export function readMessage(text:string):ClientMessage{
  if(text.length>limits.look+200)throw new RoomError('bad-message')
  let raw:Record<string,unknown>
  try{raw=JSON.parse(text)}catch{throw new RoomError('bad-message')}
  if(!raw || typeof raw!=='object' || (raw.type!=='look' && text.length>limits.message))throw new RoomError('bad-message')
  const id=(key='id')=>{
    const value=raw[key]
    if(typeof value!=='string' || value.length>40)throw new RoomError('bad-message')
    return value
  }
  const whole=(key:string,to:number,from=0)=>{
    const value=raw[key]
    if(!Number.isInteger(value) || value as number<from || value as number>to)throw new RoomError('bad-message')
    return value as number
  }
  const most=Number.MAX_SAFE_INTEGER
  switch(raw.type){
    case 'hello':{
      const {token}=raw
      if(token!==undefined && (typeof token!=='string' || token.length>80))throw new RoomError('bad-message')
      return {type:'hello',version:whole('version',most),ruleset:whole('ruleset',most),name:readName(raw.name),car:readCar(raw.car),
        ...token?{token:token as string}:{},...raw.have===undefined?{}:{have:whole('have',most)}}
    }
    case 'me':return {type:'me',...raw.name===undefined?{}:{name:readName(raw.name)},...raw.car===undefined?{}:{car:readCar(raw.car)}}
    case 'look':
      if(!raw.look || typeof raw.look!=='object' || !(raw.look as {paint?:unknown}).paint)throw new RoomError('bad-message')
      return {type:'look',look:raw.look}
    case 'choose':return {type:'choose',slot:whole('slot',2)}
    case 'ready':
      if(typeof raw.on!=='boolean')throw new RoomError('bad-message')
      return {type:'ready',on:raw.on}
    case 'settings':
      if(!raw.settings || typeof raw.settings!=='object')throw new RoomError('bad-message')
      return {type:'settings',settings:raw.settings}
    case 'team':return {type:'team',id:id(),team:whole('team',1) as 0|1,...raw.with===undefined?{}:{with:id('with')}}
    case 'kick':case 'unban':return {type:raw.type,id:id()}
    case 'received':return {type:'received',race:whole('race',most)}
    case 'recording':{
      const {seconds}=raw
      if(typeof seconds!=='number' || !(seconds>0 && seconds<=limits.raceSeconds))throw new RoomError('bad-message')
      return {type:'recording',race:whole('race',most),size:whole('size',limits.recording,1),seconds}
    }
    case 'refresh':case 'start':case 'leave':return {type:raw.type}
  }
  throw new RoomError('bad-message')
}
