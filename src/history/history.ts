import type {Race,RaceConfig} from '../game/race.ts'
import {isSupported,simulator} from '../../rulesets/index.ts'
import {parsePaint,type Paint} from '../garage/paint.ts'
import {readStory,type CarStory} from '../garage/carStory.ts'
import {cleanName,lineupOf,teamLabels,type Lineup} from '../game/lineup.ts'
import {outcome,teamOf} from '../game/chaos.ts'

// The config alone replays a race exactly. Results are kept only to label the list. look is how
// the player's car looked, so a replay shows it again; it never affects the race. players is only there
// when several people took part: which car was the own one (-1 for a spectator), the names, and who was a person.
export type RaceRecord={version:1,savedAt:string,config:RaceConfig,results:{id:number,time:number,hits:number}[],look?:Paint,
  // What the player's car card says of the car, for casters who call the race again.
  story?:CarStory,
  // The own car of a single player who did not drive the first one.
  me?:number,
  players?:Pick<Required<Lineup>,'me'|'names'|'humans'>}
export const historyLimit=10
export const historyKey='auto-crash.history'

export function createRecord(config:RaceConfig,race:Race,savedAt=new Date(),look?:Paint,lineup?:Lineup):RaceRecord{
  const record:RaceRecord={version:1,savedAt:savedAt.toISOString(),config:structuredClone(config),
    results:race.order.map(({id,time,hits})=>({id,time,hits}))}
  if(look){
    record.look=structuredClone(look)
    const story=lineup?.looks[lineup.me]?.story
    if(story)record.story={...story}
  }
  if(lineup?.humans)record.players=structuredClone({me:lineup.me,names:lineup.names,humans:lineup.humans})
  else if(lineup?.me)record.me=lineup.me
  return record
}

// A look that is damaged, names a removed skin or another model is dropped, not fatal: the
// replay then shows the player's current look.
function readLook(value:unknown,model:string){
  try{
    const look=parsePaint(value)
    return look.model===model?look:undefined
  }catch{return undefined}
}

// Damaged names are dropped too: the race then replays with the stock ones.
function readPlayers(value:unknown,cars:number):RaceRecord['players']{
  if(!value || typeof value!=='object')return undefined
  const {me,names,humans}=value as Required<Lineup>
  if(!Number.isInteger(me) || me<-1 || me>=cars || !Array.isArray(names) || names.length!==cars || names.some(n=>!n || cleanName(n)!==n) ||
    !Array.isArray(humans) || humans.length!==cars || humans.some(h=>typeof h!=='boolean'))return undefined
  return {me,names:[...names],humans:[...humans]}
}

// Checks a record's shape. checkRecord then lets the record's own ruleset check the race settings.
export function parseRecord(value:unknown):RaceRecord{
  if(!value || typeof value!=='object' || Array.isArray(value))throw Error('請提供比賽紀錄 JSON 物件')
  const {version,savedAt,config,results,look,story,players,me}=value as RaceRecord
  if(version!==1)throw Error('不支援的紀錄版本')
  if(typeof savedAt!=='string' || isNaN(Date.parse(savedAt)))throw Error('紀錄時間無效')
  if(!config || typeof config!=='object')throw Error('缺少比賽設定')
  if(!isSupported(config.version))throw Error(`規則版本 ${config.version} 無法在這個版本重播`)
  if(!Number.isInteger(config.seed) || config.seed<0 || config.seed>0xffffffff)throw Error('Seed 必須是 0 至 4294967295 的整數')
  if(!Array.isArray(config.cars) || !config.cars.length)throw Error('缺少參賽車輛')
  if(!Array.isArray(results))throw Error('缺少比賽結果')
  const record:RaceRecord={version,savedAt,config:structuredClone(config),
    results:results.map(({id,time,hits})=>({id:Number(id),time:Number(time),hits:Number(hits)}))}
  const people=readPlayers(players,config.cars.length)
  if(people)record.players=people
  else if(Number.isInteger(me) && me!>0 && me!<config.cars.length)record.me=me
  const shown=look===undefined?undefined:readLook(look,config.cars[people?.me??record.me??0]?.model)
  if(shown){
    record.look=shown
    const told=readStory(story)
    if(told)record.story=told
  }
  return record
}

