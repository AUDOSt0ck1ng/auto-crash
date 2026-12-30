import {maxAnimalBytes,parseAnimalCard,type AnimalCard} from './animalCard.ts'

// Keep long cards under the discussion character budget. One BMP character
// holds a pair of base64 digits, including padding. Exported files stay plain JSON.
const digits='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/='
const base=0x4e00
const budget=64000
function compact(glb:string){
  return glb.replace(/../g,pair=>String.fromCharCode(base+digits.indexOf(pair[0])*digits.length+digits.indexOf(pair[1])))
}
function expand(value:string){
  return value.replace(/[\u4e00-\u5e80]/g,char=>{
    const code=char.charCodeAt(0)-base
    return digits[Math.floor(code/digits.length)]+digits[code%digits.length]
  })
}
const clean=(value:string)=>value.replace(/[<>`\\[\]\r\n]/g,' ').replaceAll('@','＠')
export function animalPost(card:AnimalCard,picture:string){
  const heading=['動物卡 · 第 '+card.revision+' 版','作者 · '+clean(card.author||'未署名'),clean(card.description),
    '在遊戲的「☰ → 社群與匯入」貼上本篇網址即可預覽及收藏。'].filter(Boolean).join('\n\n')
  const block=(content:AnimalCard,language:string)=>heading+'\n\n<details><summary>動物卡資料</summary>\n\n```'+language+'\n'+
    JSON.stringify(content).replaceAll('`','\\u0060')+'\n```\n\n</details>'
  const preview=/^data:image\/webp;base64,[a-z0-9+/=]{1,40000}$/i.test(picture)?'\n\n<!-- auto-crash-preview '+picture+' -->':''
  let body=block(card,'json')
  if(body.length+preview.length>budget)body=block({...card,glb:compact(card.glb)},'auto-crash-animal')
  return body.length+preview.length<=budget?body+preview:body
}

// The JSON inside a post of any kind, with a shortened animal back to normal.
export function postJson(body:string):unknown{
  const match=/^```(json|auto-crash-animal)[ \t]*\r?\n([\s\S]*?)\r?\n```[ \t]*\r?$/im.exec(body)
  if(!match||match[2].length>maxAnimalBytes)throw Error('找不到可匯入的卡片或超過 80 KB')
  const raw=JSON.parse(match[2])
  if(match[1].toLowerCase()==='auto-crash-animal'&&typeof raw?.glb==='string')raw.glb=expand(raw.glb)
  return raw
}
export const readAnimalPost=(body:string)=>parseAnimalCard(postJson(body))
