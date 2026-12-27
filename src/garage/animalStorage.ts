import type {AnimalCard} from './animalCard.ts'

// A database of its own: raising the version of the skins' would lock out pages of an older game.
export type StoredAnimal={key:string,card:AnimalCard,thumb?:string}
let database:IDBDatabase|undefined

function open(){
  return new Promise<IDBDatabase>((resolve,reject)=>{
    const request=indexedDB.open('auto-crash-animals',1)
    request.onerror=()=>reject(request.error)
    request.onupgradeneeded=()=>request.result.createObjectStore('animals',{keyPath:'key'})
    request.onsuccess=()=>{
      request.result.onversionchange=()=>request.result.close()
      resolve(request.result)
    }
  })
}
function finished(tx:IDBTransaction){
  return new Promise<void>((resolve,reject)=>{
    tx.oncomplete=()=>resolve()
    tx.onabort=()=>reject(tx.error??Error('動物儲存失敗'))
  })
}
export async function readAnimals():Promise<StoredAnimal[]>{
  database?.close()
  database=undefined
  const db=await open(),tx=db.transaction('animals'),rows=tx.objectStore('animals').getAll()
  await finished(tx)
  database=db
  return rows.result
}
// Changes one record from what is stored now, which another tab may have written. change returns undefined to leave it.
export async function changeAnimal(key:string,change:(stored?:StoredAnimal)=>StoredAnimal|undefined):Promise<StoredAnimal|undefined>{
  if(!database)throw Error('瀏覽器的儲存空間無法使用')
  const tx=database.transaction('animals','readwrite'),store=tx.objectStore('animals'),read=store.get(key)
  let found:StoredAnimal|undefined,problem:unknown
  read.onsuccess=()=>{
    found=read.result
    try{
      const next=change(found)
      if(next)store.put(next)
    }catch(error){
      problem=error
      tx.abort()
    }
  }
  try{await finished(tx)}catch(error){throw problem??error}
  return found
}
export async function deleteAnimal(key:string){
  if(!database)throw Error('瀏覽器的儲存空間無法使用')
  const tx=database.transaction('animals','readwrite')
  tx.objectStore('animals').delete(key)
  await finished(tx)
}
