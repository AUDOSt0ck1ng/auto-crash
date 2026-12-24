import type {RaceConfig} from '../game/race.ts'

export function recordInWorker(config:RaceConfig){
  const worker=new Worker(new URL('./worker.ts',import.meta.url),{type:'module'})
  return new Promise<Uint8Array<ArrayBuffer>>((resolve,reject)=>{
    worker.onmessage=({data}:MessageEvent<{bytes?:Uint8Array<ArrayBuffer>,error?:string}>)=>
      data.bytes?resolve(data.bytes):reject(new Error(data.error))
    worker.onerror=event=>reject(new Error(event.message||'無法在背景計算比賽'))
    worker.postMessage(config)
  }).finally(()=>worker.terminate())
}
