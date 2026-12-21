import {Race,ruleset,type RaceConfig} from './race.ts'

// The config alone replays a race exactly. Results are kept only to label the list.
export type RaceRecord={version:1,savedAt:string,config:RaceConfig,results:{id:number,time:number,hits:number}[]}
export const historyLimit=10
export const historyKey='auto-crash.history'

export function createRecord(config:RaceConfig,race:Race,savedAt=new Date()):RaceRecord{
  return {version:1,savedAt:savedAt.toISOString(),config:structuredClone(config),
    results:race.order.map(({id,time,hits})=>({id,time,hits}))}
}

// Validate imported files and stored entries before they reach the simulator.
export function parseRecord(value:unknown):RaceRecord{
  if(!value || typeof value!=='object' || Array.isArray(value))throw Error('請提供比賽紀錄 JSON 物件')
  const {version,savedAt,config,results}=value as RaceRecord
  if(version!==1)throw Error('不支援的紀錄版本')
  if(typeof savedAt!=='string' || isNaN(Date.parse(savedAt)))throw Error('紀錄時間無效')
  if(!config || typeof config!=='object')throw Error('缺少比賽設定')
  if(config.version!==13 && config.version!==14 && config.version!==15 && config.version!==16 && config.version!==17 && config.version!==18 && config.version!==19 && config.version!==20 && config.version!==21 && config.version!==22 && config.version!==ruleset)throw Error(`規則版本 ${config.version} 與目前版本 ${ruleset} 不符，無法重播`)
  if(!Number.isInteger(config.seed) || config.seed<0 || config.seed>0xffffffff)throw Error('Seed 必須是 0 至 4294967295 的整數')
  try{new Race(config)}catch(error){throw Error('比賽設定無效：'+(error as Error).message)}
  if(!Array.isArray(results))throw Error('缺少比賽結果')
  return {version,savedAt,config:structuredClone(config),
    results:results.map(({id,time,hits})=>({id:Number(id),time:Number(time),hits:Number(hits)}))}
}

// Newest first. Replaying the same config moves it to the top instead of duplicating it.
export function pushRecord(list:RaceRecord[],record:RaceRecord,limit=historyLimit){
  const key=JSON.stringify(record.config)
  return [record,...list.filter(r=>JSON.stringify(r.config)!==key)].slice(0,limit)
}

export function loadHistory(storage:Pick<Storage,'getItem'>=localStorage){
  try{
    const raw=JSON.parse(storage.getItem(historyKey)??'[]')
    if(!Array.isArray(raw))return []
    // Drop entries from older rulesets or damaged storage rather than failing the garage.
    return raw.flatMap(entry=>{try{return [parseRecord(entry)]}catch{return []}}).slice(0,historyLimit)
  }catch{return []}
}

export function saveHistory(list:RaceRecord[],storage:Pick<Storage,'setItem'>=localStorage){
  try{storage.setItem(historyKey,JSON.stringify(list));return true}
  catch{return false}
}

export function recordFileName(record:RaceRecord){
  return `auto-crash-${record.config.seed}-${record.savedAt.slice(0,19).replace(/[:T]/g,'')}.json`
}
