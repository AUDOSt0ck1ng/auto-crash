import {createCard,fetchStatus,pickedCard,saveSettings,settings,type Card,type Status} from './casterStore.ts'
import type {CasterText} from './casterText.ts'

let asked:Promise<Status|null>|undefined
// What the dev server has, or null on the public site, where there is nowhere to keep a caster.
export const casterHome=():Promise<Status|null>=>asked??=fetchStatus().finally(()=>{asked=undefined})

const listeners=new Set<(card:Card)=>void>()
export const onCasterKept=(listener:(card:Card)=>void)=>{listeners.add(listener)}

// The new caster gets the voice and agency of the one on duty, but neither their seat nor the microphone.
export async function keepCaster(profile:CasterText):Promise<Card>{
  const status=await casterHome()
  if(!status)throw Error('線上版不能存主播。')
  const now=pickedCard(status)
  const made=await createCard({...profile,agent:now?.agent??status.agents.find(a=>a.found)?.name??status.agents[0]?.name??'claude',
    dub:now?.dub??'windows',voice:now?.voice??null,simplify:now?.simplify===true})
  // Pin who is on duty: the new folder may sort before theirs.
  saveSettings(now?{...settings(),caster:now.id}:{on:false,caster:null,partner:null})
  for(const listener of listeners)listener(made)
  return made
}
