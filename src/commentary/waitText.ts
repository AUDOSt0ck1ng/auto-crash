import {Deck} from './staff.ts'
import type {Progress,Redo} from './broadcast.ts'

// What the marquee says while a commentary is made: backstage gossip rather than a status report.
// {主播} is the caster's name.
export const waitLines={
  find:['{主播}剛到停車場，正在找車位','已派人去便利商店找{主播}','化妝師說{主播}的瀏海還沒喬好',
    '{主播}說再五分鐘，十分鐘前也是這樣說','快訊：有人目擊{主播}在電梯裡練開場白'],
  write:['{主播}正在咬筆，咬到第三支了','小編偷看了一眼講稿，笑到蹲下','{主播}要求加薪，不然不寫結尾',
    '垃圾桶裡已經有七個開場白','獨家：{主播}宣稱「靈感快來了」'],
  voice:['開嗓中，隔壁棚已來抗議','{主播}堅持這句要再來一次','錄音師默默把音量調小了',
    '胖大海已經泡到第三杯','快訊：{主播}越講越激動，麥克風表示害怕'],
  fill:['導播：這裡太安靜了，隨便講點什麼！','{主播}忘詞了，正在假裝看風景','場務舉起大字報：「拜託講話」',
    '緊急調度冷笑話兩則','更正：{主播}剛才不是斷線，是在思考'],
  rewrite:['原稿被拿去墊便當了，重寫中','{主播}否認上一版出自本人','編劇和{主播}正在互相指責'],
  revoice:['{主播}換了一副嗓子，重新上陣','上一版被錄音師不小心洗掉了','{主播}說剛剛那次只是彩排'],
  failed:['{主播}從後門跑了，這場沒人講','麥克風罷工，請欣賞引擎聲'],
  redoFailed:['新版搞砸了，還好舊版有留著'],
}
export type Stage=keyof typeof waitLines

export function stageOf(phase:Progress['phase'],redo?:Redo):Stage{
  if(phase==='fill')return 'fill'
  if(redo==='voice')return 'revoice'
  if(phase==='voice')return 'voice'
  return redo?'rewrite':phase==='script'?'write':'find'
}

// Keeps a line up until next() or another stage, so the count can move on beside it.
export class WaitText{
  private name:string
  private decks=new Map<Stage,Deck<string>>()
  private stage:Stage|undefined
  private line=''
  constructor(name:string){this.name=name||'主播'}
  next(){this.stage=undefined}
  show(stage:Stage,count?:{done:number,total:number}){
    if(stage!==this.stage){
      if(!this.decks.has(stage))this.decks.set(stage,new Deck(waitLines[stage]))
      this.stage=stage
      this.line=this.decks.get(stage)!.next()!.replaceAll('{主播}',()=>this.name)
    }
    return this.line+(count?`（${count.done}/${count.total}）`:'')
  }
}
