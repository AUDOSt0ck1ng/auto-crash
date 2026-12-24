import type {RaceConfig} from '../game/race.ts'
import {pack} from './pack.ts'
import {record} from './record.ts'

// Runs apart from the page, so working out a whole race never makes the picture stutter.
addEventListener('message',async({data}:MessageEvent<RaceConfig>)=>{
  try{
    const bytes=await pack(record(data))
    postMessage({bytes},{transfer:[bytes.buffer]})
  }catch(error){
    postMessage({error:String(error)})
  }
})
