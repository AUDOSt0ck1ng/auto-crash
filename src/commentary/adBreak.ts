import {ads,adPaint,shotAt,type Ad} from './ads'
import {Deck} from './staff'
import {dressShowCar,prepareThumbnail,renderShowCar} from '../rendering/scene'

// Puts a commercial on the whole screen: the show car in the hangar's studio, with the words over it.
const deck=new Deck(ads)
type Airing={ad:Ad,box:HTMLElement,start?:number,last:number,end:()=>void}
let airing:Airing|undefined

// done resolves when the ad is over or stopped. host is what stays on screen over it.
export function playAd(host:HTMLElement){
  const ad=deck.next()!,box=document.createElement('div'),main=host.parentElement!
  box.className='adBreak'
  box.setAttribute('aria-hidden','true')
  box.innerHTML='<b>廣告</b><p></p><small></small>'
  let end=()=>{}
  const done=new Promise<void>(resolve=>{
    let over=false
    end=()=>{
      if(over)return
      over=true
      if(airing?.box===box)airing=undefined
      box.remove()
      host.classList.remove('onAd')
      main.classList.remove('adOn')
      resolve()
    }
  })
  let stopped=false
  void prepareThumbnail(adPaint(ad)).then(()=>{
    if(stopped)return
    dressShowCar(adPaint(ad))
    host.append(box)
    host.classList.add('onAd')
    main.classList.add('adOn')
    airing={ad,box,last:0,end}
  }).catch(error=>{
    console.warn('Ad',error)
    end()
  })
  return {done,stop:()=>{
    stopped=true
    end()
  }}
}
// Draws the ad instead of the game's own picture. Whether there was one.
export function renderAd(now:number){
  if(!airing)return false
  const {ad,box,end}=airing
  airing.start??=now
  const found=shotAt(ad,(now-airing.start)/1000)
  if(!found){
    end()
    return false
  }
  const {shot,at}=found,dt=Math.min(.1,(now-(airing.last||now))/1000)
  airing.last=now
  const line=box.querySelector('p')!
  if(line.textContent!==shot.text){
    line.textContent=shot.text
    box.querySelector('small')!.textContent=shot.small??''
    // Starts the entrance of the words again.
    line.getAnimations().forEach(a=>{a.currentTime=0})
  }
  const q=at/shot.seconds,mix=([a,b]:[number,number])=>a+(b-a)*q
  renderShowCar(mix(shot.yaw??[-.7,-.7]),mix(shot.zoom??[1.2,1.2]),shot.move,at,dt)
  return true
}
