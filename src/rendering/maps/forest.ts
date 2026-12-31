import * as T from 'three'
import {random} from '../../game/race'
import {buildRoad,roadSegments,type Pit} from './road.ts'
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import {mesh,box,white} from '../primitives.ts'
import {carShell} from '../vehicles/carShell'
import {buildPitProps} from './pitProps.ts'
import {pines,repaint} from './greenery.ts'
import {buildPlants} from './plants.ts'
import {buildRaceOffice,controlGuard,garages,officeBack,officeEnd,officeFront} from './raceOffice.ts'
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js'
import type {currentTrack} from '../../game/track'

type Track=typeof currentTrack

export async function buildForest(scene:T.Scene,world:T.Group,track:Track){
  const {length,radius}=track
  const sky=0x85dafa
  scene.background=new T.Color(sky)
  scene.fog=new T.Fog(sky,75,290)
  box(world,0x90c969,-radius,-.55,0,460,1,460)
  const {segment}=roadSegments(length)
  // Align the service road with complete curb segments on the first straight.
  const pit={start:3*segment,inlet:16*segment,outlet:50*segment,end:63*segment}
  buildRoad(world,track,pit)
  const rng=random(track.decorationSeed)
  const updateGate=await decorateForest(scene,world,rng,pit,track)
  for(let i=0;i<44;i++){
    const a=i*6.28/44

    mesh(world,new T.ConeGeometry(25+rng()*32,35+rng()*60,7),i%2?0x5998ad:0x74bdb2,
      150*Math.sin(a)-radius,0,170*Math.cos(a))
    for(let j=0;j<3;j++) box(world,white,118*Math.sin(a)+j*6,24+i%5*5,143*Math.cos(a),12,4+j%2*5,9)
  }
  return updateGate
}

// Only these models are bundled. The complete catalogue is available in previews/models.html.
const sources=import.meta.glob<string>('../../../assets/art/{racing-kit/{grandStandCovered,tent,flagCheckers,lightPostModern},nature/tree_{pine*,default,oak}}.glb',
  {eager:true,query:'?url',import:'default'})
