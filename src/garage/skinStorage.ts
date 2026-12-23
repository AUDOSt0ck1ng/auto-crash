import type {SkinCard} from './skinCard.ts'

const legacyKey='auto-crash.skinCards'
let database:IDBDatabase|undefined

function open(){
  return new Promise<IDBDatabase>((resolve,reject)=>{
    const request=indexedDB.open('auto-crash-skins',1)
    let blocked=false
    request.onblocked=()=>{blocked=true;reject(Error('請關閉其他遊戲分頁後重新整理'))}
    request.onerror=()=>reject(request.error)
    request.onupgradeneeded=()=>{
      request.result.createObjectStore('cards',{keyPath:'id'})
      request.result.createObjectStore('migration')
    }
    request.onsuccess=()=>{
      const db=request.result
      db.onversionchange=()=>db.close()
      if(blocked)db.close()
      else resolve(db)
    }
  })
}

function committed(tx:IDBTransaction){
  return new Promise<void>((resolve,reject)=>{
    tx.oncomplete=()=>resolve()
    tx.onabort=()=>reject(tx.error??Error('造型儲存失敗'))
  })
}

export async function writeSkin(change:(store:IDBObjectStore)=>void){
  if(!database)throw Error('造型資料庫無法使用，請重新整理後再試')
  const tx=database.transaction('cards','readwrite')
  change(tx.objectStore('cards'))
  await committed(tx)
}

export async function loadSkins(parse:(raw:unknown)=>SkinCard){
  const legacy:SkinCard[]=[]
  let source:string|null=null,clean=true
  try{
    source=localStorage.getItem(legacyKey)
    const data=JSON.parse(source??'[]')
    if(!Array.isArray(data))throw Error('造型收藏格式錯誤')
    for(const raw of data){
      try{legacy.push(parse(raw))}catch{clean=false}
    }
  }catch{clean=false}

  const cards=new Map<string,SkinCard>()
  let db:IDBDatabase|undefined
  try{
    db=await open()
    const tx=db.transaction(['cards','migration'],'readwrite')
    const store=tx.objectStore('cards'),meta=tx.objectStore('migration')
    const marker=meta.get(legacyKey),rows=store.getAll()
    rows.onsuccess=()=>{
      for(const row of rows.result){
        try{const card=parse(row);cards.set(card.id,card)}catch{ /* Isolate damaged records. */ }
      }
      // Commit the marker with the cards so a retained backup cannot resurrect deletions.
      if(marker.result){clean=false;return}
      if(!source)return
      meta.put(true,legacyKey)
      const ids=new Set(rows.result.map(row=>row.id))
      for(const card of legacy){
        if(ids.has(card.id)){clean=false;continue}
        ids.add(card.id)
        cards.set(card.id,card)
        store.add(card)
      }
    }
    await committed(tx)
    database?.close()
    database=db
  }catch(error){
    db?.close()
    database=undefined
    console.warn('造型收藏目前僅供讀取',error)
    for(const card of legacy)if(!cards.has(card.id))cards.set(card.id,card)
    return cards.values()
  }
  try{
    if(clean&&source&&localStorage.getItem(legacyKey)===source)localStorage.removeItem(legacyKey)
  }catch{ /* A committed migration remains authoritative. */ }
  return cards.values()
}
