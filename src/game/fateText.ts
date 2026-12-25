import {fateAge,fateRules,fateSeconds,spikesUp,type FateId} from './chaos.ts'
import type {Race} from './race.ts'

// Words for the events of the die. No DOM here.
export const fateText:Record<FateId,{name:string,note:string}>={
  none:{name:'平安無事',note:'什麼事都沒發生'},
  back:{name:'遣返起點',note:'前四名抽一台，抗議失敗就往回送，最多 490 公尺'},
  swap:{name:'時空干涉',note:'全員隨機交換位置'},
  spikes:{name:'道刺危機',note:'封住兩條車道，踩中輪胎 −50 還會漏氣'},
  springs:{name:'彈簧風暴',note:'一整段路冒出彈簧板'},
  green:{name:'綠色通道',note:'下一次進站不用停車'}
}
// face is what the die shows, small a banner that should not cover the race.
export type Banner={face:number,rolling:boolean,title:string,note:string,small:boolean}
export function fateBanner(race:Race,names:readonly string[]):Banner|undefined{
  const {fate}=race
  if(!fate || race.finishLeft!==undefined)return
  const age=fateAge(race),left=(until:number)=>Math.max(1,Math.ceil(until-age))
  if(age<fateRules.named){
    // Tumbles fast, then settles on its face.
    const rolling=age<fateRules.named-.5,shown=(fate.face+1+Math.floor(age*12)*3)%8
    return {face:(rolling?shown:fate.face)+1,rolling,title:'突發事件',note:rolling?'擲骰中…':fateText[fate.rolled].name,small:false}
  }
  const {name,note}=fateText[fate.id],base={face:fate.face+1,rolling:false,title:name,note,small:false}
  if(age<fateRules.acts){
    if(fate.carId>=0)return {...base,note:`${names[fate.carId]} 被點名！`}
    return fate.id===fate.rolled?base:{...base,note:'沒有車能遣返，改成彈簧風暴'}
  }
  if(fate.id==='back'){
    if(!fate.verdict)return {...base,note:`${names[fate.carId]}：我抗議！`}
    return {...base,note:`${names[fate.carId]} ${fate.verdict==='denied'?'抗議無效，遣返起點':'抗議成功，留在原地'}`}
  }
  if(fate.id==='spikes')return {...base,small:true,note:spikesUp(race)?`小心道刺，剩 ${left(fateSeconds.spikes)} 秒`:`${left(fateRules.up)} 秒後道刺升起`}
  if(fate.id==='springs')return {...base,small:true,note:`剩 ${left(fateSeconds.springs)} 秒`}
  if(age<fateRules.acts+2)return {...base,small:true,note:fate.id==='swap'?'全員換位！':note}
}
export function odds(dice:readonly FateId[]){
  return (Object.keys(fateText) as FateId[]).filter(id=>dice.includes(id))
    .map(id=>`${fateText[id].name} ${100*dice.filter(d=>d===id).length/dice.length}%`).join('・')
}
