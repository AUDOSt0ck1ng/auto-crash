import * as T from 'three'
import {hz,type Race} from '../game/race'
import {springRules,teamOf} from '../game/chaos'
import {names,teamColors} from '../ui/chrome'

// What only chaos races show: the spring boards on the road and a team plate over every car.
type Pose=(d:number,x:number)=>{pos:T.Vector3,yaw:number}
const rise=.3

function stripes(){
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=128
  const pen=canvas.getContext('2d')!
  pen.fillStyle='#ffd21f'
  pen.fillRect(0,0,128,128)
  pen.strokeStyle='#22242c'
  pen.lineWidth=20
  for(let x=-128;x<=256;x+=48){
    pen.beginPath()
    pen.moveTo(x,140)
    pen.lineTo(x+140,-12)
    pen.stroke()
  }
  const map=new T.CanvasTexture(canvas)
  map.colorSpace=T.SRGBColorSpace
  return map
}
function plate(id:number){
  const canvas=document.createElement('canvas')
  canvas.width=256
  canvas.height=96
  const pen=canvas.getContext('2d')!
  pen.fillStyle=teamColors[teamOf(id)]
  pen.beginPath()
  pen.roundRect(4,4,248,88,28)
  pen.fill()
  pen.fillStyle='#fff'
  pen.font='900 58px "Noto Sans TC",sans-serif'
  pen.textAlign='center'
  pen.textBaseline='middle'
  pen.fillText(names[id],128,51)
  const map=new T.CanvasTexture(canvas)
  map.colorSpace=T.SRGBColorSpace
  const sprite=new T.Sprite(new T.SpriteMaterial({map,transparent:true,depthWrite:false}))
  sprite.scale.set(1.6,.6,1)
  return sprite
}
export function chaosScene(scene:T.Scene){
  const group=new T.Group()
  scene.add(group)
  const boards:{root:T.Group,top:T.Group,coil:T.Mesh}[]=[],plates:T.Sprite[]=[]
  let parts:{board:T.BoxGeometry,coil:T.TubeGeometry,base:T.BoxGeometry,face:T.Material,metal:T.Material,dark:T.Material}|undefined
  function createBoard(){
    if(!parts){
      const turns=Array.from({length:41},(_,i)=>new T.Vector3(.42*Math.cos(i*.5*Math.PI/2),i/40,.42*Math.sin(i*.5*Math.PI/2)))
      parts={board:new T.BoxGeometry(5.2,.12,1.7),base:new T.BoxGeometry(5,.06,1.5),
        coil:new T.TubeGeometry(new T.CatmullRomCurve3(turns),80,.07,5),
        face:new T.MeshLambertMaterial({map:stripes()}),metal:new T.MeshLambertMaterial({color:0xc9d2de}),
        dark:new T.MeshLambertMaterial({color:0x2b303b})}
    }
    const root=new T.Group(),top=new T.Group(),coil=new T.Mesh(parts.coil,parts.metal)
    const base=new T.Mesh(parts.base,parts.dark)
    base.position.y=.03
    top.add(new T.Mesh(parts.board,parts.face))
    root.add(base,coil,top)
    group.add(root)
    return {root,top,coil}
  }
  return {
    // Rulesets before chaos mode have neither springs nor teams. The followed car needs no plate:
    // it would hide the road ahead.
    update(race:Race,pose:Pose,roots:T.Object3D[],followed:number){
      group.visible=!!race.chaos
      if(!race.chaos)return
      race.springs.forEach((spring,i)=>{
        const {root,top,coil}=boards[i]??=createBoard(),{pos,yaw}=pose(spring.d,spring.x)
        root.position.copy(pos)
        root.rotation.y=yaw
        let height=.14
        for(const c of race.cars){
          const age=(c.airTicks-c.air)/hz
          if(c.air && age<rise && Math.abs(race.gap(c.airFromD-spring.d))<3 && Math.abs(c.airFromX-spring.x)<springRules.halfWidth)
            height=.14+1.2*Math.sin(Math.PI*age/rise)
        }
        top.position.y=height+.06
        coil.scale.y=height
      })
      boards.forEach(({root},i)=>{root.visible=i<race.springs.length})
      race.cars.forEach((c,i)=>{
        const sign=plates[i]??=plate(i)
        if(!sign.parent)group.add(sign)
        sign.visible=i!==followed
        sign.position.copy(roots[i].position)
        sign.position.y+=(c.model==='growth'?5.4:c.model==='duck'?3.3:2.7)+airHeight(c)
      })
    }
  }
}
type Car=Race['cars'][number]
// Hits this hard roll the car over once. The rest only make it hop and lean.
const rollAt=14
const knocked=(c:Car)=>c.knock?1-c.knock/c.knockTicks:0
// Metres above the road during a flight or after a hit. Only for show: a car hit on the ground still
// touches the others.
export function airHeight(c:Car){
  // A blast goes far higher than the bounces after landing on someone.
  if(c.air)return (c.chain?4:9)*Math.sin(Math.PI*(1-c.air/c.airTicks))
  if(!c.knock)return c.hop?.5*Math.sin(Math.PI*c.hop/hz/springRules.hopSeconds):0
  return (c.toss<rollAt?.06*c.toss:1.6+.05*c.toss)*Math.sin(Math.PI*knocked(c))
}
// Radians a hit has tipped the car, towards the side it is thrown to.
export function tumble(c:Car){
  if(!c.knock||c.air)return 0
  return -c.tossSide*(c.toss<rollAt?.035*c.toss*Math.sin(Math.PI*knocked(c)):2*Math.PI*knocked(c))
}
// Metres the chase camera shakes by, fading within a third of a second of a hit.
export function shake(c:Car){
  if(!c.knock)return 0
  const age=(c.knockTicks-c.knock)/hz
  return .022*c.toss*Math.max(0,1-age/.35)
}
