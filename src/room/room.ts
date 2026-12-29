import {draw,maxLaps,solo,laps as defaultLaps,type RaceConfig} from '../game/race.ts'
import {chaosConfig,checkTuning} from '../game/chaos.ts'
import {models,parts,type CarConfig} from '../game/vehicles.ts'
import {trackIds} from '../../rulesets/v26/courses.ts'
import {drawGrid} from '../garage/gridDraw.ts'
import {names} from '../game/names.ts'
import {seatPlayers} from '../game/seats.ts'
import {dealDriving} from '../game/driving.ts'
import {limits,RoomError,type ClientMessage,type Hello,type RaceView,type RoomCar,type RoomView,type Settings} from './protocol.ts'

// The rules of a room. Every function changes the room it is given or throws a RoomError before changing it.
// Time and chance come from outside, so tests can play through hours in no time.
export type Context={
  now:number,
  // A whole number of 32 bits, and a secret nobody can guess.
  random:()=>number,secret:()=>string
}
// The parts on offer. They stay the same until a refresh or the next race, whoever leaves and returns.
type Offer={offers:number[],partSeed:number,refreshes:number}
export type Member=Offer&{id:string,token:string,name:string,car:RoomCar,choice:number|null,ready:boolean,online:boolean,
  // When the connection was lost, and the race it last took part in.
  leftAt:number|null,playing:boolean,team:0|1,lastRace:number,joined:number,look:number}
export type Race=Omit<RaceView,'startsAt'|'endsAt'>&{since:number,seconds:number,startsAt:number,endsAt:number}
export type Room={code:string,host:string,settings:Settings,members:Member[],
  // People who left before the next race, with the parts they were offered, and people who were sent away.
  former:Member[],banned:Member[],race:Race|null,
  // Counters for members and races, and the last race that was called off.
  joins:number,races:number,cancelled:number,
  // Since when nobody is connected.
  emptySince:number|null}

export function createRoom(code:string,now:number):Room{
  return {code,host:'',settings:{mode:'race',track:'forest',laps:defaultLaps,cars:4},members:[],former:[],banned:[],race:null,
    joins:0,races:0,cancelled:0,emptySince:now}
}
const seats=(room:Room)=>room.settings.mode==='chaos'?limits.members:limits.racers
const players=(room:Room)=>room.members.filter(m=>m.playing)
const offer=(ctx:Context):Offer=>({offers:draw(ctx.random()),partSeed:ctx.random(),refreshes:limits.refreshes})
const find=(room:Room,id:string)=>{
  const member=room.members.find(m=>m.id===id)
  if(!member)throw new RoomError('unknown-member')
  return member
}
const byTurn=(a:Member,b:Member)=>a.lastRace-b.lastRace||a.joined-b.joined
const byJoin=(a:Member,b:Member)=>a.joined-b.joined

// Whoever has waited longest takes a free seat. Nobody loses one here, and a race under way keeps its field.
function fill(room:Room){
  if(room.race)return
  for(const member of room.members.filter(m=>!m.playing).sort(byTurn)){
    const field=players(room)
    if(field.length>=seats(room))return
    const blue=field.filter(m=>m.team===0).length
    member.team=blue<=field.length-blue?0:1
    member.playing=true
  }
}
function reseat(room:Room){
  for(const member of room.members)member.playing=false
  fill(room)
}
// The host is always somebody who can press start.
function handOver(room:Room){
  const order=[...room.members].sort(byJoin)
  room.host=(order.find(m=>m.online)??order[0])?.id??''
}
function cancel(room:Room,now:number){
  if(!room.race)return
  room.cancelled=room.race.id
  room.race=null
  waitAgain(room,now)
  fill(room)
}
// During a race nobody's seat runs out. Afterwards the wait starts over.
function waitAgain(room:Room,now:number){
  for(const member of room.members)if(!member.online){
    member.leftAt=now
    member.ready=false
  }
}
function drop(room:Room,member:Member,now:number){
  room.members=room.members.filter(m=>m!==member)
  if(room.host===member.id){
    if(room.race?.phase==='making')cancel(room,now)
    handOver(room)
  }
  fill(room)
  settle(room,now)
  if(!room.members.some(m=>m.online))room.emptySince??=now
}
function leave(room:Room,member:Member,now:number){
  room.former=[...room.former,member].slice(-20)
  drop(room,member,now)
}

export function join(room:Room,hello:Hello,ctx:Context):Member{
  const {token,name,car}=hello
  if(token && room.banned.some(m=>m.token===token))throw new RoomError('kicked')
  let member=token?room.members.find(m=>m.token===token):undefined
  if(!member){
    if(room.members.length>=limits.members)throw new RoomError('full')
    const known=token?room.former.find(m=>m.token===token):undefined
    room.former=room.former.filter(m=>m!==known)
    const joined=++room.joins
    // Somebody new gets a token of the server's own making.
    member={...known??{...offer(ctx),id:'m'+joined,token:ctx.secret(),lastRace:0,team:0,look:0},name,car,joined,choice:null,ready:false,
      online:true,leftAt:null,playing:false}
    room.members.push(member)
  }
  member.online=true
  member.leftAt=null
  room.emptySince=null
  if(!room.members.some(m=>m.id===room.host))handOver(room)
  fill(room)
  return member
}
export function disconnect(room:Room,id:string,now:number){
  const member=room.members.find(m=>m.id===id)
  if(!member || !member.online)return
  member.online=false
  member.leftAt=now
  if(!room.race)member.ready=false
  if(room.race?.phase==='making' && room.race.host===id){
    cancel(room,now)
    handOver(room)
  }
  settle(room,now)
  if(!room.members.some(m=>m.online))room.emptySince=now
}

