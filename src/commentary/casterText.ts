import type {CardProfile} from './broadcast.ts'
export type CasterText=Pick<CardProfile,'name'|'persona'|'gags'>
export const casterBytes=24*1024

export function readCaster(raw:unknown):CasterText{
  if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('請選擇主播卡 JSON')
  const {type,version,name,persona,gags}=raw as Record<string,unknown>
  if(type!=='caster'||version!==1)throw Error('請選擇第 1 版主播卡')
  if(Object.keys(raw).some(k=>!['type','version','name','persona','gags'].includes(k)))
    throw Error('主播卡只接受名字、人設與招牌台詞')
  if(typeof name!=='string'||!name.trim()||name.length>20||typeof persona!=='string'||persona.length>600||
    !Array.isArray(gags)||gags.length>20||gags.some(g=>typeof g!=='string'||g.length>120))
    throw Error('名字限 1～20 字，人設 600 字內，台詞最多 20 條、每條 120 字')
  return {name:name.trim(),persona:persona.trim(),gags:gags.map((g:string)=>g.trim()).filter(Boolean)}
}

export function casterJson({name,persona,gags}:CasterText){
  const tag={type:'caster',version:1}
  return JSON.stringify({...tag,...readCaster({...tag,name,persona,gags})},null,2)
}

export function casterPost(card:CasterText){
  const clean=(s:string)=>s.replace(/[\r\n]+/g,' ').replaceAll('@','＠').replace(/[<>]/g,'').replaceAll('`','ˋ')
  const title='【主播卡】'+clean(card.name)
  const body=['**人設**',clean(card.persona)||'未設定','**招牌台詞**',
    card.gags.map(g=>'- '+clean(g)).join('\n')||'未設定',
    '在遊戲的「☰ → 社群與匯入」貼上本篇網址即可預覽及收藏，也可將下方 JSON 存成檔案。',
    '```json\n'+casterJson(card)+'\n```'].join('\n\n')
  return {title,body}
}
