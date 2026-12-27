// Keeps the screen on while the game is open. The system drops the lock whenever the page is hidden,
// so it is taken again when the page comes back. Without the Wake Lock API, or when it is refused,
// the screen simply may sleep: no stand-in tricks.
type Lock={released:boolean}
type Waker={wakeLock?:{request:(type:'screen')=>Promise<Lock>}}
type Page=Pick<Document,'visibilityState'|'addEventListener'>

export function keepAwake(nav:Waker=navigator as Waker,doc:Page=document){
  const wake=nav.wakeLock
  if(typeof wake?.request!=='function')return
  let lock:Lock|undefined,asking=false
  const take=()=>{
    if(asking || (lock && !lock.released) || doc.visibilityState!=='visible')return
    asking=true
    let asked:Promise<Lock>
    try{asked=Promise.resolve(wake.request('screen'))}
    catch{asked=Promise.reject()}
    asked.then(taken=>{lock=taken},()=>{}).finally(()=>{asking=false})
  }
  doc.addEventListener('visibilitychange',take)
  take()
}
