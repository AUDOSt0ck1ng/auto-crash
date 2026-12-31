import {bodyFactory,duckAsset} from './vehicles/bodyFactory'
import {lazy,visualSlot,type VehicleVisual} from './vehicles/vehicleVisual'
import {vehicleShadow} from './vehicles/vehicleShadow'
import {dashTrail,speedLines} from './effects/dash'
import {chargeFx,gathering,afterglow} from './effects/chargeFx'
import {birdTrail} from './effects/birdTrail'
import {skinSmoke} from './effects/skinSmoke'
import * as T from 'three'
import {carShell} from './vehicles/carShell'
import type {Rider,Seat} from '../garage/riders'
import {findAnimal,riderOf,type AnimalCard} from '../garage/animalCard'
import {crew} from './vehicles/rider'
import type {Paint} from '../garage/paint'
import {portal} from './effects/portal'
import {active as rules} from '../../rulesets/index.ts'
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import {createVehicleChassis,createJeepSpare,createComparisonWheels,vehicleDynamics,treadStep} from './vehicles/vehicleChassis'
import {hz,type Race} from '../game/race'
import {bodyShell,growthShell,findSkin,type ShellPart,type Skin,modelLooks,template,type Body} from '../garage/looks'
import {currentTrack} from '../game/track'
import {forestCourse,type Course} from '../../rulesets/v26/course'
import {cityTracks,type TrackId} from '../game/cityTracks'
import {buildMap} from './maps/buildMap'
import {chaosScene} from './effects/chaosScene'
import {airHeight,tumble,stamp} from './vehicles/hitPose.ts'
import {demoClock,flipPose,driveSeconds,flipSeconds} from './vehicles/flipPose.ts'
import {chaseFeel,surge,windStreaks,vignetteMax,clearRadius} from './effects/speedFeel.ts'
import {speedBlurPass} from './effects/speedBlur.ts'
import {speedBlur} from '../ui/speedBlur.ts'
import {impactFx,chaseShake} from './effects/impactFx.ts'
import {impactFx as impactOn} from '../ui/impactSetting'
const {straight,radius,gridPosition,isBend,runway}=currentTrack
export const stockColors:readonly string[]=['#ff492f','#18c9ff','#ffbf16','#b578ff','#2fd6a3','#ff8ac2','#3d4663','#f2ead8']
// The body colour each car wears now.
export const colors=[...stockColors]
const renderer=new T.WebGLRenderer({canvas:document.querySelector('canvas')!,antialias:true})
const scene=new T.Scene(), camera=new T.PerspectiveCamera(54,1,.08,600)
const drawSpeedLines=speedLines(scene),drawWind=windStreaks(scene),impact=impactFx(scene)
const lessMotion=matchMedia('(prefers-reduced-motion:reduce)')
// Clock for animals that rock on their own. Without one they stay upright.
const swayTime=()=>lessMotion.matches?undefined:performance.now()/1000
const drawBlurred=speedBlurPass(renderer)
// The chase view's edge blur as shown, easing towards what the speed asks for.
let blurred=0
// The sharp centre's size as shown, easing the same way: it narrows during a dash.
let cleared=clearRadius
// Keep the track below the fog threshold and clip clouds above the trees.
const overhead=new T.OrthographicCamera(-1,1,1,-1,45,70)
overhead.position.set(-radius,60,0)
// The status panel is only held open for a moment: the view keeps clear of the small panel and does not jump.
let smallPanel:DOMRect|undefined
function overview(){
  const w=innerWidth,h=innerHeight
  const aside=document.querySelector('aside')
  if(!aside?.classList.contains('full'))smallPanel=aside?.getBoundingClientRect()
  const panel=smallPanel
  const bottom=document.querySelector('footer')?.getBoundingClientRect().top??h
  const left=w>=h ? (panel?.right??0) : 0
  const top=w<h ? (panel?.bottom??0) : 0
  const wide=w-left>=bottom-top
  const long=city?.long??straight+2*(radius+14), short=city?.short??2*(radius+14)
  const unit=Math.max((wide?long:short)/Math.max(1,w-left),(wide?short:long)/Math.max(1,bottom-top))
  overhead.up.set(wide?1:0,0,wide?0:-1)
  overhead.position.set(city?.x??-radius,city?180:60,city?.z??0)
  overhead.near=city?1:41
  overhead.far=city?220:70
  overhead.lookAt(overhead.position.x,0,overhead.position.z)
  overhead.left=-(left+w)*unit/2
  overhead.right=overhead.left+w*unit
  overhead.top=(top+bottom)*unit/2
  overhead.bottom=overhead.top-h*unit
  overhead.updateProjectionMatrix()
  renderer.render(scene,overhead)
}
const V=T.Vector3
const sun=new T.DirectionalLight(0xfff0d3,2.1)
sun.position.set(50,75,32)
scene.add(sun,new T.HemisphereLight(0xfffaff,0xc7c3d9,1.85))
function resize(){
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.75))
  renderer.setSize(innerWidth,innerHeight)
  camera.aspect=innerWidth/innerHeight
}
resize()
window.addEventListener('resize',resize)

