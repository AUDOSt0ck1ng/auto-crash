import * as T from 'three'
import {hz,type Race} from '../../game/race'
import {fateScene} from './fateScene'
import {pitScene} from './pitScene'
import {teamOf} from '../../game/chaos'
import {airHeight} from '../vehicles/hitPose.ts'
import {teamColors} from '../../ui/chrome'
import {names as stock} from '../../game/lineup'

// The acceleration pads of chaos races, and the plate over every car: its team in chaos races, and its
// driver whenever several people take part. Also hands on to the die and to the signs of cars in the pits.
type Pose=(d:number,x:number)=>{pos:T.Vector3,yaw:number,pitch:number}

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
function plate(text:string,color:string){
  const canvas=document.createElement('canvas'),pen=canvas.getContext('2d')!
  const font=(size:number)=>`900 ${size}px "Noto Sans TC",sans-serif`
  pen.font=font(58)
  // Long names get a wider plate first, then smaller letters.
  const wide=pen.measureText(text).width,size=Math.min(58,58*420/wide)
  canvas.width=Math.max(256,Math.ceil(wide*size/58)+80)
  canvas.height=96
  pen.fillStyle=color
  pen.beginPath()
  pen.roundRect(4,4,canvas.width-8,88,28)
  pen.fill()
  pen.fillStyle='#fff'
  pen.font=font(size)
  pen.textAlign='center'
  pen.textBaseline='middle'
  pen.fillText(text,canvas.width/2,51)
  const map=new T.CanvasTexture(canvas)
  map.colorSpace=T.SRGBColorSpace
  const sprite=new T.Sprite(new T.SpriteMaterial({map,transparent:true,depthWrite:false}))
  sprite.scale.set(.6*canvas.width/96,.6,1)
  return sprite
}
export function chaosScene(scene:T.Scene){
  const group=new T.Group()
  scene.add(group)
  const drawFate=fateScene(scene),pits=new T.Group(),drawPits=pitScene(pits)
  scene.add(pits)
  const boards:T.Mesh[]=[],plates:(T.Sprite|undefined)[]=[]
  let names:readonly string[]=stock,always=false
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
    // always shows the plates in a racing event too.
    setSigns(next:readonly string[],show:boolean){
      names=next
      always=show
      plates.forEach((sign,i)=>{
        sign?.removeFromParent()
        sign?.material.map?.dispose()
        sign?.material.dispose()
        plates[i]=undefined
      })
    },
    // Rulesets before chaos mode have neither pads nor teams. The followed car needs no plate:
    // it would hide the road ahead.
    update(race:Race,pose:Pose,roots:T.Object3D[],followed:number){
      group.visible=!!race.chaos||always
      drawFate(race,pose,roots)
      // After a racing event the cars stand side by side, right in front of the camera.
      const named=(i:number)=>group.visible && i!==followed && (!!race.chaos||!race.done)
      const heights=race.cars.map(c=>(c.model==='growth'?5.4:c.model==='duck'?3.3:2.7)+airHeight(c))
      // Above the plate, where there is one.
      drawPits(race,roots,heights.map((height,i)=>height+(named(i)?.9:0)))
      if(!group.visible)return
      const pads=race.pads??[]
      pads.forEach((pad,i)=>{
        const board=boards[i]??=createBoard(),{pos,yaw,pitch}=pose(pad.d,pad.x)
        board.position.copy(pos)
        // Above the asphalt and its lane lines, or the overview hides it.
        board.position.y+=.08
        board.rotation.set(-pitch,yaw,0,'YXZ')
      })
      if(face)face.map!.offset.y=-(race.tick/hz*1.5)%1
      boards.forEach((board,i)=>{board.visible=i<pads.length})
      race.cars.forEach((_,i)=>{
        const sign=plates[i]??=plate(names[i],race.chaos?teamColors[teamOf(i)]:'#161925')
        if(!sign.parent)group.add(sign)
        sign.visible=named(i)
        sign.position.copy(roots[i].position)
        sign.position.y+=heights[i]
      })
    }
  }
}
