import {Deck} from './staff.ts'
import type {Progress,Redo} from './broadcast.ts'

// What the marquee says while a commentary is made: a little backstage drama rather than a status
// report. Each race gets one drama, told line by line, with a part for every step of the making; a
// wait longer than its part goes on with skits. {主播} is the caster's name.
export type Stage='find'|'write'|'voice'|'fill'|'rewrite'|'revoice'|'failed'|'redoFailed'
export const dramas:Record<Stage,string[]>[]=[
  {
    find:['後台單元劇《消失的便當》，開演','{主播}到了攝影棚，第一件事是找便當','冰箱打開，便當不見了'],
    write:['{主播}宣布：沒找到便當，一個字都不寫','導播只好把所有人叫來問話','小編說他只聞了一下','化妝師說她在減肥，嘴角卻有飯粒',
      '場務指著監視器：畫面剛好壞掉','{主播}含淚動筆，每一句都在寫排骨'],
    voice:['開始錄音，{主播}的肚子先叫了一聲','錄音師說這聲很有氣勢，留著','隔壁棚飄來排骨的香味','{主播}摘下耳機，循著味道走過去',
      '隔壁棚主持人滿嘴是油，說是撿到的','{主播}忍住眼淚，回來把稿子錄完'],
    fill:['導播：這段怎麼沒聲音？','{主播}在啃隔壁棚賠的雞腿','導播：吞下去，快講話！'],
    rewrite:['後台單元劇《消失的便當》，重播版','上一版講稿出現了十七次「排骨」','導播退稿，附贈一個新便當','{主播}吃飽了，決定重新做人'],
    revoice:['後台單元劇《消失的便當》，重錄版','上一版錄音裡全是咀嚼聲','錄音師沒收了{主播}的筷子','{主播}擦擦嘴，從第一句重來'],
    failed:['{主播}追著便當跑了，這場沒人講'],
    redoFailed:['新版被便當湯汁泡爛了，還好舊版有留著'],
  },
  {
    find:['後台單元劇《麥克風有話要說》，開演','{主播}對著麥克風說：測試、測試','麥克風回他：聽到了，不用那麼大聲'],
    write:['全棚安靜了三秒','導播問是誰在講話，麥克風說是我','麥克風表示，它忍{主播}很久了','它要求講稿少一點驚嘆號',
      '{主播}寫一句，麥克風就嘆一口氣','雙方各退一步，每段只准大叫一次'],
    voice:['開錄第一句，{主播}就大叫','麥克風：說好的呢？','錄音師戴上耳塞，假裝沒聽到','麥克風開始自己降音量',
      '{主播}改用氣音，麥克風反而感動了','他們決定錄完一起去吃消夜'],
    fill:['突然一片安靜','{主播}以為麥克風在生氣，不敢講話','麥克風：我在等你啊！'],
    rewrite:['後台單元劇《麥克風有話要說》，第二季','麥克風看完上一版講稿，給了兩顆星','評語是：太吵，但有感情','{主播}不服氣，當場重寫'],
    revoice:['後台單元劇《麥克風有話要說》，第二季','麥克風說上一版它沒準備好','{主播}說上一版他也沒準備好','兩個握手言和，重錄一次'],
    failed:['麥克風罷工了，請欣賞引擎聲'],
    redoFailed:['麥克風投票否決新版，舊版繼續留任'],
  },
  {
    find:['後台單元劇《加薪大作戰》，開演','{主播}今天穿了西裝來上班','小編小聲說：他要談加薪了'],
    write:['{主播}把講稿和加薪申請疊在一起交出去','導播只簽了講稿','{主播}把加薪寫進開場白，被劃掉','改寫進結尾，也被劃掉',
      '他把每句第一個字連起來：我、要、加、薪','導播看懂了，回他四個字：再接再厲'],
    voice:['{主播}決定用聲音打動老闆','第一句就用了丹田','老闆路過，停下來聽了十秒','{主播}越講越激動，西裝扣子飛了出去',
      '扣子打中老闆的咖啡','老闆說：很有爆發力，扣子錢從薪水扣'],
    fill:['{主播}突然不講話了','他說這段是自費內容，要加錢','導播拿出扣子，他馬上繼續講'],
    rewrite:['後台單元劇《加薪大作戰》，續集','老闆說上一版講稿不值得加薪','{主播}鬆開領帶，拿出新的筆','這次他寫得像在寫遺囑，字字誠懇'],
    revoice:['後台單元劇《加薪大作戰》，續集','老闆說上一版聽起來像在討債','{主播}泡了一杯胖大海，算公司的','這次他打算溫柔地討債'],
    failed:['加薪談判破裂，{主播}下班了'],
    redoFailed:['老闆說新版要加錢，所以沿用舊版'],
  },
]
// Told whole and in order once the drama's part is over and the caster is still not ready.
export const skits=[
  ['插播：場務在走廊撿到一顆輪胎','問了一圈，沒有人承認','輪胎自己滾走了'],
  ['插播：販賣機吃了小編的二十元','小編跟它講道理，講了五分鐘','販賣機掉出兩罐，叫他別說了'],
  ['插播：導播養的仙人掌今天開花了','全棚放下工作去合照','仙人掌刺了導播一下，表示太擠'],
  ['插播：化妝師把腮紅拿成了紅色噴漆','{主播}看起來跑得更快了','導播說不用卸，今天就這樣'],
  ['插播：錄音師聽到神祕的喀喀聲','全棚屏住呼吸，一起找聲音','是{主播}在偷按原子筆'],
  ['插播：攝影棚的冷氣只剩兩種溫度','北極，和火鍋店','大家投票選了火鍋店，還自備肉片'],
  ['插播：實習生問什麼時候可以上場','導播說等主播請假','隔天，實習生送了{主播}一張機票'],
  ['插播：有人按了寫著「不要按」的按鈕','什麼事都沒發生','三樓打來問，為什麼他們的燈在跳舞'],
]

export function stageOf(phase:Progress['phase'],redo?:Redo):Stage{
  if(phase==='fill')return 'fill'
  if(redo==='voice')return 'revoice'
  if(phase==='voice')return 'voice'
  return redo?'rewrite':phase==='script'?'write':'find'
}

// A line stays up until next(), so the count can move on beside it. A part or skit once begun is
// told to its end, even when the making has moved on; only cut() breaks in.
export class WaitText{
  private name:string
  private drama:Record<Stage,string[]>
  private skits:Deck<string[]>
  private told=new Set<Stage>()
  private queue:string[]=[]
  private line:string|undefined
  constructor(name:string,random=Math.random){
    this.name=name||'主播'
    this.drama=dramas[Math.floor(random()*dramas.length)]
    this.skits=new Deck(skits,random)
  }
  next(){this.line=undefined}
  cut(stage:Stage){
    this.queue=[]
    this.next()
    return this.show(stage)
  }
  show(stage:Stage,count?:{done:number,total:number}){
    if(this.line===undefined){
      if(!this.queue.length){
        this.queue=[...this.told.has(stage)?this.skits.next()!:this.drama[stage]]
        this.told.add(stage)
      }
      this.line=this.queue.shift()!.replaceAll('{主播}',()=>this.name)
    }
    return this.line+(count?`（${count.done}/${count.total}）`:'')
  }
}