function pose(d:number,x=0,pit=false){
  const p=course.pose(d,x,pit)
  // City roads are drawn slightly above their ground.
  return {pos:new V(p.x,p.height+(city?.05:0),p.z),yaw:p.yaw,pitch:p.pitch}
}
const forestScene=new T.Scene()
const forestGate=await buildMap(forestScene,currentTrack)
scene.add(forestScene)
// Each city circuit is built the first time it is chosen. The overview is centred on x, z.
type City={scene:T.Scene,build:(scene:T.Scene)=>Promise<unknown>,loading?:Promise<unknown>,x:number,z:number,long:number,short:number}
function cityScene(build:City['build'],x:number,z:number,long:number,short:number):City{
  const scene=new T.Scene()
  scene.background=new T.Color(0x9dd8ef)
  scene.fog=new T.Fog(0xaed9ea,250,580)
  return {scene,build,x,z,long,short}
}
const cities:Record<TrackId,City>={
  'industrial-a':cityScene(async world=>(await import('./maps/industrialA')).buildIndustrialA(world,'race'),-140,255,650,600),
  'coast-b':cityScene(async world=>(await import('./maps/coast')).buildCoast(world,'race'),-215,1300,800,810),
  'night-market-c':cityScene(async world=>(await import('./maps/nightMarket')).buildNightMarket(world,'race'),-157,729,722,675)
}
for(const {scene:world} of Object.values(cities))scene.add(world)
let city:City|undefined,course:Course=forestCourse
export async function loadTrack(track?:TrackId){
  if(!track)return
  const place=cities[track]
  place.loading??=place.build(place.scene).catch(error=>{
    place.loading=undefined
    place.scene.clear()
    throw error
  })
  await place.loading
}
function updateGate(count:number,view:T.Camera){
  if(!city)forestGate(count,view)
}

const label=document.createElement('canvas')
label.width=256
label.height=88
const pen=label.getContext('2d')!
pen.font='italic 900 68px sans-serif'
pen.textAlign='center'
pen.lineWidth=12
pen.strokeStyle='#161935'
pen.strokeText('MISS!',128,68)
pen.fillStyle='#ffe54d'
pen.fillText('MISS!',128,68)
const missMaterial=new T.SpriteMaterial({map:new T.CanvasTexture(label),depthTest:false,depthWrite:false})
// Reconstruct a short trail along the same arc as the slide, including in replays.
const smokeTexture=new T.TextureLoader().load(new URL('../../assets/art/drift-smoke.png',import.meta.url).href)
smokeTexture.colorSpace=T.SRGBColorSpace
function driftTrail(root:T.Group,wheels:T.Group[]){
  const marks=new T.InstancedMesh(new T.BoxGeometry(.19,.01,1.16),
    new T.MeshBasicMaterial({color:0x353e50}),32)
  marks.frustumCulled=false
  root.add(marks)
  const stamp=new T.Object3D()
  // Eight pairs cover the 0.6 second lifetime at one pair per ten ticks.
  const puffs=Array.from({length:16},()=>{
    const sprite=new T.Sprite(new T.SpriteMaterial({
      map:smokeTexture,transparent:true,depthWrite:false,alphaTest:.015
    }))
    sprite.visible=false
    scene.add(sprite)
    return {sprite,origin:new V(),born:-Infinity,side:1,opacity:0}
  })
  let last=-Infinity, next=0
  const inverse=new T.Quaternion(),turn=new T.Euler(0,0,0,'YXZ')
  // Follow the real road back from the car, since its bends vary in radius, direction and slope.
  function cityMarks(c:Race['cars'][number],tracks:readonly number[]){
    root.updateMatrixWorld()
    inverse.copy(root.quaternion).invert()
    marks.count=0
    const bend=course.bend(c.d,c.x),distance=c.curve?c.d%course.length-bend.start:12
    const drift=c.drifting?bend.outward*.03:c.sideSpeed/Math.max(10,c.v)
    for(let j=1;j<=16&&j<=distance;j++){
      let x=c.x-drift*j
      if(x*c.x<0&&course.split(c.d))x=c.x
      const p=pose(c.d-j*course.progress(c.d,c.x),x)
      stamp.quaternion.setFromEuler(turn.set(-p.pitch,p.yaw,0)).premultiply(inverse)
      root.worldToLocal(p.pos)
      for(const side of tracks){
        stamp.position.set(side,.08,0).applyQuaternion(stamp.quaternion).add(p.pos)
        stamp.updateMatrix()
        marks.setMatrixAt(marks.count++,stamp.matrix)
      }
    }
    marks.instanceMatrix.needsUpdate=true
  }
  return (c:Race['cars'][number]|null,tick:number,footprints=false)=>{
    const sliding=!!c && (c.drifting || c.skidding)
    marks.visible=sliding&&!footprints
    if(!c || tick<last){
      for(const puff of puffs){
        puff.sprite.visible=false
        puff.born=-Infinity
      }
      last=-Infinity
      if(!c)return
    }
    const {tracks}=vehicleDynamics[modelLooks[c.model].body]
    if(sliding && tick-last>=10){
      last=tick
      const rear=wheels.filter(wheel=>wheel.position.z<0)
      for(const track of tracks){
        const puff=puffs[next++%puffs.length]
        // From the wheel on that side, or from between them.
        if(track)rear.find(wheel=>wheel.position.x*track>0)!.getWorldPosition(puff.origin)
        else puff.origin.addVectors(rear[0].position,rear[1].position).multiplyScalar(.5).applyMatrix4(rear[0].parent!.matrixWorld)
        puff.born=tick
        puff.side=track||1
        puff.opacity=c.spin?.8:c.skidding?.64:.46
      }
    }
    for(const {sprite,origin,born,side,opacity} of puffs){
      const age=(tick-born)/(.6*hz)
      sprite.visible=age>=0 && age<1
      if(!sprite.visible)continue
      const phase=born*1.73+side
      sprite.position.copy(origin)
      sprite.position.x+=age*.45*Math.sin(phase)
      sprite.position.z+=age*.45*Math.cos(phase)
      sprite.position.y+=.36+age*1.15
      sprite.scale.setScalar(.95+age*(1.8+.35*Math.sin(phase)))
      sprite.material.rotation=.5*Math.sin(phase)+side*age*.55
      sprite.material.opacity=opacity*(1-age)**1.5
    }
    if(!marks.visible)return
    marks.count=0
    if(city){cityMarks(c,tracks);return}
    const distance=c.curve?-runway(c.d):12
    for(const side of tracks){
      for(let j=0;j<16 && j<distance;j++){
        const a=c.curve?(j+1)/radius:0
        const r=radius+c.x+side-(c.drifting?.03:c.sideSpeed/Math.max(10,c.v))*j
        stamp.position.set(r*Math.cos(a)-radius-c.x,.08,c.curve?-r*Math.sin(a):-j-1)
        stamp.rotation.y=a+.03
        stamp.scale.set(1,1,r/radius)
        stamp.updateMatrix()
        marks.setMatrixAt(marks.count++,stamp.matrix)
      }
    }
    marks.instanceMatrix.needsUpdate=true
  }
}