// Everybody has the race, or has kept the others waiting long enough: it starts.
function settle(room:Room,now:number){
  const {race}=room
  if(race?.phase!=='waiting')return
  const missing=room.members.some(m=>m.online && !race.received.includes(m.id))
  if(missing && now<race.since+limits.slowest)return
  race.phase='running'
  race.startsAt=now+limits.lead
  race.endsAt=race.startsAt+race.seconds*1000
}
function finish(room:Room,ctx:Context){
  const {id,seats}=room.race!
  room.race=null
  room.former=[]
  for(const member of room.members){
    if(seats.includes(member.id))member.lastRace=id
    Object.assign(member,offer(ctx),{choice:null,ready:false})
  }
  // People sent away start over too, should they be let back in.
  for(const member of room.banned)Object.assign(member,offer(ctx))
  waitAgain(room,ctx.now)
  // Chaos has a seat for everybody, and the host may have arranged the teams.
  if(room.settings.mode==='chaos')fill(room)
  else reseat(room)
}
// Everything that happens by itself. True once the room has been empty for too long and may go.
export function tick(room:Room,ctx:Context):boolean{
  const {now}=ctx,{race}=room
  if(race?.phase==='making' && now>=race.since+limits.making)cancel(room,now)
  settle(room,now)
  if(room.race?.phase==='running' && now>=room.race.endsAt)finish(room,ctx)
  if(!room.race)for(const member of [...room.members])
    if(member.leftAt!==null && now>=member.leftAt+limits.seat)leave(room,member,now)
  return room.emptySince!==null && !room.race && now>=room.emptySince+limits.empty
}
// When tick has something to do next.
export function nextWake(room:Room):number|undefined{
  const {race}=room,times:number[]=[]
  if(race)times.push(race.phase==='making'?race.since+limits.making:race.phase==='waiting'?race.since+limits.slowest:race.endsAt)
  else{
    for(const {leftAt} of room.members)if(leftAt!==null)times.push(leftAt+limits.seat)
    if(room.emptySince!==null)times.push(room.emptySince+limits.empty)
  }
  return times.length?Math.min(...times):undefined
}

function change(room:Room,raw:Partial<Record<keyof Settings,unknown>>){
  const next={...room.settings,...raw} as Settings
  const {mode,track,laps,cars,chaos}=next
  const whole=(value:number,to:number)=>Number.isInteger(value) && value>=1 && value<=to
  if((mode!=='race' && mode!=='chaos') || (track!=='forest' && !trackIds.includes(track)) || !whole(laps,maxLaps) || !whole(cars,limits.racers))throw new RoomError('settings')
  try{checkTuning(chaos??undefined)}catch{throw new RoomError('settings')}
  const other=mode!==room.settings.mode
  room.settings={mode,track,laps,cars,...chaos?{chaos}:{}}
  if(!other)return
  for(const member of room.members)member.ready=false
  reseat(room)
}
function swapTeam(room:Room,member:Member,team:0|1,other?:Member){
  if(room.settings.mode!=='chaos' || !member.playing || member.team===team)return
  if(other){
    // They may have moved meanwhile.
    if(!other.playing || other.team!==team)return
    other.team=member.team
    member.team=team
    return
  }
  const there=players(room).filter(m=>m.team===team).sort(byJoin)
  // A full team sends its newest member the other way.
  if(there.length>=limits.members/2)there.at(-1)!.team=member.team
  member.team=team
}
function start(room:Room,host:Member,ctx:Context){
  const field=players(room).sort(byJoin),{mode,track,laps,cars,chaos}=room.settings
  if(host.playing && host.choice===null)throw new RoomError('choose-first')
  if(!field.length || field.some(m=>!m.online || (m!==host && !m.ready)))throw new RoomError('not-ready')
  const seed=ctx.random(),chaotic=mode==='chaos',ids=Object.keys(models) as CarConfig['model'][]
  const any=(count:number)=>ctx.random()%count
  const base:RaceConfig=chaotic?chaosConfig(seed,laps,{model:ids[any(ids.length)],part:any(parts.length)})
    :solo(seed,any(parts.length),Math.max(cars,field.length),laps)
  if(track!=='forest')base.track=track
  if(chaotic){if(chaos)base.chaos=chaos}
  else{
    for(const car of base.cars)car.model=ids[any(ids.length)]
  }
  dealDriving(base)
  const order:(Member|undefined)[]=chaotic?[0,1].flatMap(team=>{
    const side=field.filter(m=>m.team===team)
    return Array.from({length:limits.members/2},(_,i)=>side[i])
  }):field
  const config=seatPlayers(base,order.map(m=>m && {model:m.car.model,part:m.offers[m.choice!],partSeed:m.partSeed,tuning:{},
    ...!chaotic && m.car.skill?{skill:m.car.skill}:{},...m.car.driving?{driving:m.car.driving}:{}}))
  config.grid=drawGrid(seed,config.cars.length).grid
  const taken=config.cars.map((_,i)=>order[i])
  room.race={id:++room.races,config,seats:taken.map(m=>m?.id??null),names:taken.map((m,i)=>m?.name??names[i]),humans:taken.map(Boolean),
    host:host.id,phase:'making',received:[],since:ctx.now,seconds:0,startsAt:0,endsAt:0}
}
// The host has sent the whole recording.
export function uploaded(room:Room,id:string,race:number,seconds:number,now:number){
  const current=room.race
  if(current?.phase!=='making' || current.id!==race || current.host!==id)throw new RoomError('upload')
  Object.assign(current,{phase:'waiting',since:now,seconds,received:[id]})
  settle(room,now)
}
// The host failed to: the race is off, and everybody keeps what they had.
export function callOff(room:Room,now:number){cancel(room,now)}

