import * as T from 'three'
import {hz,type Race} from '../game/race'
import {teamOf} from '../game/chaos'
import {names,teamColors} from '../ui/chrome'

// What only chaos races show: the acceleration pads on the road and a team plate over every car.
type Pose=(d:number,x:number)=>{pos:T.Vector3,yaw:number}

// Arrows along the road, running forwards.
function arrows(){
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=128
  const pen=canvas.getContext('2d')!
  pen.fillStyle='#ff5a1f'
  pen.fillRect(0,0,128,128)
  pen.strokeStyle='#ffe14a'
  pen.lineWidth=22
  for(const y of [-64,0,64,128]){
    pen.beginPath()
    pen.moveTo(14,y+58)
    pen.lineTo(64,y+14)
    pen.lineTo(114,y+58)
    pen.stroke()
  }
  const map=new T.CanvasTexture(canvas)
  map.colorSpace=T.SRGBColorSpace
  map.wrapT=T.RepeatWrapping
  map.repeat.y=2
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
  const boards:T.Mesh[]=[],plates:T.Sprite[]=[]
  let geometry:T.PlaneGeometry|undefined,face:T.MeshBasicMaterial|undefined
  function createBoard(){
    // Flat on the road with the arrows pointing the way cars drive.
    geometry??=new T.PlaneGeometry(3,6).rotateX(-Math.PI/2).rotateY(Math.PI)
    face??=new T.MeshBasicMaterial({map:arrows(),polygonOffset:true,polygonOffsetFactor:-2})
    const board=new T.Mesh(geometry,face)
    group.add(board)
    return board
  }
  return {
    // Rulesets before chaos mode have neither pads nor teams. The followed car needs no plate:
    // it would hide the road ahead.
    update(race:Race,pose:Pose,roots:T.Object3D[],followed:number){
      group.visible=!!race.chaos
      if(!race.chaos)return
      race.pads.forEach((pad,i)=>{
        const board=boards[i]??=createBoard(),{pos,yaw}=pose(pad.d,pad.x)
        board.position.copy(pos)
        board.position.y+=.04
        board.rotation.y=yaw
      })
      if(face)face.map!.offset.y=-(race.tick/hz*1.5)%1
      boards.forEach((board,i)=>{board.visible=i<race.pads.length})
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
  if(!c.knock)return 0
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
