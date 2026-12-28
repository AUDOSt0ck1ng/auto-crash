import {maxCarBytes} from './carCard.ts'
export const discussions='https://github.com/AUDOSt0ck1ng/auto-crash/discussions'
export function threadNumber(url:string){
  const match=/^https:\/\/github\.com\/AUDOSt0ck1ng\/auto-crash\/discussions\/([1-9]\d{0,8})\/?(?:[?#].*)?$/i.exec(url)
  return match?Number(match[1]):undefined
}
export function readPost(body:string){
  const block=/^```json[ \t]*\r?\n([\s\S]*?)\r?\n```[ \t]*\r?$/im.exec(body)?.[1]
  if(!block||new TextEncoder().encode(block).length>maxCarBytes)throw Error('找不到可匯入的 JSON 或超過 56 KiB')
  const raw=JSON.parse(block)
  if(!raw||typeof raw!=='object'||!raw.name||typeof raw.name!=='string')throw Error('作品格式錯誤')
  return raw
}
export type Post={number:number,title:string,body:string,author?:{login:string}}
export type Page={nodes:Post[],pageInfo:{hasNextPage:boolean,endCursor:string|null}}
export function thumbnail(body:string){
  return /<!-- auto-crash-preview (data:image\/webp;base64,[a-z0-9+/=]{1,40000}) -->/i.exec(body)?.[1]
}
// GitHub takes 65536 characters. A large card leaves little room, so its picture gets smaller instead of being left out.
const budget=65000
const sizes=[[512,.82],[512,.6],[400,.6],[320,.5],[256,.4],[192,.3]] as const
export function addPreview(body:string,draw:(size:number,quality:number)=>string){
  for(const [size,quality] of sizes){
    const note='\n\n<!-- auto-crash-preview '+draw(size,quality)+' -->'
    if(thumbnail(note)&&body.length+note.length<=budget)return body+note
  }
  return body
}
