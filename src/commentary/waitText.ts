import {Deck} from './staff.ts'

// What the marquee says while a commentary is made: backstage stories rather than a status report,
// one file each in stories/ (see its README). Each is told line by line to its end, whatever the
// making is up to. {主播} is the caster's name and {賽評} the
// partner's; a caster on their own is both.
export const readStory=(text:string)=>text.split(/\r?\n/).map(l=>l.trim()).filter(l=>l && !l.startsWith('#'))
// Said while a commercial is on, between two stories.
export const breakLines=['進一段廣告，馬上回來','不要轉台，劇情正精彩','廣告也是節目的一部分','本台靠這個發薪水']
export const failedLines=['{主播}追著便當跑了，這場沒人講','麥克風罷工了，請欣賞引擎聲','加薪談判破裂，{主播}下班了']
export const redoFailedLines=['新版被便當湯汁泡爛了，還好舊版有留著','麥克風投票否決新版，舊版繼續留任']

// A line stays up until next(), so the count can move on beside it.
export class WaitText{
  private name:string
  private partner:string
  private stories:Deck<string[]>
  private breaks=new Deck(breakLines)
  private rest:string[]=[]
  private line:string|undefined
  private begun=false
  constructor(name:string,stories:string[][],partner=''){
    this.name=name||'主播'
    this.partner=partner||this.name
    this.stories=new Deck(stories.filter(s=>s.length))
  }
  private say(line:string){return this.line=line.replace(/\{(主播|賽評)\}/g,(_,who)=>who==='賽評'?this.partner:this.name)}
  next(){this.line=undefined}
  // Whether a story has just ended and the next has not begun.
  get between(){return this.begun && this.line===undefined && !this.rest.length}
  // A line for the commercial, up until next().
  adBreak(){return this.say(this.breaks.next()!)}
  fail(redo:boolean){return this.say(new Deck(redo?redoFailedLines:failedLines).next()!)}
  show(count?:{done:number,total:number}){
    if(this.line===undefined){
      if(!this.rest.length)this.rest=[...this.stories.next()??['{主播}準備中']]
      this.begun=true
      this.say(this.rest.shift()!)
    }
    return this.line!+(count?`（${count.done}/${count.total}）`:'')
  }
}
