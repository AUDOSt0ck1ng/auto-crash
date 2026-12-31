import * as T from 'three'
import {hz,type Race} from '../../game/race.ts'
import {bumperRules} from '../../../rulesets/v26/bumper.ts'
import {flightRules} from '../../../rulesets/v26/flight.ts'
import {rollAt,shake} from '../vehicles/hitPose.ts'

// What a hard crash looks like on screen: a short freeze of the picture, a stronger shake, sparks and a
// white flash. Only for show: it reads the race and never changes it, so rooms and replays stay in step.
type Car=Race['cars'][number]
// A hit that changes a car's speed by `hard` m/s always throws it; lighter scrapes show nothing extra.
export const hardHit=bumperRules.hard
// The change of speed that counts as the heaviest hit. Contacts are capped at 23 m/s at normal force.
export const topHit=24
const blastTicks=Math.round(flightRules.seconds*hz)
const clamp=(v:number)=>Math.min(1,Math.max(0,v))

// How hard a hit looks, 0 for a scrape that should show nothing, up to 1 for a blast.
export function hitStrength(toss:number,rolls=false,blast=false){
  if(blast)return 1
  if(!(toss>=hardHit))return 0
  const base=clamp((toss-hardHit)/(topHit-hardHit))
  return Math.max(.1,rolls?.25+.75*base:base)
}
// Whether the hit that knocked the car rolls it over (see tumble in hitPose.ts).
export const rolls=(c:Car)=>c.toss>=rollAt && !c.flat && !c.air
// Seconds the picture stands still for the followed car's hit.
export const holdSeconds=(strength:number)=>.06+.04*clamp(strength)
// No new freeze within this long of the last one, so a chain of hits does not stutter.
export const holdCooldown=.6
export function mayHold(now:number,lastHold:number){return now-lastHold>=holdCooldown}
// Seconds the white flash lasts, and how strong it starts.
export const flashSeconds=.12
export const flashPeak=(strength:number)=>.22+.43*clamp(strength)
export function flashLevel(strength:number,age:number){
  return age<0 || age>=flashSeconds?0:flashPeak(strength)*(1-age/flashSeconds)
}
// Which effects a hit gets. Less motion keeps the sparks, which do not move the view.
export function gates(on:boolean,lessMotion:boolean,chase:boolean,followed:boolean){
  return {
    hold:on && chase && followed,
    flash:on && !lessMotion && chase && followed,
    sparks:on,
    graded:on && !lessMotion
  }
}
// How much the chase camera's shake is scaled: heavy hits far stronger. Light knocks and the switch off
// shake as they always did; less motion does not shake at all.
export function shakeScale(toss:number,strength:number,on:boolean,lessMotion:boolean){
  if(lessMotion)return 0
  return on && toss>=hardHit?1+1.6*strength:1
}
export function chaseShake(c:Car,on:boolean,lessMotion:boolean){
  if(!c.knock)return 0
  return shake(c)*shakeScale(c.toss,hitStrength(c.toss,rolls(c)),on,lessMotion)
}

export type Hit={id:number,strength:number,partner:number,wall:number}
type Seen={knock:number,knockTicks:number,air:number,airTicks:number}
// Finds the hard hits that began since the last frame. A race that is new, went back or jumped far
// ahead (seeking) only remembers where it is, so skipping through a replay sets nothing off.
export function hitWatcher(){
  let race:Race|undefined,tick=0
  const seen:Seen[]=[]
  return (now:Race):Hit[]=>{
    const jumped=now!==race || now.tick<tick || now.tick-tick>hz/2
    const ticks=now.tick-tick
    race=now
    tick=now.tick
    const hits:Hit[]=[]
    now.cars.forEach((c,i)=>{
      const was=seen[i],knock=c.knock||0,air=c.air||0
      seen[i]={knock,knockTicks:c.knockTicks||0,air,airTicks:c.airTicks||0}
      if(jumped || !was || !ticks)return
      const knocked=knock>0 && (!was.knock || knock>was.knock || c.knockTicks!==was.knockTicks)
      const blasted=air>0 && !c.chain && c.airTicks===blastTicks && (!was.air || air>was.air)
      if(!knocked && !blasted)return
      const strength=hitStrength(knocked?c.toss:0,knocked && rolls(c),blasted)
      if(!strength)return
      const partner=c.hitBy>=0 && c.hitBy<now.cars.length && c.hitBy!==i?c.hitBy:-1
      hits.push({id:i,strength,partner:c.flat==='wall'?-1:partner,wall:c.flat==='wall'?Math.sign(c.x)||1:0})
    })
    return hits
  }
}