const forestTrees=[...pines,'tree_default','tree_oak']
type Placement=[distance:number,offset:number,size:number,turn?:number]
const loader=new GLTFLoader()
async function place(sample:Track["sample"],scene:T.Scene,name:string,axis:'x'|'y'|'z',points:Placement[]){
  const model=(await loader.loadAsync(sources['../../../assets/art/'+(name.startsWith('tree_')?'nature/':'racing-kit/')+name+'.glb'])).scene
  if(name.startsWith('tree_'))repaint(model)
  const bounds=new T.Box3().setFromObject(model,true),base=bounds.getCenter(new T.Vector3())
  base.y=bounds.min.y
  const unit=bounds.getSize(new T.Vector3())[axis]
  const group=new T.Group()
  model.traverse(m=>{
    if(!(m instanceof T.Mesh))return
    const batch=new T.InstancedMesh(m.geometry,m.material,points.length)
    points.forEach(([d,x,size,turn=0],i)=>{
      const p=sample(d,x)
      const matrix=new T.Matrix4().makeRotationY(p.yaw+turn)
      matrix.scale(new T.Vector3().setScalar(size/unit)).setPosition(p.x,-.045,p.z)
      matrix.multiply(new T.Matrix4().makeTranslation(-base.x,-base.y,-base.z)).multiply(m.matrixWorld)
      batch.setMatrixAt(i,matrix)
    })
    group.add(batch)
  })
  scene.add(group)
}
// Three equal grandstands: one round the middle of each bend, one on the straight facing the pits.
const standFront=12.4,standSize=9,standSections=9
function standPlaces({straight,half,radius}:Track){
  // On a bend a section takes less of the track centre than its own front.
  const bent=standSize*radius/(radius+standFront)
  return [{middle:(straight+half)/2,step:bent},{middle:half+straight/2,step:standSize},{middle:half+(straight+half)/2,step:bent}]
    .map(({middle,step})=>({from:middle-standSections*step/2,to:middle+standSections*step/2,step}))
}
// Each section is the straight model, bent along the track so that neighbours meet exactly.
async function grandstands(track:Track,scene:T.Scene){
  const model=(await loader.loadAsync(sources['../../../assets/art/racing-kit/grandStandCovered.glb'])).scene
  const {min,max}=new T.Box3().setFromObject(model,true)
  const unit=standSize/(max.x-min.x),v=new T.Vector3()
  const sections=standPlaces(track).flatMap(({from,step})=>Array.from({length:standSections},(_,i)=>({start:from+i*step,step})))
  model.traverse(m=>{
    if(!(m instanceof T.Mesh))return
    const source=m.geometry as T.BufferGeometry
    const parts=sections.map(({start,step})=>{
      const g=source.index?source.toNonIndexed():source.clone(),positions=g.attributes.position
      for(let j=0;j<positions.count;j++){
        v.fromBufferAttribute(positions,j).applyMatrix4(m.matrixWorld)
        const p=track.sample(start+(v.x-min.x)/(max.x-min.x)*step,standFront+(max.z-v.z)*unit)
        positions.setXYZ(j,p.x,(v.y-min.y)*unit-.045,p.z)
      }
      g.computeVertexNormals()
      return g
    })
    scene.add(new T.Mesh(mergeGeometries(parts),m.material as T.Material))
  })
}
// Catch fencing keeps wreckage out of the seats, the pits and race control: posts and cables, with wire mesh between them.
function catchFence(track:Track,scene:T.Scene,world:T.Group,pitWall:{from:number,to:number}){
  const foot=.3,top=4.4,overhang=.8,steel=0x8d9aa8
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=64
  const ctx=canvas.getContext('2d')!
  ctx.strokeStyle='#dfe7ee'
  ctx.lineWidth=5
  ctx.strokeRect(0,0,64,64)
  const map=new T.CanvasTexture(canvas)
  map.wrapS=map.wrapT=T.RepeatWrapping
  map.colorSpace=T.SRGBColorSpace
  map.anisotropy=8
  const positions:number[]=[],uv:number[]=[],indices:number[]=[]
  const up=new T.Vector3(0,1,0)
  function bar(a:T.Vector3,b:T.Vector3,thick:number){
    const along=b.clone().sub(a),length=along.length()
    const m=mesh(world,new T.CylinderGeometry(thick,thick,length,5,1),steel,0,0,0)
    m.position.copy(a).add(b).multiplyScalar(.5)
    m.quaternion.setFromUnitVectors(up,along.normalize())
  }
  const wire=.5,spans=[...standPlaces(track).map(({from,to})=>({from,to,line:11.75,count:standSections*2})),{...controlGuard,line:-12,count:6},{...pitWall,line:9.5,count:14}]
  for(const {from,to,line,count} of spans){
    const at=(i:number,y:number,lean=0)=>{
      const p=track.sample(from+(to-from)*i/count,line-Math.sign(line)*lean)
      return new T.Vector3(p.x,y,p.z)
    }
    for(let i=0;i<=count;i++){
      bar(at(i,0),at(i,top),.07)
      // The top leans over the track, so nothing climbs across.
      bar(at(i,top),at(i,top+.6,overhang),.06)
      if(i===count)break
      for(const y of [foot,(foot+top)/2,top])bar(at(i,y),at(i+1,y),.025)
      bar(at(i,top+.6,overhang),at(i+1,top+.6,overhang),.025)
      const n=positions.length/3,wide=standSize/2/wire
      const rows:[number,number,number][]=[[foot,0,0],[top,0,(top-foot)/wire],[top+.6,overhang,(top-foot+1)/wire]]
      for(const [y,lean,v] of rows)for(const s of [0,1]){
        positions.push(...at(i+s,y,lean).toArray())
        uv.push((i+s)*wide,v)
      }
      indices.push(n,n+1,n+3,n,n+3,n+2,n+2,n+3,n+5,n+2,n+5,n+4)
    }
  }
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  geometry.setIndex(indices)
  scene.add(new T.Mesh(geometry,new T.MeshBasicMaterial({map,transparent:true,opacity:.75,side:T.DoubleSide,depthWrite:false})))
}
function sign(text:string,color:string){
  const canvas=document.createElement('canvas')
  canvas.width=text.length===1?224:1024
  canvas.height=128
  const ctx=canvas.getContext('2d')!
  ctx.fillStyle='#112542'
  ctx.fillRect(0,0,1024,128)
  ctx.fillStyle=color
  ctx.font='italic 1000 112px Arial'
  ctx.textAlign='center'
  ctx.fillText(text,canvas.width/2,105,735)
  const columns=text.length===1?2:3
  for(let i=0;i<columns;i++)for(let j=0;j<4;j++)if((i+j)%2===0){
    ctx.fillRect(i*32,j*32,32,32)
    ctx.fillRect(canvas.width-columns*32+i*32,j*32,32,32)
  }
  const map=new T.CanvasTexture(canvas)
  map.colorSpace=T.SRGBColorSpace
  return new T.MeshBasicMaterial({map})
}
async function decorateForest(scene:T.Scene,world:T.Group,rng:()=>number,pit:Pit,track:Track){
  const {lanes,length,half,straight,sample}=track
  const navy=0x183456,cream=0xfff6db,red=0xf4453d,lime=0xd4ff45
  function block(d:number,x:number,y:number,w:number,h:number,l:number,color:number,turn=0){
    const p=sample(d,x)
    const m=new T.Mesh(new T.BoxGeometry(w,h,l),new T.MeshLambertMaterial({color}))
    m.position.set(p.x,y,p.z)
    m.rotation.y=p.yaw+turn
    world.add(m)
    return m
  }
  const seating=standPlaces(track)
  const trees:Placement[]=[],lights:Placement[]=[],flags:Placement[]=[]
  for(let i=0;i<80;i++){
    const d=i*length/80
    const x=(d<132?33:24)+rng()*11
    for(let j=0;j<3;j++){
      const tree:Placement=[d+rng()*5,x+rng()*5,5+rng()*5,rng()*6]
      // Trees along the pits stand behind the race office.
      if(tree[0]<officeEnd)tree[1]+=officeBack-33
      trees.push(tree)
    }
  }
  for(const start of [0,half]){
    if(start===0){
      lights.push([94,30.5,8,-Math.PI/2])
    }else{
      for(let i=0;i<5;i++)lights.push([start+7+27*i,11,7,-Math.PI/2])
    }
    for(let i=0;i<7;i++){
      const d=start+straight+7+i*16
      block(d,10.6,1.2,.18,2.4,.18,navy)
      block(d,10.6,2.4,.25,1.8,2.35,navy,-.52)
      for(const s of [-1,1]){
        const arrow=block(d,10.6,2.4,.13,.3,1.04,lime,-.52)
        arrow.translateX(-.18)
        arrow.position.y+=s*.32
        arrow.rotateX(s*.76)
      }
      for(let j=0;j<4;j++){
        const p=sample(d+j*1.1,-10.4)
        const stack=new T.Mesh(new T.CylinderGeometry(.55,.55,1.22,10),new T.MeshLambertMaterial({color:j%2?red:cream}))
        stack.position.set(p.x,.6,p.z)
        world.add(stack)
      }
    }
    for(const d of [4,21.5,54,85,116])flags.push([start+d,-11,4])
  }
  // Two tapered openings connect the main asphalt to a parallel 5.5 m lane.
  const {start,inlet,outlet,end}=pit
  const edge=(d:number)=>Math.min(d-start,end-d)
  const inner=(d:number)=>7.5+3*T.MathUtils.smoothstep(edge(d),12,26)
  const outer=(d:number)=>7.5+8.5*T.MathUtils.smoothstep(edge(d),0,26)
  function ribbon(from:number,to:number,left:(d:number)=>number,right:(d:number)=>number,y:number,color:number){
    const steps=Math.ceil((to-from)*2)
    const geometry=new T.PlaneGeometry(1,1,1,steps)
    const positions=geometry.attributes.position
    for(let i=0;i<=steps;i++){
      const d=T.MathUtils.lerp(from,to,i/steps)
      positions.setXYZ(2*i,left(d),y,d-straight/2)
      positions.setXYZ(2*i+1,right(d),y,d-straight/2)
    }
    geometry.computeVertexNormals()
    world.add(new T.Mesh(geometry,new T.MeshLambertMaterial({color})))
  }
  ribbon(start,end,inner,outer,.05,0x59637a)
  ribbon(start+3,end-3,d=>outer(d)-.16,outer,.06,cream)
  ribbon(start+12,end-12,inner,d=>inner(d)+.16,.06,cream)
  // Where the lanes part and meet: a dashed line across the opening, then a hatched wedge up to the barrier.
  const trackEdge=7.5,line=.16
  function hatch(d:number,slant:number){
    const geometry=new T.PlaneGeometry(1,1),positions=geometry.attributes.position,thick=.45
    // The far corners follow the wedge's edge, so each stripe ends on the line.
    for(const [i,along] of [0,thick].entries()){
      const far=d+along+slant
      positions.setXYZ(2*i,trackEdge,.055,d+along-straight/2)
      positions.setXYZ(2*i+1,inner(far),.055,far-straight/2)
    }
    geometry.computeVertexNormals()
    world.add(new T.Mesh(geometry,new T.MeshLambertMaterial({color:cream})))
  }
  for(const [mouth,way,nose] of [[start,1,inlet],[end,-1,outlet]]){
    const tip=mouth+way*12,from=Math.min(tip,nose),to=Math.max(tip,nose)
    ribbon(from,to,()=>trackEdge,inner,.05,0x59637a)
    ribbon(from,to,()=>trackEdge-line,()=>trackEdge,.06,cream)
    for(let i=0;i<4;i++){
      const a=mouth+way*(1.5+i*2.7),b=a+way*1.5
      ribbon(Math.min(a,b),Math.max(a,b),()=>trackEdge-line,()=>trackEdge,.06,cream)
    }
    for(let i=0;i<6;i++)hatch(mouth+way*(16+i*1.5)-(way<0?.45:0),way*1.1)
  }
  // The outer barrier carries on round the pit lane's mouths, between the cars and the buildings.
  for(const [from,to] of [[start,inlet-3.5],[outlet+1,end]]){
    const count=Math.round((to-from)/2),step=(to-from)/count
    for(let i=0;i<count;i++){
      const d=from+i*step,x=outer(d)+2,drift=outer(d+step)+2-x
      block(d+step/2,x+drift/2,.45,.5,1,Math.hypot(step,drift)+.12,i%10<5?0x294569:0x557394,Math.atan2(drift,step))
      if(i%6===0)block(d,x,.7,.55,1.4,.55,0xfffbea)
    }
  }
  // A tyre wall takes the first hit in front of race control.
  for(let d=controlGuard.from,i=0;d<=controlGuard.to;d+=1.1,i++){
    const p=sample(d,-10.4)
    mesh(world,new T.CylinderGeometry(.55,.55,1.22,10),i%4<2?red:cream,p.x,.6,p.z)
  }
  for(const d of [inlet+1,outlet-1]){
    block(d,9.45,.54,.83,1.04,2,red)
    block(d,9.45,.65,.86,.23,2.03,cream)
  }
  for(let d=36;d<100;d+=15){
    block(d,13.25,.06,.19,.012,2.3,cream)
    for(const s of [-1,1])block(d+.76,13.25+s*.36,.06,.19,.012,1.17,cream,-s*.7)
  }
  // The garage apron sits flush with the pit lane.
  const mid=(inlet+outlet)/2
  block(mid,22.75,0,13.5,.1,outlet-inlet,0x778697)
  block(20,28.7,-.01,21,.1,24,0xa9b3bd)
  const serviceCar=carShell('#294569','standard')
  // A car noses out of one door of each garage but the first, which keeps the tyres.
  for(const middle of garages.slice(1)){
    const d=middle+2,car=serviceCar.clone()
    car.position.set(officeFront-.2,.075,d-straight/2)
    car.rotation.y=-Math.PI/2
    scene.add(car)
    for(const s of [-1,1])for(const axle of [-1.03,1.03]){
      for(const [x,r,w,color] of [[1,.55,.46,0x182035],[1.24,.32,.055,cream],[1.28,.17,.045,navy]]){
        const wheel=new T.Mesh(new T.CylinderGeometry(r,r,w,16),new T.MeshLambertMaterial({color}))
        wheel.position.set(s*x,.54,axle).applyQuaternion(car.quaternion).add(car.position)
        wheel.rotation.order='YXZ'
        wheel.rotation.set(0,car.rotation.y,Math.PI/2)
        world.add(wheel)
      }
    }
  }
  await buildRaceOffice(scene,world,straight).catch(error=>console.warn('Pit buildings unavailable',error))
  const tents:Placement[]=[]
  for(let i=0;i<3;i++)tents.push([78+i*8,22,6])
  const jobs:[string,'x'|'y'|'z',Placement[]][]=[
    // Mostly pines, with a broadleaved tree here and there.
    ...forestTrees.map((name,k):[string,'y',Placement[]]=>[name,'y',trees.filter((_,i)=>(i*5+Math.floor(i/6))%forestTrees.length===k)]),
    ['tent','x',tents],
    ['flagCheckers','y',flags],['lightPostModern','y',lights]
  ]
  await Promise.all(jobs.map(([name,axis,points])=>place(sample,scene,name,axis,points).catch(error=>{
    console.warn('Forest prop unavailable',name,error)
    if(name.startsWith('tree_'))for(const [d,x,h] of points)block(d,x,h*.4,1.6,h*.8,1.6,0x288764)
  })))
  // The wall between the track and the pit lane carries a fence too. The garage doors stay open for the cars.
  catchFence(track,scene,world,{from:inlet+2.5,to:outlet-2.5})
  // Beds keep clear of the grandstands, the pits and race control.
  await buildPlants(scene,track,(d,side)=>side===1
    ? d>straight+4 && !seating.some(({from,to})=>d>from-4 && d<to+4)
    : d>controlGuard.to+4 && d<length+controlGuard.from-4
  ).catch(error=>console.warn('Plants unavailable',error))
  await grandstands(track,scene).catch(error=>console.warn('Grandstands unavailable',error))
  await buildPitProps(scene,straight,garages).catch(error=>console.warn('Pit props unavailable',error))
  const brand=sign('AUTO CRASH','#e4ff62')
  for(const d of [81,half+16,half+112]){
    block(d,10.1,1.94,.2,1.5,12,navy)
    const p=sample(d,9.98)
    const board=new T.Mesh(new T.PlaneGeometry(12,1.5),brand)
    board.position.set(p.x,1.94,p.z)
    board.rotation.y=p.yaw-Math.PI/2
    scene.add(board)
  }
  for(const side of [-1,1]){
    block(0,side*8.55,3.6,.8,7.2,1,navy)
    for(let j=0;j<6;j++)block(0,side*8.55,1+j*.75,.86,.32,1.07,j%2?red:cream)
  }
  const gate=new T.Group()
  gate.position.set(0,6.75,-straight/2)
  scene.add(gate)
  const beam=new T.Mesh(new T.BoxGeometry(18,1.9,1),new T.MeshLambertMaterial({color:navy}))
  gate.add(beam)
  for(const side of [-1,1]){
    const logo=new T.Mesh(new T.PlaneGeometry(14.8,1.85),brand)
    logo.position.z=side*.51
    logo.rotation.y=side<0?Math.PI:0
    gate.add(logo)
  }
  const lightsGroup=new T.Mesh(new T.BoxGeometry(3.6,1.1,.34),beam.material)
  lightsGroup.position.y=-1.45
  gate.add(lightsGroup)
  const lamps=Array.from({length:3},(_,i)=>{
    const lamp=new T.Mesh(new T.CircleGeometry(.38,24),new T.MeshBasicMaterial())
    lamp.position.set((i-1)*1.06,0,-.18)
    lamp.rotation.y=Math.PI
    lightsGroup.add(lamp)
    return lamp
  })
  for(const [i,x] of [...lanes].reverse().entries()){
    for(const s of [-1,1])block(-2.5,x+s*1.43,.07,.07,.015,3.8,cream)
    const tile=new T.Mesh(new T.PlaneGeometry(2.2,1.15),sign(String(i+1),'white'))
    tile.position.set(x,.083,-straight/2-5.1)
    tile.rotation.order='YXZ'
    tile.rotation.set(-Math.PI/2,Math.PI,0)
    scene.add(tile)
  }
  return (count:number,view:T.Camera)=>{
    gate.visible=!(view instanceof T.OrthographicCamera) && (view.position.y<4.9 ||
      Math.abs(view.position.z-gate.position.z)>Math.max(3,(view.position.y-4.9)*3.6) || Math.abs(view.position.x)>11)
    lamps.forEach((lamp,i)=>lamp.material.color.set(count===0?0x4dff87:i>=count?navy:0xff3124))
  }
}
