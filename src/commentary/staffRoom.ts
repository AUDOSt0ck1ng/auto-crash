import {readStaff,clipName,Deck,playLength,type Staff,type StaffLine} from './staff'
import {loadVoice,playClip,playCut} from '../audio/sound'

// Plays the staff chatter on the wait screen. Every missing or broken recording is skipped, so with
// no recordings at all the wait screen is just the marquee.
export class StaffRoom{
  private clips=new Map<string,Promise<AudioBuffer|undefined>>()
  private stories:Deck<StaffLine[]>
  private endings:Deck<StaffLine[]>
  private run=0
  private current?:{stop():void}
  private heard=0
  private quieted=false
  private caption:(text:string)=>void=()=>{}
  private staff:Staff
  constructor(staff:Staff){
    this.staff=staff
    this.stories=new Deck(staff.stories)
    this.endings=new Deck(staff.endings)
  }
  static async open(){
    try{
      const res=await fetch('/staff/staff.json')
      const staff=res.ok?readStaff(await res.json()):undefined
      return staff && new StaffRoom(staff)
    }catch{return undefined}
  }
  private clip(line:StaffLine){
    const url=clipName(this.staff,line).then(name=>`/staff/${name}`)
    return url.then(url=>{
      if(!this.clips.has(url))this.clips.set(url,loadVoice(url).catch(()=>undefined))
      return this.clips.get(url)!
    })
  }
  // Says the lines in turn; false if this run was stopped first. Lines without a recording are skipped.
  private async say(lines:StaffLine[],run:number,cutLast=false){
    for(const [i,line] of lines.entries()){
      const buffer=await this.clip(line)
      if(run!==this.run)return false
      if(!buffer)continue
      const last=cutLast && i===lines.length-1
      this.heard++
      this.caption(line.text)
      const playing=playClip(buffer,playLength(line,buffer.duration,last))
      this.current=playing
      await playing.done
      if(run!==this.run)return false
      if(last)playCut()
    }
    return true
  }
  // Starts the chatter after grace ms, so a replay whose commentary is cached never hears it.
  talk(caption:(text:string)=>void,grace=600){
    this.caption=caption
    const run=++this.run
    void (async()=>{
      await new Promise(resolve=>setTimeout(resolve,grace))
      // Stop once a whole round of stories had nothing to play.
      for(let silent=0;silent<this.staff.stories.length;){
        const before=this.heard
        if(!await this.say(this.stories.next()!,run))return
        silent=this.heard>before?0:silent+1
      }
      if(run===this.run)this.caption('')
    })()
  }
  private halt(){
    this.run++
    this.current?.stop()
    this.current=undefined
    this.caption('')
  }
  // "Skip the chatter": silence for the rest of the wait, and nobody gets caught at the end.
  quiet(){
    this.quieted=true
    this.halt()
  }
  // The commentary is ready: someone notices the mic is live, and the line is cut off mid-word.
  async caught(){
    const heard=this.heard>0 && !this.quieted
    this.halt()
    const ending=heard?this.endings.next():undefined
    if(ending)await this.say(ending,this.run,true)
    this.halt()
  }
  // The commentary failed: the staff apologise on the marquee, not in the chatter subtitle. done comes
  // when the last line ends, and no sooner than 1.8 s so the text can be read.
  sorry(){
    this.halt()
    this.caption=()=>{}
    const run=this.run, lines=this.staff.failure, started=performance.now()
    const done=this.say(lines,run).then(()=>{
      const left=1800-(performance.now()-started)
      if(left>0)return new Promise<void>(resolve=>setTimeout(resolve,left))
    })
    return {text:lines.map(l=>l.text).join(''),done:done.then(()=>{})}
  }
  stop(){this.halt()}
}