// Sample both sides in race coordinates so the outline follows bends,
// independently of chassis yaw, suspension and portal scaling.
function collisionOutline(){
  const geometry=new T.BufferGeometry()
  const points=new T.BufferAttribute(new Float32Array(10*3),3)
  geometry.setAttribute('position',points)
  const line=new T.LineLoop(geometry,new T.LineBasicMaterial({depthTest:false,depthWrite:false,transparent:true}))
  line.visible=false
  line.frustumCulled=false
  line.renderOrder=90
  scene.add(line)
  return line
}
function drawOutline(line:ReturnType<typeof collisionOutline>,c:Race['cars'][number]){
  const points=line.geometry.getAttribute('position')
  for(let i=0;i<5;i++){
    const d=gridPosition(c.d+c.box.length*(i/4-.5))
    for(const side of [-1,1]){
      const {pos}=pose(d,c.x+side*c.box.width/2,!!c.pit)
      points.setXYZ(side<0?i:9-i,pos.x,pos.y+.15,pos.z)
    }
  }
  points.needsUpdate=true
  line.material.color.set(c.impact?0xff5145:0x69ffae)
  line.visible=true
}

const chaos=chaosScene(scene)
export const setSigns=chaos.setSigns
function createCar(color:string,id:number){
  const root=new T.Group(), body=new T.Group()
  scene.add(root)
  const chassis=new T.Group()
  root.add(chassis)
  chassis.add(body)
  const ground=new T.Group()
  chassis.add(ground)
  const shadow=vehicleShadow(ground)
  const factory=bodyFactory(color,id,vehicleDynamics.duck.bodyOffset,createJeepSpare)
  const gear=createVehicleChassis(chassis)
  const {wheels}=gear
  const miss=new T.Sprite(missMaterial)
  miss.scale.set(3,1,1)
  miss.renderOrder=100
  root.add(miss)
  let lastDistance=0,beltDistance=0
  const entry=portal(),exit=portal()
  scene.add(entry.disc,exit.disc)
  // The clock is race time so a paused or rewound replay reproduces the plume.
  const exhaust=new T.Group()
  body.add(exhaust)
  function steam(time:number,speed:number,pressure:number){
    exhaust.visible=visual.rollingShell?.parts===growthShell
    if(!exhaust.visible)return
    const count=20
    if(!exhaust.children.length){
      for(let i=0;i<count;i++){
        const puff=new T.Sprite(new T.SpriteMaterial({map:smokeTexture,transparent:true,depthWrite:false}))
        exhaust.add(puff)
      }
    }
    exhaust.children.forEach((node,i)=>{
      const puff=node as T.Sprite
      const age=(time*1.35+i/count)%1
      const angle=i*2.4
      puff.position.set(Math.sin(angle)*age*.38,3.46+2.5*age+.28*age*Math.cos(angle),
        2.48-Math.min(8,speed*.18)*age**1.4)
      puff.scale.setScalar(.39+age*(1.7+pressure))
      puff.material.color.setScalar(.65-.56*pressure)
      puff.material.rotation=angle+age
      puff.material.opacity=(.18+.52*pressure)*(1-age)**1.5
    })
  }
  const prints=birdTrail(scene,root)
  // Riders and pipe smoke follow a body that rocks with its steps.
  const saddle=new T.Group()
  body.add(saddle)
  const rider=crew(saddle)
  const dash=dashTrail(chassis),charge=chargeFx(chassis),smoke=skinSmoke(saddle,smokeTexture)
  let visual:VehicleVisual
  const mount=visualSlot()
  let sway:Skin['sway']
  let dressed:Body|undefined,shadowParts:ShellPart[]|undefined
  function dressBody(model:Body,parts:ShellPart[]|undefined,palette:Paint['colors'],textures?:Skin['textures'],stockDuck?:Skin['stockDuck']){
    visual=factory.select(model,parts)
    const bounds=mount(visual,parts,palette,textures,stockDuck)
    dressed=model
    shadowParts=parts
    if(visual.root&&visual.root.parent!==body)body.add(visual.root)
    return bounds
  }
  // The next frame dresses it again as a stock car.
  function undress(){dressed=undefined}
  function showModel(model:Body,distance=0,dt=0,reset=false,rush=0){
    const stock=bodyShell[model]
    if(dressed!==model){
      const bounds=dressBody(model,stock,{...modelLooks[model].defaults,body:color,rim:modelLooks[model].defaults.rim!})
      dash.fit(bounds,vehicleDynamics[model].tracks.length===1)
      charge.fit(false,false)
      smoke.fit()
      prints.fit()
      sway=undefined
    }
    const custom=visual.rollingShell
    const replaced=!!custom
    if(custom){
      const travel=distance-lastDistance
      // Eight spokes per wheel. Keep the smallest wheels from appearing to reverse.
      const pitch=custom.parts===growthShell?2*Math.PI*.49/8:custom.pitch
      if(reset||(!dt&&travel!==0)||!Number.isFinite(pitch)||(custom.parts===growthShell && Math.abs(travel)>5))beltDistance=distance
      else beltDistance+=Math.sign(travel)*treadStep(Math.abs(travel),pitch,dt)
      custom.roll(beltDistance,rush,reset||(!dt&&travel!==0))
      custom.waddle(lessMotion.matches?undefined:sway,dt)
      saddle.position.copy(visual.root!.position)
      saddle.quaternion.copy(visual.root!.quaternion)
    }else{
      saddle.position.set(0,0,0)
      saddle.quaternion.identity()
    }
    lastDistance=distance
    gear.update(model,replaced,distance,dt,reset)
    shadow.fit(visual.pending?'duck-loading':shadowParts??model,visual.root,wheels)
  }
  function rock(next:Skin['sway']){sway=next}
  return {ground,prints,rock,saddle,get travel(){return beltDistance},shadow,disposeBodies:factory.dispose,disposeChassis:gear.dispose,rider,steam,outline:collisionOutline(),showModel,dressBody,undress,get visual(){return visual},trail:driftTrail(root,wheels),dash,charge,smoke,chassis,root,body,miss,wheels,entry,exit}
}
const cars=colors.slice(0,4).map(createCar)
// Only chaos races need more than four cars, so the rest are built when one starts.
export function ensureCars(count:number){
  for(let id=cars.length;id<count;id++)cars.push(createCar(colors[id],id))
}
// The body each painted car wears, so a skin with a body of its own is drawn in the race.
const worn:({model:Paint['model'],body:Body}|undefined)[]=[]
// card is a skin this browser has not collected, worn by another player. animals are that player's too: when given, even empty,
// only those are used, because the own collection can have another animal with the same ID.
export function applyPaint(id:number,{model:kind,skin,rider,seat:own,passengers=[],colors:palette}:Paint,seat?:Seat|null,card?:Skin,animals?:readonly AnimalCard[]){
  ensureCars(id+1)
  worn[id]={model:kind,body:wear(cars[id],{version:1,model:kind,skin,rider,seat:own,passengers,colors:palette},seat,card,animals)}
  colors[id]=palette.body
}
type Car=ReturnType<typeof createCar>
// Dresses a car in a paint and returns the body it now has.
function wear(car:Car,{model:kind,skin,rider,seat:own,passengers=[],colors:palette}:Paint,seat?:Seat|null,card?:Skin,animals?:readonly AnimalCard[]){
  const found=card??(skin?findSkin(skin):undefined),look=found?.model===kind?found:undefined
  const model=(look??modelLooks[kind]).body
  const first=seat===undefined?own??look?.rider:seat??undefined
  const cardOf=(rider?:Rider)=>rider&&(animals?animals.find(a=>riderOf(a)===rider):findAnimal(rider))
  car.rider.set([{rider,seat:first},...passengers].map(member=>({...member,animal:cardOf(member.rider)})))
  const shell=look?.shell??bodyShell[model]
  const bounds=car.dressBody(model,shell,palette,look?.textures,look?.stockDuck)
  car.dash.fit(bounds,vehicleDynamics[model].tracks.length===1)
  car.charge.fit(look?.dashEffect==='charge',look?.warpEffect==='charge',bounds)
  car.smoke.fit(look?.smoke)
  car.prints.fit(look)
  car.rock(look?.sway)
  return model
}
// Back to the stock look, so nothing of an earlier race stays on the car.
export function resetPaint(id:number){
  if(!cars[id])return
  worn[id]=undefined
  colors[id]=stockColors[id]
  cars[id].rider.set([])
  cars[id].undress()
}
// A free seat on top of the car in the hangar, clear of the seats already taken.
const roofSpots=[[0,0],[0,-.9],[0,.9],[0,-1.8],[.8,-.45],[-.8,-.45],[0,1.8]]
export function roofSeat(taken:Seat[]=[],car=cars[0]):Seat{
  const {saddle:body,visual}=car
  body.updateWorldMatrix(true,true)
  const down=new T.Vector3(0,-1,0).transformDirection(body.matrixWorld)
  function surface(x:number,z:number){
    const from=body.localToWorld(new T.Vector3(x,9,z))
    const hit=visual.root&&new T.Raycaster(from,down).intersectObject(visual.root)[0]
    return hit&&body.worldToLocal(hit.point).y
  }
  const free=roofSpots.filter(([x,z])=>taken.every(({position:[a,,c],scale})=>Math.hypot(a-x,c-z)>.4*(1+scale)))
  // The highest free spot, so nobody starts out on the bonnet while there is room on the roof.
  const [best]=free.flatMap(([x,z])=>{
    const y=surface(x,z)
    return y===undefined?[]:[{x,y,z}]
  }).sort((a,b)=>taken.length?b.y-a.y:0)
  const {x,y,z}=best??{x:0,y:surface(0,0)??1.5,z:0}
  // Stand the feet on the surface.
  return {position:[x,Math.min(4,Math.round((y+.11)*1000)/1000),z],scale:1,pose:'seated'}
}
const studio=new T.Scene()
const studioLines=speedLines(studio)
studio.background=new T.Color(0x121925)
studio.fog=new T.Fog(0x121925,12,23)
const rimLight=new T.DirectionalLight(0xb4daff,2.4)
rimLight.position.set(-3,4,-5)
studio.add(sun.clone(),rimLight,new T.HemisphereLight(0xf5faff,0x979cba,1.65))
const grid=new T.GridHelper(80,40,0x354053,0x354053)
grid.position.y=-.12
studio.add(grid)
const turntable=new T.Group()
studio.add(turntable)
function platform(inner:number,outer:number,y:number,color:number,start=0,arc=Math.PI*2){
  const ring=new T.Mesh(new T.RingGeometry(inner,outer,128,1,start,arc),new T.MeshBasicMaterial({color}))
  ring.rotation.x=-Math.PI/2
  ring.position.y=y
  turntable.add(ring)
}
platform(0,3.22,.07,0x343e50)
platform(3.22,3.38,.07,0x202938)
platform(3.38,3.41,.07,0x8394ac)
platform(2.98,3,.08,0x526076)
for(let i=0;i<4;i++)platform(3.23,3.35,.08,0xff5839,i*Math.PI/2+.22,.46)
// An independent stock car keeps race paint, wheel animation and thumbnails untouched.
const reference=new T.Group()
const referenceDeck=turntable.clone()
referenceDeck.scale.set(.83,1,.83)
const prepareReference=lazy(()=>{
  const stockCar=carShell(modelLooks.standard.defaults.body!,'standard')
  stockCar.position.y=vehicleDynamics.standard.bodyOffset
  reference.add(stockCar)
  const {wheels:referenceWheels}=createComparisonWheels(reference)
  const stockShadow=vehicleShadow(reference)
  stockShadow.fit('standard',stockCar,referenceWheels)
  return reference
})
studio.add(reference,referenceDeck)
// Modular rear wall, recessed shutters and light strips behind the turntable.
const panels:T.BufferGeometry[]=[]
function bayPanel(x:number,y:number,z:number,w:number,h:number,d:number,color:number){
  const part=new T.BoxGeometry(w,h,d).translate(x,y,z)
  const rgb=new T.Color(color)
  const colors=new Float32Array(part.attributes.position.count*3)
  for(let i=0;i<colors.length;i+=3)rgb.toArray(colors,i)
  panels.push(part.setAttribute('color',new T.BufferAttribute(colors,3)))
}
bayPanel(0,4,-5.4,48,8.3,.2,0x202b3d)
for(let i=-4;i<=4;i++){
  const x=i*5
  bayPanel(x,2,-5.18,4.62,4,.2,0x172030)
  for(let n=0;n<8;n++)bayPanel(x,.25+n*.5,-5.06,4.62,.035,.04,0x2a3549)
  bayPanel(x,4.2,-5,4.1,.09,.14,0xc6e8ff)
  bayPanel(x,4.38,-5,4.6,.16,.3,0x101824)
  bayPanel(x,0,-5,4.6,.16,.2,0x556885)
  bayPanel(x+2.5,3,-5,.42,6.3,.7,0x0e1521)
  bayPanel(x+2.5,1.6,-4.63,.07,2.6,.05,0x91bedd)
  bayPanel(x+2.5,.25,-4.61,.52,.18,.1,0xff5637)
}
studio.add(new T.Mesh(mergeGeometries(panels),new T.MeshBasicMaterial({vertexColors:true})))
panels.length=0
// Which way the demo rolls. Held during a roll, so turning the car cannot reverse it.
let flipSide=1
const flipBounds=new T.Box3()
const flipSize=new T.Vector3()
const studioCamera=new T.PerspectiveCamera(36,1,.1,150)
// room is how many pixels at the left something else covers. The car stands in the middle of the rest.
export function previewPaint({model:kind,skin}:Paint,area:HTMLElement,yaw:number,zoom:number,time=0,dt=0,referenceYaw?:number,room=0){
  renderStudio(template(kind,skin).body,area.getBoundingClientRect(),yaw,zoom,.88,time,dt,referenceYaw,swayTime(),cars[0],room)
}
function renderStudio(model:Body,{left,top,width,height}:DOMRect,yaw:number,zoom:number,aim:number,time=0,dt=0,referenceYaw?:number,sway?:number,car=cars[0],room=0){
  if(!width||!height)return
  if(car===cars[0])cars.forEach(({root},i)=>root.visible=i===0)
  const {root,body}=car
  const distance=time*6
  const {drive,flip}=demoClock(time)
  const phase=drive*Math.PI/4
  const turn=Math.sin(phase)**3
  const dash=dt?T.MathUtils.smoothstep(time,.15,.45)*(1-T.MathUtils.smoothstep(Math.abs(Math.sin(phase)),.32,.72))
    *(1-T.MathUtils.smoothstep(flip,0,.12)+T.MathUtils.smoothstep(flip,.88,1)):0
  car.showModel(model,distance,dt,!dt,dash)
  car.steam(time,dt?18:0,dt ? .65 : .05)
  car.smoke.draw(time,dt?18:0)
  car.dash.draw(dash,time)
  car.charge.draw(dash,0,time)
  car.visual.rollingShell?.swing(dash,dt,!dt)
  studioLines(dash,time)
  for(const each of car===cars[0]?cars:[car]){each.trail(null,0);each.prints.clear()}
  const {chassis,ground}=car
  chassis.position.set(0,0,0)
  chassis.rotation.set(0,.36*turn,0)
  const motion=vehicleDynamics[model]
  const rigid=car.visual.rollingShell?.rigidChassis
  body.position.y=rigid?0:motion.bounce*Math.sin(distance*motion.frequency)
  body.rotation.set(rigid?0:-motion.dashPitch*dash,0,rigid?0:motion.roll*turn)
  // The turntable only rolls slowly, so hurry the rocking along as if at racing speed.
  car.rider.move(distance,body.rotation.z,-body.rotation.x,true,sway===undefined?undefined:sway+6*time)
  const comparing=referenceYaw!==undefined,long=model==='growth'
  const offset=comparing?(long?3.65:2.95):0
  // Show the camera the underside, whichever side of the car it is on.
  if(!flip)flipSide=Math.sin(yaw)<=0?1:-1
  let lift=0
  if(flip){
    // Measure the car upright and facing forward.
    root.position.set(0,0,0)
    root.rotation.set(0,0,0)
    root.updateMatrixWorld(true)
    flipBounds.makeEmpty()
    for(const part of [car.visual.root,...car.rider.models,...car.wheels])if(part?.visible)flipBounds.expandByObject(part)
    flipBounds.getSize(flipSize)
    const pose=flipPose(flip,flipSide,flipSize.x,flipSize.y)
    lift=pose.lift
    chassis.position.set(pose.x,pose.y,0)
    chassis.rotation.z=pose.roll
    // The shadow belongs to the chassis, so undo the roll to leave it on the floor.
    ground.rotation.z=-pose.roll
    ground.position.set(-pose.x,-pose.y,0).applyAxisAngle(new T.Vector3(0,0,1),-pose.roll)
  }
  car.shadow.lift(body.position.y+lift)
  if(comparing)prepareReference()
  reference.visible=referenceDeck.visible=comparing
  reference.position.x=referenceDeck.position.x=-offset
  reference.rotation.y=referenceYaw??0
  referenceDeck.rotation.y=reference.rotation.y+.7
  turntable.position.x=offset
  const deckScale=comparing?(long?1.24:.83):1
  turntable.scale.set(deckScale,1,deckScale)
  root.position.set(offset,0,0)
  root.rotation.y=yaw
  if(dt)root.translateX(-.42*Math.cos(phase)*Math.min(time,1))
  turntable.rotation.y=yaw+.7
  studioCamera.aspect=width/height
  const free=(width-room)/height
  // Fit narrow viewports optically so the car stays in front of the studio fog.
  const fit=comparing?(long ? .70 : 1)*Math.min(1,free/2.05)
    :(long?.52:1)*Math.min(1,free/1.18)*(1-.07*dash)
  studioCamera.zoom=zoom*fit*(1-.22*Math.sin(Math.PI*flip))
  if(room)studioCamera.setViewOffset(width,height,-room/2,0,width,height)
  else studioCamera.clearViewOffset()
  studioCamera.updateProjectionMatrix()
  if(comparing){
    studioCamera.position.set(0,4.8,10)
    studioCamera.lookAt(0,long?1.98:1.55,0)
  }else{
    studioCamera.position.set(0,3.7,7.5)
    studioCamera.lookAt(0,long?1.7:aim,0)
  }
  // Rise with the roll, so the whole car stays in view.
  studioCamera.position.y+=.6*lift
  renderer.setViewport(left,innerHeight-top-height,width,height)
  studio.add(root)
  renderer.render(studio,studioCamera)
  if(car===showCar)studio.remove(root)
  else scene.add(root)
  // Races draw the same car, so leave its shadow where they expect it.
  ground.position.set(0,0,0)
  ground.rotation.set(0,0,0)
  renderer.setViewport(0,0,innerWidth,innerHeight)
}
// A car of its own for the commercials, so nobody's car has to be repainted and put back.
let showCar:Car|undefined,showPaint:Paint|undefined,seated=false
export function dressShowCar(paint:Paint){
  if(!showCar){
    showCar=createCar(paint.colors.body,0)
    scene.remove(showCar.root)
    // What only a race shows.
    showCar.miss.visible=showCar.entry.disc.visible=showCar.exit.disc.visible=false
  }
  showPaint=paint
  seated=false
  wear(showCar,paint)
}
// at is the time within a shot. A roll is the end of the hangar's driving demo.
export function renderShowCar(yaw:number,zoom:number,move:'still'|'drive'|'roll',at:number,dt:number){
  if(!showCar||!showPaint)return
  const moving=move!=='still'
  renderStudio(template(showPaint.model,showPaint.skin).body,new DOMRect(0,0,innerWidth,innerHeight),yaw,zoom*(innerWidth>innerHeight?.74:1),.7,
    move==='roll'?driveSeconds+Math.min(at,flipSeconds-.01):at,moving?Math.max(dt,1e-3):0,undefined,swayTime(),showCar)
  // The roof is only known once the body has been drawn.
  if(!seated&&showCar.visual.root&&!(showPaint.skin&&findSkin(showPaint.skin)?.rider)){
    showCar.rider.set([{rider:showPaint.rider,seat:roofSeat([],showCar)}])
    seated=true
  }
}
// Capture just the WebGL turntable, without the player's UI or desktop.
export async function prepareThumbnail(paint:Paint){
  const model=template(paint.model,paint.skin).body
  const skin=paint.skin?findSkin(paint.skin):undefined
  if(model==='duck'&&!(skin?.model===paint.model&&skin.shell&&!skin.stockDuck))await duckAsset.load()
}
export function lookThumbnail(paint:Paint,restore:Paint,size=512,quality=.82){
  try{
    applyPaint(0,paint)
    return photograph(paint,size,quality)
  }finally{applyPaint(0,restore)}
}
// Draws a car of the collection without touching the one on the turntable.
export async function pictureCar(paint:Paint){
  await prepareThumbnail(paint)
  dressShowCar(paint)
  await showCar!.rider.seated()
  // Between two frames, so the turntable is drawn again before anyone sees this.
  await new Promise(resolve=>setTimeout(resolve))
  return photograph(paint,320,.8,showCar)
}
function photograph(paint:Paint,size:number,quality:number,car=cars[0]){
  // Use a dedicated landscape viewport even when the hangar is tall and narrow.
  const model=template(paint.model,paint.skin).body
  const width=Math.min(innerWidth,innerHeight*1.6,640),height=width/1.6
  const canvas=document.createElement('canvas')
  canvas.width=size
  canvas.height=size/1.6
  const ratio=renderer.getPixelRatio()
  renderStudio(model,new DOMRect(0,0,width,height),-.72,model==='duck'?1.12:1.1,model==='duck'?1.28:1,0,0,undefined,undefined,car)
  const ctx=canvas.getContext('2d')!
  ctx.drawImage(renderer.domElement,0,0,width*ratio,height*ratio,0,0,canvas.width,canvas.height)
  return canvas.toDataURL('image/webp',quality)
}
let smokeRace:Race|undefined
let angle=0,lagging=0
// Moves the picture down by some pixels and shows more of it, for screens whose panels leave little free.
let shift=0,wider=1
export function shiftView(pixels:number,more=1){
  shift=Math.round(pixels)
  wider=more
}
export function render(race:Race,mode:number,id:number,zoom:number,dt:number,snap:boolean,orbit:{yaw:number,pitch:number},countdown=0,showBoxes=false,preview?:TrackId){
  // Rulesets before 26 have no course. They all ran on the forest oval.
  course=preview?cityTracks[preview].course:race.course??forestCourse
  city=cities[course.id as TrackId]
  for(const place of Object.values(cities))place.scene.visible=place===city
  forestScene.visible=!city
  const environment=city?.scene??forestScene
  ensureCars(race.cars.length)
  scene.background=environment.background
  scene.fog=environment.fog
  const newRace=smokeRace!==race
  if(newRace){
    for(const car of cars){car.trail(null,0);car.prints.clear()}
    smokeRace=race
  }
  cars.forEach(({root,entry,exit,outline},i)=>{
    outline.visible=false
    root.visible=i<race.cars.length
    entry.disc.visible=exit.disc.visible=false
  })
  let chaseDash=0
  race.cars.forEach((c,i)=>{
    const {root,body,entry,exit}=cars[i]
    root.scale.setScalar(1)
    const time=race.tick/hz
    let warp=0
    if(c.charge && !race.done){
      const q=1-c.charge/rules.chargeTicks
      warp=gathering(q)
      const gate=pose(c.d+7*(1-q*q),c.x)
      entry.show(gate.pos,gate.yaw,time,.18+.92*Math.sqrt(q),.95)
      root.scale.setScalar(Math.min(1,(1-q)*10))
    }else if(c.jumpTick>=0 && !race.done){
      const elapsed=(race.tick-c.jumpTick)/hz
      warp=afterglow(elapsed)
      if(elapsed<.85){
        const from=pose(c.entryD,c.entryX),to=pose(c.exitD,c.exitX)
        const fade=1-elapsed/.85
        entry.show(from.pos,from.yaw,time,fade,fade)
        exit.show(to.pos,to.yaw,time,Math.sqrt(fade),fade)
        root.scale.setScalar(Math.min(1,.12+elapsed*6))
        if(c.id===id && c.jumpTick>race.tick-dt*hz-1)snap=true
      }
    }
    if(showBoxes && race.tick>=c.startTick && !isFinite(c.time))drawOutline(cars[i].outline,c)
    const look=worn[i]?.model===c.model?worn[i]!.body:modelLooks[c.model].body
    const {miss}=cars[i]
    const age=(race.tick-c.missTick)/hz
    miss.visible=age>=0 && age<.7
    miss.position.y=3.4+age*2
    // Cars that ran out of time stay where they stopped.
    const coast=c.retired?0:Math.min(1,Math.max(0,race.tick/hz-c.time)/1.5)
    const distance=gridPosition(c.d)+(i<4?18:10)*coast*(2-coast)
    const dash=c.rocket && !race.done ? Math.min(1,c.rocket/20) : c.dashLeft && !race.done && !Number.isFinite(c.time)
      ? T.MathUtils.smoothstep(Math.min(race.dashDuration-c.dashLeft,c.dashLeft)/hz,0,.18):0
    cars[i].showModel(look,distance,dt,newRace,dash)
    cars[i].visual.update?.(c,race.tick,time,dt,i)
    cars[i].steam(race.tick/hz,c.v,c.growth??0)
    cars[i].smoke.draw(race.tick/hz,c.v)
    const {pos,yaw,pitch}=pose(distance,T.MathUtils.lerp(c.x,4.8-(i%4)*3.2,coast),!!c.pit)
    root.position.copy(pos)
    root.rotation.set(-pitch,yaw,0,'YXZ')
    const chassis=cars[i].chassis
    // Lean and slide away from the bend the car is in, whichever way it turns.
    const outward=c.curve&&course.outward(c.d,c.x)||1
    const yawOffset=c.skidding ? -.55*c.slip*outward+.06*Math.sin(time*24)
      : c.drifting ? -.38*outward : Math.atan2(c.vx,Math.max(20,c.v))
    chassis.rotation.y=c.spin ? Math.PI*2*c.spin/hz : T.MathUtils.damp(chassis.rotation.y,yawOffset,12,dt)
    // A blast is three backflips, a bounce after it one.
    const height=airHeight(c)+stamp(c,race.tick)
    chassis.position.y=height
    chassis.rotation.x=c.air?(c.chain?1:3)*Math.PI*2*(1-c.air/c.airTicks):0
    chassis.rotation.z=tumble(c)
    cars[i].trail(c,race.tick,cars[i].prints.enabled)
    cars[i].prints.draw(cars[i].travel,time,!c.air&&height<.05&&!warp&&!c.spin&&!countdown,cars[i].visual.rollingShell?.strideBonus)
    const motion=vehicleDynamics[modelLooks[c.model].body]
    const rigid=cars[i].visual.rollingShell?.rigidChassis
    body.position.y=(rigid?0:motion.bounce*Math.sin(c.d*motion.frequency+i))
      +motion.wallLift*Math.max(0,1-(race.tick-c.wallTick)/motion.wallTicks)
      +motion.impactLift*Math.max(0,Math.sin(c.impact*2*Math.PI/hz))
    cars[i].shadow.lift(body.position.y+height)
    body.rotation.z=rigid?0:T.MathUtils.damp(body.rotation.z,(city?c.curve:isBend(c.d))?motion.roll*outward:0,motion.rollDamping,dt)
    cars[i].dash.draw(dash,time)
    cars[i].charge.draw(dash,warp,time)
    cars[i].visual.rollingShell?.swing(Math.max(dash,warp),dt,newRace)
    if(mode===1 && i===id)chaseDash=dash
    body.rotation.x=rigid?0:-Math.max(c.boost?motion.boostPitch:0,motion.dashPitch*dash)
    cars[i].rider.move(distance,body.rotation.z,-body.rotation.x,worn[i]?.model===c.model,swayTime())
  })
  chaos.update(race,pose,cars.map(car=>car.root),mode===1 && !countdown?id:-1)
  // A hard crash on the followed car holds the last picture for a moment; the race runs on.
  if(impact.step(race,{mode,id,countdown,dt,now:performance.now()/1000,on:impactOn,lessMotion:lessMotion.matches,
    where:i=>cars[i].root.position,beside:(i,side)=>pose(gridPosition(race.cars[i].d),race.cars[i].x+side,!!race.cars[i].pit).pos}).hold)return
  const followed=race.cars[id],moving=isFinite(followed.time)?0:followed.v
  const feel=chaseFeel(moving,chaseDash,lessMotion.matches),chasing=mode===1 && !countdown
  drawSpeedLines(chasing?feel.edge:0,race.tick/hz)
  drawWind(chasing && !followed.pit && !followed.air?feel.wind:0,followed.d,moving,(ahead,side)=>{
    const d=followed.d+ahead*course.progress(followed.d,followed.x)
    // Where the road divides they stay on the car's side of it.
    return pose(d,course.split(d)?Math.sign(followed.x)*Math.min(6.4,Math.abs(side)):side)
  })
  // A car in the air, hit or spinning is shown sharp, so the crash reads clearly.
  const calm=!followed.air && !followed.knock && !followed.spin
  const blurWanted=chasing && speedBlur && calm?feel.blur:0
  blurred=!chasing || !speedBlur || lessMotion.matches || snap?blurWanted
    :T.MathUtils.damp(blurred,blurWanted,blurWanted<blurred?9:3,dt)
  const clearWanted=blurWanted>0?feel.clear:clearRadius
  cleared=!chasing || !speedBlur || lessMotion.matches || snap?clearWanted
    :T.MathUtils.damp(cleared,clearWanted,clearWanted>cleared?9:3,dt)
  const car=cars[id].root, aspect=camera.aspect
  if(mode===0){
    const wanted=Math.max(1,1.36/aspect),scale=Math.min(wanted,1.35)
    // On upright screens a wider view takes over, or the camera would back into the grandstand.
    camera.fov=2*Math.atan(Math.tan(24*Math.PI/180)*wanted/scale)*180/Math.PI
    const center=race.cars.reduce((sum,c)=>sum+c.d,0)/race.cars.length
    const {pos,yaw}=city?pose(race.cars[id].d,race.cars[id].x,!!race.cars[id].pit):pose(center)
    camera.position.set(Math.min(8,8/scale),6,15).multiplyScalar(scale)
      .applyAxisAngle(new V(0,1,0),yaw).add(pos)
    camera.lookAt(pos.x,pos.y-2.6*scale,pos.z)
  }else if(mode===2){
    updateGate(countdown,overhead)
    return overview()
  }else{
    const delta=car.rotation.y-angle
    angle=snap?car.rotation.y:angle+Math.atan2(Math.sin(delta),Math.cos(delta))*(1-Math.exp(-10*dt))
    lagging=snap?moving:T.MathUtils.damp(lagging,moving,2.4,dt)
    camera.fov=feel.fov
    const offset=race.cars[id].model==='growth'?new V(0,7.6,-12):new V(0,3.5,-7)
    offset.y*=feel.height
    if(!lessMotion.matches)offset.z-=surge(moving,lagging)
    const axis=new V(0,1,0)
    const spherical=new T.Spherical().setFromVector3(offset)
    spherical.theta+=angle+orbit.yaw
    spherical.phi=T.MathUtils.clamp(spherical.phi-orbit.pitch,.12,1.34)
    camera.position.copy(car.position).add(offset.setFromSpherical(spherical).multiplyScalar(zoom))
    // Fade out the chase view's forward bias when orbiting toward the front.
    const lead=3*Math.max(0,Math.cos(orbit.yaw))*Math.max(0,1-orbit.pitch)
    camera.lookAt(car.position.clone().add(new V(0,1,lead).applyAxisAngle(axis,angle)))
    // Rise with a blasted car, so it stays in view.
    const lift=race.cars[id].air?airHeight(race.cars[id]):0
    camera.position.y+=.75*lift
    camera.lookAt(car.position.clone().add(new V(0,1+.85*lift,lead).applyAxisAngle(axis,angle)))
    const jolt=chaseShake(race.cars[id],impactOn,lessMotion.matches)+feel.tremble,beat=race.tick/hz
    camera.position.x+=jolt*Math.sin(beat*71)
    camera.position.y+=jolt*Math.abs(Math.sin(beat*53))
  }
  if(countdown>0 && mode===1 && !orbit.yaw && !orbit.pitch){
    const gridZ=city?course.pose(0,0).z:-straight/2
    camera.position.set(0,5,gridZ-16)
    camera.lookAt(0,2.7,gridZ)
    camera.fov=Math.max(48,2*Math.atan(10/(15*aspect))*180/Math.PI)
  }
  updateGate(countdown,camera)
  if(shift || wider>1)camera.setViewOffset(innerWidth,innerHeight,innerWidth*(1-wider)/2,innerHeight*(1-wider)/2-shift*wider,innerWidth*wider,innerHeight*wider)
  else if(camera.view)camera.clearViewOffset()
  camera.updateProjectionMatrix()
  if(blurred>.003)drawBlurred(scene,camera,blurred,vignetteMax*blurred,cleared)
  else renderer.render(scene,camera)
}