// Loads the record's own ruleset and builds the race once, so invalid settings fail before the replay starts.
export async function checkRecord(record:RaceRecord){
  const sim=await simulator(record.config.version)
  try{new sim.Race(structuredClone(record.config))}catch(error){throw Error('比賽設定無效：'+(error as Error).message,{cause:error})}
  return record
}

// Who won a chaos race, with the own team's points first.
export function teamResult(record:RaceRecord,verb:string,colon:string){
  const lineup=lineupOf(record),{team,score}=outcome(record.results,record.config)
  const own=lineup.me>=0 && teamOf(lineup.me)===1?[score[1],score[0]]:score
  return teamLabels(lineup)[team]+verb+own.join(colon)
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

// Favourites have no limit and are never dropped. The list holds only a name and a memo per race;
// each race's JSON is stored under its own key and read only when it is replayed or exported.
// A race this build cannot replay (a newer or retired ruleset) stays stored as it was, so it
// can still be exported, and a build that understands it can replay it.
export const favoritesKey='auto-crash.favorites'
export const favoriteKey=(id:string)=>`auto-crash.favorite.${id}`
export type FavoriteEntry={id:string,name:string,memo:string,savedAt:string}
type Store=Pick<Storage,'getItem'|'setItem'|'removeItem'>

// FNV-1a over the config, so the same race always gets the same id.
export function favoriteId(record:RaceRecord){
  const text=JSON.stringify(record.config)
  let hash=0x811c9dc5
  for(let i=0;i<text.length;i++)hash=Math.imul(hash^text.charCodeAt(i),0x01000193)>>>0
  return hash.toString(16).padStart(8,'0')
}

export function newFavorite(record:RaceRecord){
  const entry:FavoriteEntry={id:favoriteId(record),name:recordFileName(record).replace(/\.json$/,''),memo:'',savedAt:record.savedAt}
  return {entry,text:JSON.stringify(record)}
}

// Null means the stored list is unreadable: callers must not overwrite it.
export function loadFavorites(storage:Pick<Storage,'getItem'>=localStorage):FavoriteEntry[]|null{
  try{
    const text=storage.getItem(favoritesKey)
    if(text===null)return []
    const list=JSON.parse(text)
    return Array.isArray(list)?list:null
  }catch{return null}
}

export const isFavorite=(list:FavoriteEntry[],record:RaceRecord)=>{
  const id=favoriteId(record)
  return list.some(entry=>entry?.id===id)
}

function writeList(change:(list:FavoriteEntry[])=>FavoriteEntry[],storage:Store){
  const list=loadFavorites(storage)
  if(!list)return false
  try{storage.setItem(favoritesKey,JSON.stringify(change(list)));return true}
  catch{return false}
}

// Newest first; adding a race already in the list moves it to the top.
export function saveFavorite(entry:FavoriteEntry,text:string,storage:Store=localStorage){
  try{storage.setItem(favoriteKey(entry.id),text)}catch{return false}
  if(writeList(list=>[entry,...list.filter(e=>e?.id!==entry.id)],storage))return true
  storage.removeItem(favoriteKey(entry.id))
  return false
}

export function removeFavorite(id:string,storage:Store=localStorage){
  if(!writeList(list=>list.filter(e=>e?.id!==id),storage))return false
  storage.removeItem(favoriteKey(id))
  return true
}

export const setFavoriteMemo=(id:string,memo:string,storage:Store=localStorage)=>
  writeList(list=>list.map(e=>e?.id===id?{...e,memo}:e),storage)

export const favoriteText=(id:string,storage:Pick<Storage,'getItem'>=localStorage)=>storage.getItem(favoriteKey(id))

// Reads one stored race on demand.
export function readFavorite(text:string|null):{record:RaceRecord,error?:undefined}|{record?:undefined,error:string}{
  if(text===null)return {error:'找不到這場的紀錄資料'}
  try{return {record:parseRecord(JSON.parse(text))}}
  catch(error){return {error:error instanceof SyntaxError?'紀錄資料損壞':(error as Error).message}}
}