// Sparks and bits of bodywork, from a fixed pool: a hit never makes new geometry or materials.
const pool=192,life=.5,gravity=14
// Sparks glow: added onto the picture and drawn over the cars, since they fly from where the bodies touch
// and would hide inside them. The bits of bodywork are plain and dark.
function pooled(scene:T.Scene,material:T.Material){
  const mesh=new T.InstancedMesh(new T.BoxGeometry(1,1,1),material,pool)
  mesh.frustumCulled=false
  mesh.renderOrder=6
  mesh.count=0
  mesh.visible=false
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
  mesh.setColorAt(0,new T.Color())
  scene.add(mesh)
  return mesh
}
export function sparkPool(scene:T.Scene){
  const glow=pooled(scene,new T.MeshBasicMaterial({color:0xffffff,toneMapped:false,blending:T.AdditiveBlending,transparent:true,depthWrite:false,depthTest:false}))
  const bits=pooled(scene,new T.MeshBasicMaterial({color:0xffffff,toneMapped:false}))
  const pos=new Float32Array(pool*3),vel=new Float32Array(pool*3),age=new Float32Array(pool).fill(life),span=new Float32Array(pool).fill(life)
  // Yellow hot at first, cooling to orange; above 1 so the added light saturates.
  const debris=new Uint8Array(pool),white=new T.Color(1.5,1.1,.35),orange=new T.Color(1.3,.42,.04),grit=new T.Color(0x3a3f4f)
  let next=0,alive=0
  const spot=new T.Object3D(),ahead=new T.Vector3(),hot=new T.Color()
  const draw=(dt:number,scale:number)=>{
    let n=0,m=0
    for(let i=0;i<pool;i++){
      if(age[i]>=span[i])continue
      age[i]+=dt
      const j=i*3
      vel[j+1]-=gravity*(debris[i]?1:.6)*dt
      pos[j]+=vel[j]*dt
      pos[j+1]=Math.max(.03,pos[j+1]+vel[j+1]*dt)
      pos[j+2]+=vel[j+2]*dt
      const fade=Math.max(0,1-age[i]/span[i])
      spot.position.set(pos[j],pos[j+1],pos[j+2])
      ahead.set(pos[j]+vel[j],pos[j+1]+vel[j+1],pos[j+2]+vel[j+2])
      spot.lookAt(ahead)
      if(debris[i]){
        spot.scale.setScalar(.2*scale*(.4+.6*fade))
        spot.updateMatrix()
        bits.setMatrixAt(m,spot.matrix)
        bits.setColorAt(m++,grit)
      }else{
        spot.scale.set(.12*scale,.12*scale,Math.max(.25,.08*Math.hypot(vel[j],vel[j+1],vel[j+2]))*scale*(.4+.6*fade))
        spot.updateMatrix()
        glow.setMatrixAt(n,spot.matrix)
        glow.setColorAt(n++,hot.lerpColors(orange,white,fade*fade).multiplyScalar(.35+.65*fade))
      }
    }
    alive=n+m
    for(const [mesh,count] of [[glow,n],[bits,m]] as const){
      mesh.count=count
      mesh.visible=count>0
      if(count){
        mesh.instanceMatrix.needsUpdate=true
        mesh.instanceColor!.needsUpdate=true
      }
    }
  }
  return {
    burst(at:T.Vector3,strength:number,seed:number){
      const count=Math.round(14+34*strength),speed=4+9*strength
      for(let k=0;k<count;k++){
        const i=next
        next=(next+1)%pool
        const r=(n:number)=>{const s=Math.sin((seed+k)*12.9898+n*78.233)*43758.5453;return s-Math.floor(s)}
        const a=r(1)*Math.PI*2,up=.25+r(2)*.9,v=speed*(.45+.55*r(3))
        debris[i]=k%5===4?1:0
        vel[i*3]=Math.cos(a)*v
        vel[i*3+1]=up*v*(debris[i]?.7:1)
        vel[i*3+2]=Math.sin(a)*v
        pos.set([at.x,at.y,at.z],i*3)
        age[i]=0
        span[i]=life*(.8+.2*r(4))
      }
    },
    draw,
    get alive(){return alive},
    clear(){age.fill(life);span.fill(life);draw(0,1)}
  }
}

