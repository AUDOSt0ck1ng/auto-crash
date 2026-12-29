import test from 'node:test'
import assert from 'node:assert/strict'
import {Race,solo,hz} from '../src/game/race.ts'
import {createRecord,parseRecord,checkRecord,pushRecord,loadHistory,saveHistory,historyKey,historyLimit,favoritesKey,favoriteKey,loadFavorites,isFavorite,newFavorite,saveFavorite,removeFavorite,setFavoriteMemo,favoriteText,readFavorite} from '../src/history/history.ts'

import * as v22 from '../rulesets/v22/rules.ts'

function finished(config,Simulator=Race){
  const race=new Simulator(structuredClone(config))
  while(!race.done && race.tick<200*hz)race.step()
  return race
}
function record(seed){
  const config=solo(seed,seed%5)
  config.cars[1].skill='warp'
  config.cars[2].model='duck'
  return createRecord(config,finished(config),new Date(Date.UTC(2026,11,21,0,0,seed)))
}
function memory(){
  const data=new Map()
  return {getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,String(v)),removeItem:k=>data.delete(k),data}
}

test('a saved record replays to the same finish after JSON transport',()=>{
  const saved=record(7)
  const loaded=parseRecord(JSON.parse(JSON.stringify(saved)))
  const replay=finished(loaded.config)
  assert.deepEqual(replay.order.map(({id,time,hits})=>({id,time,hits})),saved.results)
})

test('history keeps the ten newest races and moves a replayed config to the top',()=>{
  let list=[]
  for(let seed=1;seed<=12;seed++)list=pushRecord(list,record(seed))
  assert.equal(list.length,historyLimit)
  assert.deepEqual(list.map(r=>r.config.seed),[12,11,10,9,8,7,6,5,4,3])
  list=pushRecord(list,{...record(5),savedAt:new Date().toISOString()})
  assert.deepEqual(list.map(r=>r.config.seed),[5,12,11,10,9,8,7,6,4,3])
})

test('storage round trip drops damaged and outdated entries',()=>{
  const store=memory()
  assert.deepEqual(loadHistory(store),[])
  const good=record(3)
  assert.ok(saveHistory([good],store))
  assert.deepEqual(loadHistory(store),[good])
  store.setItem(historyKey,JSON.stringify([{...good,config:{...good.config,version:12}},null,good]))
  assert.deepEqual(loadHistory(store),[good])
  store.setItem(historyKey,'{broken')
  assert.deepEqual(loadHistory(store),[])
})

test('imported v22 replays retain the original grid delays',()=>{
  const config=v22.solo(42,0)
  const saved=createRecord(config,finished(config,v22.Race))
  const replay=new v22.Race(parseRecord(saved).config)
  assert.deepEqual(replay.cars.map(c=>c.startTick),[0,12,24,36])
})
test('imports reject wrong rulesets, seeds and car settings',async()=>{
  const good=record(4)
  for(const bad of [null,[],{...good,version:2},{...good,savedAt:'yesterday'},
    {...good,config:{...good.config,version:12}},{...good,config:{...good.config,seed:-1}},
    {...good,config:{...good.config,seed:1.5}},{...good,config:{...good.config,cars:[]}},
    {...good,results:undefined}]){
    assert.throws(()=>parseRecord(bad))
  }
  // Race settings are checked by the record's own ruleset.
  for(const bad of [{...good,config:{...good.config,laps:0}},
    {...good,config:{...good.config,cars:[{...good.config.cars[0],model:'tank'}]}}]){
    await assert.rejects(checkRecord(parseRecord(bad)))
  }
  assert.deepEqual(await checkRecord(parseRecord(good)),good)
})

