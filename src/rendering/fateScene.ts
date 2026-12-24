import * as T from 'three'
import {hz,type Race} from '../game/race'
import {fateAge,fateRules,fateSeconds,spikesUp} from '../game/chaos'

// What the die puts on the road: spikes, spring boards, and a spotlight and a sign over a car being sent back.
type Pose=(d:number,x:number)=>{pos:T.Vector3,yaw:number}
function stripes(a:string,b:string){
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=128
  const pen=canvas.getContext('2d')!
  pen.fillStyle=a
  pen.fillRect(0,0,128,128)
  pen.strokeStyle=b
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
function sign(text:string,color:string,tilt=0){
  const canvas=document.createElement('canvas')
  canvas.width=512
  canvas.height=192
  const pen=canvas.getContext('2d')!
  pen.translate(256,96)
  pen.rotate(tilt)
  pen.fillStyle='#fff'
  pen.strokeStyle=color
  pen.lineWidth=14
  pen.beginPath()
  pen.roundRect(-222,-58,444,116,20)
  pen.fill()
  pen.stroke()
  pen.fillStyle=color
  pen.font='900 84px "Noto Sans TC",sans-serif'
  pen.textAlign='center'
  pen.textBaseline='middle'
  pen.fillText(text,0,5)
  const map=new T.CanvasTexture(canvas)
  map.colorSpace=T.SRGBColorSpace
  const sprite=new T.Sprite(new T.SpriteMaterial({map,transparent:true,depthTest:false}))
  sprite.scale.set(3,1.125,1)
  sprite.renderOrder=95
  return sprite
}
function build(group:T.Group){
  const metal=new T.MeshLambertMaterial({color:0xc9d2de}),dark=new T.MeshLambertMaterial({color:0x2b303b})
  const warning=new T.MeshBasicMaterial({map:stripes('#ff3b30','#ffffff')})
  const cone=new T.ConeGeometry(.13,.5,6),bed=new T.BoxGeometry(3.1,.06,1.6)
  const spikes=[0,1].map(()=>{
    const root=new T.Group(),teeth=new T.InstancedMesh(cone,metal,24),spot=new T.Matrix4()
    for(let i=0;i<24;i++)teeth.setMatrixAt(i,spot.makeTranslation(-1.31+.375*(i%8),.25,-.5+.5*Math.floor(i/8)))
    const base=new T.Mesh(bed,warning)
    base.position.y=.09
    root.add(base,teeth)
    group.add(root)
    return {root,teeth}
  })
  const face=new T.MeshLambertMaterial({map:stripes('#ffd21f','#22242c')})
  const top=new T.BoxGeometry(2.9,.12,1.7),foot=new T.BoxGeometry(2.7,.06,1.5)
  const turns=Array.from({length:41},(_,i)=>new T.Vector3(.42*Math.cos(i*Math.PI/4),i/40,.42*Math.sin(i*Math.PI/4)))
  const spring=new T.TubeGeometry(new T.CatmullRomCurve3(turns),80,.07,5)
  function board(){
    const root=new T.Group(),lid=new T.Mesh(top,face),coil=new T.Mesh(spring,metal),base=new T.Mesh(foot,dark)
    base.position.y=.09
    coil.position.y=.1
    root.add(base,coil,lid)
    group.add(root)
    return {root,lid,coil}
  }
  const beam=new T.Mesh(new T.ConeGeometry(3.4,16,24,1,true),
    new T.MeshBasicMaterial({color:0xfff3b0,transparent:true,opacity:.1,side:T.DoubleSide,depthWrite:false}))
  const signs={protest:sign('我抗議！','#e8590c'),denied:sign('抗議無效','#d6202a',-.09),upheld:sign('抗議成功','#15924a',-.09)}
  group.add(beam,...Object.values(signs))
  return {spikes,board,boards:[] as ReturnType<typeof board>[],beam,signs}
}
export function fateScene(scene:T.Scene){
  const group=new T.Group()
  scene.add(group)
  let kit:ReturnType<typeof build>|undefined
  // Rulesets before chaos mode have no die.
  return (race:Race,pose:Pose,roots:T.Object3D[])=>{
    const {fate}=race
    group.visible=!!fate && !race.done
    if(!fate || race.done)return
    const {spikes,board,boards,beam,signs}=kit??=build(group),age=fateAge(race)
    spikes.forEach(({root,teeth},i)=>{
      root.visible=i<fate.lanes.length
      if(!root.visible)return
      const {pos,yaw}=pose(fate.at,fate.lanes[i]),up=spikesUp(race)
      root.position.copy(pos)
      root.rotation.y=yaw
      // The marked strip blinks until the teeth shoot up.
      if(!up)root.visible=age*4%1<.65
      teeth.visible=up
      teeth.scale.y=Math.min(1,.05+(age-fateRules.up)*6)
    })
    while(boards.length<fate.boards.length)boards.push(board())
    const grown=Math.max(.02,Math.min(1,(age-fateRules.acts)*4,(fateSeconds.springs-age)*4))
    boards.forEach(({root,lid,coil},i)=>{
      root.visible=i<fate.boards.length
      if(!root.visible)return
      const {pos,yaw}=pose(fate.boards[i].d,fate.boards[i].x),height=(.38+.07*Math.sin(age*9+i))*grown
      root.position.copy(pos)
      root.rotation.y=yaw
      coil.scale.y=height
      lid.position.y=.16+height
    })
    const target=fate.carId<0?undefined:roots[fate.carId],protest=target && age>=fateRules.acts && !fate.verdict
    beam.visible=!!target && !fate.verdict
    signs.protest.visible=!!protest
    signs.denied.visible=fate.verdict==='denied' && age<fateRules.carry
    signs.upheld.visible=fate.verdict==='upheld'
    if(!target)return
    beam.position.copy(target.position).y+=8
    for(const s of Object.values(signs)){
      s.position.copy(target.position).y+=race.cars[fate.carId].model==='growth'?4.8:2.7
    }
    signs.protest.position.y+=.25*Math.abs(Math.sin(race.tick/hz*11))
    // A stamp lands: large first, then its size.
    const slam=1+2*Math.max(0,1-(age-fateRules.verdict)*6)
    for(const s of [signs.denied,signs.upheld])s.scale.set(3*slam,1.125*slam,1)
  }
}
