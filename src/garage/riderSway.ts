import type {Rider} from './riders'

// Read storage once per animal, never on every animation frame.
const overrides=new Map<Rider,boolean|undefined>()
const key=(id:Rider)=>'auto-crash.sway.'+id

export function riderSways(id:Rider,cardDefault=false){
  if(!overrides.has(id)){
    let value
    try{value=localStorage.getItem(key(id))}catch{/* Storage may be unavailable. */}
    overrides.set(id,value==='1'?true:value==='0'?false:undefined)
  }
  return overrides.get(id)??(id==='malayan-night-heron'||cardDefault)
}

export function setRiderSway(id:Rider,enabled:boolean){
  overrides.set(id,enabled)
  try{localStorage.setItem(key(id),enabled?'1':'0')}catch{/* Keep the session preference. */}
}
