// Favourites persisted in a local SQLite file by the Vite dev and preview servers.
// Each race's JSON is stored exactly as the game sent it, so a later build can still replay
// races recorded under rulesets the current build does not understand.
import {DatabaseSync} from 'node:sqlite'
import {mkdirSync} from 'node:fs'
import {dirname} from 'node:path'

export const defaultFile='data/auto-crash.db'
const idPattern=/^[0-9a-f]{8}$/
const maxRecord=1<<20

export function openFavorites(file=defaultFile){
  if(file!==':memory:')mkdirSync(dirname(file),{recursive:true})
  const db=new DatabaseSync(file)
  db.exec(`pragma journal_mode=wal;
    create table if not exists favorites(
      id text primary key,
      name text not null,
      memo text not null default '',
      saved_at text not null,
      added_at integer not null,
      record text not null)`)
  const list=db.prepare('select id,name,memo,saved_at as savedAt from favorites order by added_at desc,rowid desc')
  const read=db.prepare('select record from favorites where id=?')
  // Adding a race already stored moves it to the top and keeps its memo.
  const save=db.prepare(`insert into favorites(id,name,memo,saved_at,added_at,record) values(?,?,?,?,?,?)
    on conflict(id) do update set name=excluded.name,memo=excluded.memo,saved_at=excluded.saved_at,added_at=excluded.added_at,record=excluded.record`)
  const memo=db.prepare('update favorites set memo=? where id=?')
  const remove=db.prepare('delete from favorites where id=?')
  let clock=0
  return {
    list:()=>list.all().map(row=>({...row})),
    text:id=>read.get(id)?.record??null,
    save(entry,text){
      clock=Math.max(Date.now(),clock+1)
      save.run(entry.id,entry.name,entry.memo,entry.savedAt,clock,text)
    },
    memo:(id,text)=>memo.run(text,id).changes>0,
    remove:id=>{remove.run(id)},
    close:()=>db.close()
  }
}

const isText=(value,limit)=>typeof value==='string' && value.length<=limit
function validEntry(entry,id){
  return entry && entry.id===id && isText(entry.name,200) && isText(entry.memo,200) && isText(entry.savedAt,64)
}
function body(req){
  return new Promise((resolve,reject)=>{
    let size=0
    const chunks=[]
    req.on('data',chunk=>{
      size+=chunk.length
      if(size>maxRecord*2)reject(Error('too large'))
      else chunks.push(chunk)
    })
    req.on('end',()=>{try{resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')))}catch(error){reject(error)}})
    req.on('error',reject)
  })
}
// raw sends stored JSON text exactly as it was saved.
function send(res,status,data,raw=false){
  res.statusCode=status
  res.setHeader('content-type','application/json; charset=utf-8')
  res.setHeader('cache-control','no-store')
  res.end(raw?data:JSON.stringify(data))
}

// Handles a request whose URL is relative to /api/favorites: "/" or "/<id>".
export async function handle(store,req,res){
  // Only the game's own page may change the file: refuse requests sent from another site.
  const origin=req.headers.origin
  if(origin && URL.parse(origin)?.host!==req.headers.host)return send(res,403,{error:'forbidden'})
  const path=(req.url??'/').split('?')[0]
  try{
    if(path==='/' || path===''){
      if(req.method==='GET')return send(res,200,store.list())
      return send(res,405,{error:'method'})
    }
    const id=path.slice(1)
    if(!idPattern.test(id))return send(res,404,{error:'not found'})
    if(req.method==='GET'){
      const text=store.text(id)
      return text===null?send(res,404,{error:'not found'}):send(res,200,text,true)
    }
    if(req.method==='DELETE'){store.remove(id);return send(res,200,{ok:true})}
    if(req.method==='PUT'){
      const {entry,text}=await body(req)
      if(!validEntry(entry,id) || !isText(text,maxRecord))return send(res,400,{error:'invalid'})
      JSON.parse(text)
      store.save(entry,text)
      return send(res,200,{ok:true})
    }
    if(req.method==='PATCH'){
      const {memo}=await body(req)
      if(!isText(memo,200))return send(res,400,{error:'invalid'})
      return store.memo(id,memo)?send(res,200,{ok:true}):send(res,404,{error:'not found'})
    }
    return send(res,405,{error:'method'})
  }catch{
    return send(res,400,{error:'invalid'})
  }
}

export function favoritesPlugin(file=defaultFile){
  let store
  const mount=server=>{
    store??=openFavorites(file)
    server.middlewares.use('/api/favorites',(req,res)=>{void handle(store,req,res)})
  }
  return {name:'favorites-sqlite',configureServer:mount,configurePreviewServer:mount}
}
