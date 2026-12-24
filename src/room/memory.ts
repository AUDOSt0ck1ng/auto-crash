import {cleanName} from '../game/names.ts'
import {readCode} from './protocol.ts'

// What this browser remembers of rooms: the player's name, and the token that gets each seat back.
const nameKey='autoCrash.name',roomsKey='autoCrash.rooms'
type Known={code:string,token:string,at:number,left?:boolean}
const most=8,day=24*3600_000

function read(key:string){
  try{return localStorage.getItem(key)}catch{return null}
}
function write(key:string,value:string){
  // Without storage everything works but coming back after closing the page.
  try{localStorage.setItem(key,value)}catch{}
}
export const playerName=()=>cleanName(read(nameKey))
export const rememberName=(name:string)=>write(nameKey,name)

function rooms():Known[]{
  try{
    const list:unknown=JSON.parse(read(roomsKey)??'[]')
    return Array.isArray(list)?list.filter(r=>r && typeof r.token==='string' && typeof r.code==='string' && readCode(r.code)===r.code && r.at>Date.now()-day):[]
  }catch{return []}
}
export const tokenOf=(code:string)=>rooms().find(r=>r.code===code)?.token
export function rememberRoom(code:string,token:string){
  write(roomsKey,JSON.stringify([{code,token,at:Date.now()},...rooms().filter(r=>r.code!==code)].slice(0,most)))
}
// The token stays after leaving, so coming back never brings new parts. A room that is gone is forgotten.
export function leftRoom(code:string,gone=false){
  write(roomsKey,JSON.stringify(rooms().flatMap(r=>r.code!==code?[r]:gone?[]:[{...r,left:true}])))
}
export const lastRoom=()=>rooms().find(r=>!r.left)?.code

// The room code sits behind the # of an address, which browsers never send to a server.
export const invitedTo=()=>readCode(decodeURIComponentSafe(location.hash.slice(1)))
function decodeURIComponentSafe(text:string){
  try{return decodeURIComponent(text)}catch{return ''}
}
// A link to localhost only works on this computer. There it opens as somebody else, with a garage and records of their own.
export function inviteLink(code:string){
  const url=new URL(location.pathname+'#'+code,location.origin)
  if(url.hostname==='localhost')url.hostname='friend.localhost'
  return url.href
}
export function showInAddress(code?:string){
  history.replaceState(null,'',location.pathname+location.search+(code?'#'+code:''))
}