export function act(room:Room,id:string,message:ClientMessage,ctx:Context){
  const member=find(room,id),{now}=ctx
  const needHost=()=>{if(room.host!==id)throw new RoomError('not-host')}
  // Between races only.
  const needIdle=()=>{if(room.race)throw new RoomError('busy')}
  // Ready means settled: take it back first. The host has no such button and is ready with a part chosen.
  const needOpen=()=>{
    needIdle()
    if(member.ready && room.host!==id)throw new RoomError('locked')
  }
  switch(message.type){
    case 'me':
      needOpen()
      if(message.name)member.name=message.name
      if(message.car)member.car=message.car
      return
    case 'look':
      // Somebody who joins during a race still has to show theirs.
      if(member.look)needOpen()
      member.look++
      return
    case 'refresh':
      needOpen()
      if(!member.refreshes)throw new RoomError('no-refresh')
      Object.assign(member,offer(ctx),{refreshes:member.refreshes-1,choice:null})
      return
    case 'choose':
      needOpen()
      member.choice=message.slot
      return
    case 'ready':
      needIdle()
      if(message.on && member.playing && member.choice===null)throw new RoomError('choose-first')
      member.ready=message.on
      return
    case 'settings':
      needHost()
      needIdle()
      return change(room,message.settings)
    case 'team':{
      const target=find(room,message.id),other=message.with===undefined?undefined:find(room,message.with)
      // Everybody picks their own team, but only the host may send somebody else over to make room.
      if(target===member && !other){
        needOpen()
        if(member.team!==message.team && players(room).filter(m=>m.team===message.team).length>=limits.members/2)throw new RoomError('team-full')
      }else{
        needHost()
        needIdle()
      }
      return swapTeam(room,target,message.team,other)
    }
    case 'kick':{
      needHost()
      const target=find(room,message.id)
      if(target===member)throw new RoomError('bad-message')
      room.banned=[...room.banned,target].slice(-50)
      return drop(room,target,now)
    }
    case 'unban':{
      needHost()
      const target=room.banned.find(m=>m.id===message.id)
      if(!target)throw new RoomError('unknown-member')
      room.banned=room.banned.filter(m=>m!==target)
      // The server no longer has their look.
      room.former=[...room.former,{...target,look:0}].slice(-20)
      return
    }
    case 'start':
      needHost()
      needIdle()
      return start(room,member,ctx)
    case 'received':{
      const {race}=room
      if(!race || race.id!==message.race || race.phase==='making' || race.received.includes(id))return
      race.received.push(id)
      return settle(room,now)
    }
    case 'leave':return leave(room,member,now)
  }
  throw new RoomError('bad-message')
}

// What one member may see: nobody else's parts, and never a token.
export function view(room:Room,id:string,now:number):RoomView{
  const {offers,partSeed,choice,refreshes}=find(room,id),{race}=room
  return {type:'state',now,code:room.code,you:id,host:room.host,settings:room.settings,
    members:[...room.members].sort(byJoin).map(m=>({id:m.id,name:m.name,car:m.car,ready:m.id===room.host?m.online && (m.choice!==null || !m.playing):m.ready,online:m.online,playing:m.playing,team:m.team,look:m.look,
      ...m.leftAt!==null && !race?{until:m.leftAt+limits.seat}:{}})),
    mine:{offers,partSeed,choice,refreshes},
    race:race && {id:race.id,config:race.config,seats:race.seats,names:race.names,humans:race.humans,host:race.host,phase:race.phase,received:race.received,
      ...race.phase==='running'?{startsAt:race.startsAt,endsAt:race.endsAt}:{}},
    cancelled:room.cancelled,...room.host===id?{banned:room.banned.map(({id,name})=>({id,name}))}:{}}
}