test('favourites list only names and memos, keep each race apart and have no limit',()=>{
  const store=memory()
  const races=Array.from({length:historyLimit+3},(_,i)=>record(i+1))
  for(const race of races){const {entry,text}=newFavorite(race);assert.ok(saveFavorite(entry,text,store))}
  const list=loadFavorites(store)
  assert.equal(list.length,historyLimit+3)
  assert.deepEqual(Object.keys(list[0]).sort(),['id','memo','name','savedAt'])
  assert.ok(!store.data.get(favoritesKey).includes('partSeed'))
  assert.ok(isFavorite(list,{...races[2],savedAt:new Date().toISOString()}))
  assert.deepEqual(readFavorite(favoriteText(list.at(-1).id,store)).record,races[0])
  assert.ok(setFavoriteMemo(list[0].id,'鴨子翻車',store))
  assert.equal(loadFavorites(store)[0].memo,'鴨子翻車')
  const {entry,text}=newFavorite(races[2])
  assert.ok(saveFavorite(entry,text,store))
  assert.equal(loadFavorites(store).length,historyLimit+3)
  assert.ok(removeFavorite(entry.id,store))
  assert.equal(loadFavorites(store).length,historyLimit+2)
  assert.equal(store.data.has(favoriteKey(entry.id)),false)
})

test('favourites keep races this build cannot replay and never overwrite damaged storage',()=>{
  const store=memory()
  const good=record(6),future={...good,config:{...good.config,version:999}}
  const {entry,text}=newFavorite(future)
  assert.ok(saveFavorite(entry,text,store))
  assert.ok(readFavorite(favoriteText(entry.id,store)).error)
  assert.equal(favoriteText(entry.id,store),text)
  assert.ok(readFavorite(null).error)
  store.setItem(favoritesKey,'{broken')
  assert.equal(loadFavorites(store),null)
  const next=newFavorite(good)
  assert.equal(saveFavorite(next.entry,next.text,store),false)
  assert.equal(store.data.get(favoritesKey),'{broken')
  assert.equal(store.data.has(favoriteKey(next.entry.id)),false)
})

test('a record keeps the player car look apart from the race, and drops looks that do not fit',async()=>{
  const {defaultPaint}=await import('../src/garage/paint.ts')
  const base=record(9),model=base.config.cars[0].model
  const look={...defaultPaint(model),colors:{...defaultPaint(model).colors,body:'#123456'}}
  const config=structuredClone(base.config)
  const withLook=createRecord(config,finished(config),new Date(base.savedAt),look)
  const loaded=parseRecord(JSON.parse(JSON.stringify(withLook)))
  assert.deepEqual(loaded.look,look)
  assert.deepEqual(loaded.results,base.results)
  assert.equal(newFavorite(loaded).entry.id,newFavorite(base).entry.id)
  const other=model==='duck'?'agile':'duck'
  for(const bad of [defaultPaint(other),{...look,skin:'removed-skin'},{...look,colors:{body:'red'}},'look'])
    assert.equal(parseRecord({...withLook,look:bad}).look,undefined)
  assert.equal(parseRecord(base).look,undefined)
})
test('a record keeps what the car card says, for casters who call the race again',async()=>{
  const {defaultPaint}=await import('../src/garage/paint.ts')
  const {soloLineup,lineupOf}=await import('../src/game/lineup.ts')
  const {config}=record(9),look=defaultPaint(config.cars[0].model),story={name:'地瓜鳥',about:'快要滅絕'}
  const made=createRecord(config,finished(config),new Date(),look,soloLineup(look,story))
  const loaded=parseRecord(JSON.parse(JSON.stringify(made)))
  assert.deepEqual(loaded.story,story)
  assert.deepEqual(lineupOf(loaded).looks[0],{paint:look,story})
  for(const bad of ['x',null,{},{name:' '},{name:7}])assert.equal(parseRecord({...made,story:bad}).story,undefined)
  assert.equal([...parseRecord({...made,story:{name:'車',about:'長'.repeat(500)}}).story.about].length,50)
  assert.equal(createRecord(config,finished(config),new Date(),look,soloLineup(look)).story,undefined)
})