// The white flash over the picture. It never catches the pointer.
function flashLayer(){
  let el:HTMLDivElement|undefined
  return (level:number)=>{
    if(!el){
      if(!level || typeof document==='undefined')return
      el=document.createElement('div')
      el.className='impactFlash'
      el.setAttribute('aria-hidden','true')
      const canvas=document.querySelector('canvas')
      if(canvas)canvas.after(el)
      else document.body.append(el)
    }
    el.style.opacity=level?level.toFixed(3):'0'
    el.hidden=!level
  }
}

// One per scene. step() runs every frame after the cars are placed and says whether to keep the last
// picture; where(i) gives where car i is drawn and beside(i,side) a point at its side towards a wall.
export function impactFx(scene:T.Scene){
  const watch=hitWatcher(),sparks=sparkPool(scene),flash=flashLayer()
  let holdUntil=-1,lastHold=-Infinity,flashAt=-Infinity,flashStrength=0,seed=0,lastRace:Race|undefined
  return {
    step(race:Race,{mode,id,countdown,dt,now,on,lessMotion,where,beside}:{mode:number,id:number,countdown:number,dt:number,now:number,
      on:boolean,lessMotion:boolean,where:(i:number)=>T.Vector3,beside:(i:number,side:number)=>T.Vector3}){
      const chase=mode===1 && !countdown
      if(race!==lastRace){
        holdUntil=-1
        flashAt=-Infinity
        lastRace=race
        sparks.clear()
      }
      const hits=watch(race)
      let started=false
      // A paused replay sets nothing off; seeking was already left out by the watcher.
      if(dt>0)for(const hit of hits){
        const gate=gates(on,lessMotion,chase,hit.id===id)
        if(gate.sparks){
          const at=hit.wall?beside(hit.id,hit.wall)
            :hit.partner>=0 && where(hit.partner).distanceTo(where(hit.id))<9?where(hit.id).clone().lerp(where(hit.partner),.5)
              :where(hit.id).clone()
          at.y+=.55
          sparks.burst(at,hit.strength,seed++)
        }
        if(gate.hold && mayHold(now,lastHold)){
          // This frame is drawn; the ones after it hold it.
          holdUntil=now+holdSeconds(hit.strength)
          lastHold=now
          started=true
        }
        if(gate.flash && (now-flashAt>=flashSeconds || hit.strength>flashStrength)){
          flashAt=now
          flashStrength=hit.strength
        }
      }
      if(!on){
        holdUntil=-1
        flashAt=-Infinity
      }
      sparks.draw(dt,mode===2?4:1)
      flash(chase && !lessMotion?flashLevel(flashStrength,now-flashAt):0)
      const hold=chase && !started && now<holdUntil
      return {hold}
    }
  }
}
