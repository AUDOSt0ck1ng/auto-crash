// Staff chatter heard while a live race's commentary is written: the lines in public/staff/staff.json,
// recorded during development by `npm run staff`. Shared by the page, the recorder and the tests.
export type StaffLine={who:string,text:string,cut?:number}
export type Staff={voices:Record<string,string>,rate:string,stories:StaffLine[][],endings:StaffLine[][],failure:StaffLine[]}

const isObject=(value:unknown):value is Record<string,unknown>=>!!value && typeof value==='object' && !Array.isArray(value)
function readLine(value:unknown):StaffLine|undefined{
  if(!isObject(value) || typeof value.who!=='string' || typeof value.text!=='string' || !value.text.trim())return undefined
  return {who:value.who,text:value.text,...typeof value.cut==='number'?{cut:value.cut}:{}}
}
const readLines=(value:unknown)=>Array.isArray(value)?value.map(readLine).filter((l):l is StaffLine=>!!l):[]
const readScenes=(value:unknown)=>Array.isArray(value)?value.map(readLines).filter(scene=>scene.length):[]

// Anything malformed is dropped rather than refused: chatter is a nicety and must never stop a race.
export function readStaff(data:unknown):Staff|undefined{
  if(!isObject(data) || !isObject(data.voices))return undefined
  const voices=Object.fromEntries(Object.entries(data.voices).filter(([,v])=>typeof v==='string')) as Record<string,string>
  return {voices,rate:typeof data.rate==='string'?data.rate:'+0%',
    stories:readScenes(data.stories),endings:readScenes(data.endings),failure:readLines(data.failure)}
}

// A recording is named after what it says and how, so an edited line never plays its old take.
export async function clipName(staff:Staff,line:StaffLine){
  const data=new TextEncoder().encode(JSON.stringify([line.who,staff.voices[line.who]??'',staff.rate,line.text]))
  const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',data))
  return [...hash.slice(0,6)].map(b=>b.toString(16).padStart(2,'0')).join('')+'.mp3'
}

// Deals every item once before reshuffling, and never the same item twice in a row.
export class Deck<T>{
  private pile:T[]=[]
  private last:T|undefined
  private items:T[]
  private random:()=>number
  constructor(items:T[],random=Math.random){
    this.items=items
    this.random=random
  }
  next(){
    if(!this.items.length)return undefined
    if(!this.pile.length){
      this.pile=[...this.items]
      for(let i=this.pile.length-1;i>0;i--){
        const j=Math.floor(this.random()*(i+1));
        [this.pile[i],this.pile[j]]=[this.pile[j],this.pile[i]]
      }
      if(this.pile.length>1 && this.pile.at(-1)===this.last)this.pile.unshift(this.pile.pop()!)
    }
    return this.last=this.pile.pop()
  }
}

// The last line of an ending is cut off partway, as if someone pulled the plug.
export function playLength(line:StaffLine,duration:number,last:boolean){
  return last?Math.min(1,Math.max(0,line.cut??.6))*duration:duration
}
