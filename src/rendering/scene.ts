import {vehicleShadow} from './vehicleShadow'
import {paintedBody,visualSlot,type BodyVisuals,type VehicleVisual} from './vehicleVisual'
import {paintBird} from './bird'
import {dashTrail,speedLines} from './dash'
import {buildShell} from './inflatableShell'
import {jeepBody} from './jeep'
import * as T from 'three'
import {carShell} from './carShell'
import type {Seat} from '../garage/riders'
import {driver} from './rider'
import type {Paint} from '../garage/paint'
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js'
import duckUrl from '../../assets/art/duck.glb?url'
import {portal} from './portal'
import {active as rules} from '../../rulesets/index.ts'
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import {mesh,box,white,dark,type Color} from './primitives.ts'
import {hz,type Race} from '../game/race'
import {bodyShell,growthShell,findSkin,type ShellPart,modelLooks,template,type Body} from '../garage/looks'
import {currentTrack} from '../game/track'
import {buildMap} from './maps'
const {straight,radius,gridPosition,sample,isBend,runway}=currentTrack
export const colors=['#ff492f','#18c9ff','#ffbf16','#b578ff']
const renderer=new T.WebGLRenderer({canvas:document.querySelector('canvas')!,antialias:true})
const scene=new T.Scene(), camera=new T.PerspectiveCamera(54,1,.08,600)
const drawSpeedLines=speedLines(scene)
// Keep the track below the fog threshold and clip clouds above the trees.
const overhead=new T.OrthographicCamera(-1,1,1,-1,45,70)
overhead.position.set(-radius,60,0)
function overview(){
  const w=innerWidth,h=innerHeight
  const panel=document.querySelector('aside')?.getBoundingClientRect()
  const bottom=document.querySelector('footer')?.getBoundingClientRect().top??h
  const left=w>=h ? (panel?.right??0) : 0
  const top=w<h ? (panel?.bottom??0) : 0
  const wide=w-left>=bottom-top
  const long=straight+2*(radius+14), short=2*(radius+14)
  const unit=Math.max((wide?long:short)/Math.max(1,w-left),(wide?short:long)/Math.max(1,bottom-top))
  overhead.up.set(wide?1:0,0,wide?0:-1)
  overhead.lookAt(-radius,0,0)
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

function pose(d:number,x=0){
  const p=sample(Math.max(0,d),x)
  return {pos:new V(p.x,0,p.z+Math.min(0,d)),yaw:p.yaw}
}
const updateGate=await buildMap(scene,currentTrack)

// Each horizontal section specifies height, half-width, front and back.
const duckTemplate=(await new GLTFLoader().loadAsync(duckUrl)).scene
duckTemplate.traverse(node=>{
  if(node instanceof T.Mesh)node.material=new T.MeshLambertMaterial({name:node.material.name,color:node.material.color})
})
function duckBody(base:T.Group,accent:Color){
  const body=duckTemplate.clone()
  body.traverse(node=>{
    if(node instanceof T.Mesh)node.material=node.material.clone()
  })
  const pivot=new T.Group()
  base.add(pivot)
  pivot.add(body)
  let shell:ReturnType<typeof buildShell>|undefined
  function undress(){
    if(!shell)return
    pivot.remove(shell.mesh)
    shell.dispose()
    shell=undefined
    body.visible=true
  }
  function dress(parts:ShellPart[]|undefined,palette:Paint['colors']){
    if(shell?.parts!==parts){
      undress()
      shell=parts?buildShell(parts):undefined
      if(shell)pivot.add(shell.mesh)
    }
    body.visible=!shell
    if(shell)shell.repaint(palette)
    else body.traverse(node=>{if(node instanceof T.Mesh)paintBird(node,palette)})
    pivot.rotation.z=pivot.position.x=0
    fold=lean=0
    animate(0,0,false,0,0,0,0,0)
    return shell?.bounds
  }
  box(base,dark,0,.62,0,1.72,.24,2.56,.11)
  for(const s of [-1,1])box(base,0xff3349,s*.59,.63,-1.29,.36,.15,.1,.04)
  box(base,accent,0,.6,-1.31,.58,.1,.07,.03)
  const shapes:T.Mesh[]=[]
  body.traverse(node=>{
    if(node instanceof T.Mesh && node.morphTargetInfluences)shapes.push(node)
  })
  let fold=0,lean=0
  return {dress,undress,update}
  function update(c:Race['cars'][number],tick:number,time:number,dt:number,i:number){
    const q=Math.max(0,1-(tick-c.leakTick)/(.42*hz))
    const loss=Math.max(0,(1-c.size-.15*q*q)/.6)
    // Gusts shake the deflated body in step with the acceleration they take away.
    const wobble=.09*q*Math.sin(q*18)+.05*c.gust*Math.sin(time*31+i)
    animate(loss,c.v,c.dashLeft>0,time,dt,wobble,T.MathUtils.clamp(-c.acceleration/25,0,1),c.curve?1:c.vx/6)
  }

  function animate(loss:number,speed:number,dash:boolean,time:number,dt:number,wobble:number,brake:number,turn:number){
    const flutter=loss*Math.min(1,speed/35)
    fold=loss===0?0:T.MathUtils.lerp(fold,loss*(dash?1:-brake*.28),1-Math.exp(-12*dt))
    lean=loss===0?0:T.MathUtils.damp(lean,turn*flutter,8,dt)
    pivot.rotation.z=wobble+.045*flutter*Math.sin(14*time)+lean*.10
    pivot.position.x=.72*Math.sin(pivot.rotation.z)
    if(shell)return shell.deform(loss,fold+.08*flutter*Math.sin(19*time))
    const stage=loss*4
    for(const mesh of shapes){
      const weights=mesh.morphTargetInfluences!,keys=mesh.morphTargetDictionary!
      for(let i=1;i<=4;i++){
        weights[keys['Leak'+(100-i*15)]]=Math.max(0,1-Math.abs(stage-i))
      }
      weights[keys.Wind]=fold+.08*flutter*Math.sin(19*time)
    }
  }
}

function agileCar(color:string){
  const shell=carShell(color,'agile')
  for(const s of [-1,1]){
    box(shell,dark,s*.67,1.58,-1.55,.085,.86,.16,.035).rotation.x=-.23
    const plate=box(shell,color,s*1.17,1.98,-1.63,.09,.32,.59,.04)
    plate.rotation.x=.12
    plate.name='body'
  }
  const wing=box(shell,dark,0,1.98,-1.63,2.34,.115,.48,.05)
  wing.rotation.x=.12
  wing.name='wing'
  box(shell,0xd5ff46,0,2.01,-1.86,2.26,.06,.06,.025).name='wingLight'
  return shell
}
const duckWheelScale=.76
const jeepWheelScale=1.25,jeepWidthScale=1.2
const tireWidth=.46
// Keep the outer sidewalls and the inner face of the spare at their mounting positions.
const jeepHalfTire=tireWidth*jeepWheelScale*jeepWidthScale/2
const jeepHalfTrack=1.48625-jeepHalfTire
const jeepAxle=new T.CylinderGeometry(.09,.09,2*jeepHalfTrack,12).rotateZ(Math.PI/2)
const wheelRadius=.55
const roadDepth=.022,jeepDepth=.065
function treadGeometry(count:number,depth:number,width:number){
  return mergeGeometries(Array.from({length:count},(_,i)=>
    new T.BoxGeometry(tireWidth,depth,width).rotateY(i%2?.18:-.18)
      .translate(0,wheelRadius,0).rotateX(i*2*Math.PI/count)))
}
const roadBlocks=24,jeepBlocks=16,ventCount=5
const roadTread=treadGeometry(roadBlocks,roadDepth,.067)
const jeepTread=treadGeometry(jeepBlocks,jeepDepth,.105)
const rubber=new T.MeshLambertMaterial({color:dark})
const treadMaterial=new T.MeshLambertMaterial({color:0x303848})

// Keep each frame below half a tread pitch, even when a frame is dropped.
// Match the rolling distance at low speed, then ease into the visual limit.
function treadStep(travel:number,pitch:number,dt:number){
  const limit=pitch*.44*Math.min(1,60*dt)
  if(limit<=0 || travel<=0)return 0
  const knee=limit*.45
  if(travel<=knee)return travel
  return knee+(limit-knee)*(travel-knee)/(travel+limit-2*knee)
}
const vents=mergeGeometries(Array.from({length:ventCount},(_,i)=>
  new T.CylinderGeometry(.052,.052,.018,8).rotateZ(Math.PI/2)
    .translate(0,.235,0).rotateX(i*2*Math.PI/ventCount)))
const tireGeometry=new T.CylinderGeometry(wheelRadius,wheelRadius,tireWidth,48).rotateZ(Math.PI/2)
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
  return (c:Race['cars'][number]|null,tick:number)=>{
    marks.visible=!!c && (c.drifting || c.skidding)
    if(!c || tick<last){
      for(const puff of puffs){
        puff.sprite.visible=false
        puff.born=-Infinity
      }
      last=-Infinity
      if(!c)return
    }
    if(marks.visible && tick-last>=10){
      last=tick
      for(const wheel of wheels){
        if(wheel.position.z>0)continue
        const puff=puffs[next++%puffs.length]
        wheel.getWorldPosition(puff.origin)
        puff.born=tick
        puff.side=Math.sign(wheel.position.x)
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
    const distance=c.curve?-runway(c.d):12
    for(const side of [-1,1]){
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
function makeWheel(s:number,pattern:T.BufferGeometry){
  const rotor=new T.Group()
  const tire=new T.Mesh(tireGeometry,rubber)
  const tread=new T.Mesh(pattern,treadMaterial)
  const holes=new T.Mesh(vents,rubber)
  holes.position.x=s*.263
  const hub=new T.Group()
  hub.add(holes)
  rotor.add(tire,tread,hub)
  box(rotor,0xffb342,s*.231,.403,0,.015,.105,.048)
  for(const [x,r,c] of [[.235,.32,white],[.26,.17,0x42495c]]){
    const disc=mesh(hub,new T.CylinderGeometry(r,r,.055,32),c,s*x,0,0)
    disc.rotation.z=Math.PI/2
    if(c===white)disc.name='rim'
  }
  return {rotor,tread,hub}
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
      const {pos}=pose(d,c.x+side*c.box.width/2)
      points.setXYZ(side<0?i:9-i,pos.x,.15,pos.z)
    }
  }
  points.needsUpdate=true
  line.material.color.set(c.impact?0xff5145:0x69ffae)
  line.visible=true
}

const cars=colors.map((color,id)=>{
  const root=new T.Group(), body=new T.Group()
  scene.add(root)
  const chassis=new T.Group()
  root.add(chassis)
  chassis.add(body)
  const shadow=vehicleShadow(chassis)
  const agile=agileCar(color),duck=new T.Group()
  const standard=carShell(color,'standard')
  // Leave clearance above the fixed wheels when the sprung body rolls.
  standard.position.y=agile.position.y=.11
  const jeep=jeepBody(color)
  const spare=makeWheel(1,jeepTread).rotor
  spare.rotation.y=Math.PI/2
  spare.scale.set(jeepWheelScale*jeepWidthScale,jeepWheelScale,jeepWheelScale)
  spare.position.set(0,1.72,-1.84875-jeepHalfTire)
  jeep.add(spare)
  const axles=new T.Group()
  for(const z of [-1.17,1.17])mesh(axles,jeepAxle,dark,0,.1+(wheelRadius+jeepDepth/2)*jeepWheelScale,z)
  chassis.add(axles)
  body.add(agile,duck,standard,jeep)
  const miss=new T.Sprite(missMaterial)
  miss.scale.set(3,1,1)
  miss.renderOrder=100
  root.add(miss)
  const inflatable=duckBody(duck,id===2?0xef273d:color)
  duck.position.y=wheelRadius*(duckWheelScale-1)
  const wheels:T.Group[]=[],rolling:ReturnType<typeof makeWheel>[]=[]
  let wheelAngle=0,lastDistance=0,beltDistance=0
  for(const s of [-1,1]){
    for(const z of [-1.03,1.03]){
      const wheel=new T.Group()
      wheel.position.set(s,.1,z)
      chassis.add(wheel)
      wheels.push(wheel)
      // Keep the smoke emitter at ground level and spin around the axle.
      const parts=makeWheel(s,roadTread)
      wheel.add(parts.rotor)
      rolling.push(parts)
    }
  }
  const entry=portal(),exit=portal()
  scene.add(entry.disc,exit.disc)
  // The clock is race time so a paused or rewound replay reproduces the plume.
  const exhaust=new T.Group()
  body.add(exhaust)
  function steam(time:number,speed:number,pressure:number){
    exhaust.visible=custom?.parts===growthShell && custom.mesh.visible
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
  let custom:ReturnType<typeof buildShell>|undefined
  const rider=driver(body)
  const dash=dashTrail(chassis)
  let customBody:Body|undefined
  const shellVisual:VehicleVisual={
    undress(){
      if(!custom)return
      body.remove(custom.mesh)
      custom.dispose()
      custom=undefined
      customBody=undefined
    },
    dress(parts,palette){
      if(custom?.parts!==parts){
        shellVisual.undress()
        if(parts){
          custom=buildShell(parts)
          if(parts===growthShell)custom.bounds.setFromObject(custom.mesh,true)
          body.add(custom.mesh)
        }
      }
      custom?.repaint(palette)
      return custom?.bounds
    }
  }
  const inflatableVisual={root:duck,...inflatable}
  const visuals:BodyVisuals={
    standard:{stock:paintedBody(standard),replacement:shellVisual},
    agile:{stock:paintedBody(agile),replacement:shellVisual},
    jeep:{stock:paintedBody(jeep),replacement:shellVisual},
    duck:{stock:inflatableVisual,replacement:inflatableVisual},
    growth:{stock:shellVisual,replacement:shellVisual},
    motorcycle:{stock:shellVisual,replacement:shellVisual}
  }
  const roots=new Set(Object.values(visuals).map(v=>v.stock.root))
  const mount=visualSlot()
  let dressed:Body|undefined,shadowParts:ShellPart[]|undefined
  function dressBody(model:Body,parts:ShellPart[]|undefined,palette:Paint['colors']){
    const visual=parts?visuals[model].replacement:visuals[model].stock
    const bounds=mount(visual,parts,palette)
    dressed=model
    shadowParts=parts
    customBody=visual===shellVisual?model:undefined
    return bounds
  }
  function showModel(model:Body,distance=0,dt=0,reset=false){
    const stock=bodyShell[model]
    if(stock && customBody!==model){
      const bounds=dressBody(model,stock,{...modelLooks[model].defaults,body:color,rim:modelLooks[model].defaults.rim!})
      dash.fit(bounds)
    }
    const replaced=model===customBody
    if(custom){
      custom.mesh.visible=replaced
      if(replaced){
        const travel=distance-lastDistance
        // Eight spokes per wheel. Keep the smallest wheels from appearing to reverse.
        const pitch=custom.parts===growthShell?2*Math.PI*.49/8:custom.pitch
        if(reset||(!dt&&travel!==0)||!Number.isFinite(pitch)||(custom.parts===growthShell && Math.abs(travel)>5))beltDistance=distance
        else beltDistance+=Math.sign(travel)*treadStep(Math.abs(travel),pitch,dt)
        custom.roll(beltDistance)
      }
    }
    const visible=replaced?visuals[model].replacement.root:visuals[model].stock.root
    for(const root of roots)if(root)root.visible=root===visible
    axles.visible=jeep.visible
    const scale=jeep.visible?jeepWheelScale:duck.visible?duckWheelScale:1
    const radius=wheelRadius+(jeep.visible?jeepDepth:roadDepth)/2
    const travel=distance-lastDistance
    lastDistance=distance
    if(reset || !dt)wheelAngle=0
    else wheelAngle+=treadStep(travel/(radius*scale),2*Math.PI/(jeep.visible?jeepBlocks:roadBlocks),dt)
    for(const {rotor,tread,hub} of rolling){
      // Recess the hubs so the wider stance stays inside the 3.10 collision width.
      hub.scale.x=jeep.visible?.91:1
      tread.geometry=jeep.visible?jeepTread:roadTread
      rotor.position.y=radius
      rotor.rotation.x=wheelAngle
    }
    for(const wheel of wheels){
      wheel.visible=!replaced
      wheel.scale.set(jeep.visible?scale*jeepWidthScale:scale,scale,scale)
      wheel.position.x=Math.sign(wheel.position.x)*(jeep.visible?jeepHalfTrack:1)
      wheel.position.z=Math.sign(wheel.position.z)*(jeep.visible?1.17:1.03)
      wheel.position.y=.1
    }
    const shape=dressed===model?shadowParts:stock
    shadow.fit(shape??model,replaced?custom?.mesh:visible,wheels)
  }
  return {shadow,rider,steam,outline:collisionOutline(),showModel,dressBody,jeep,trail:driftTrail(root,wheels),dash,chassis,root,body,agile,standard,duck,visuals,miss,wheels,entry,exit}
})
// The body each painted car wears, so a skin with a body of its own is drawn in the race.
const worn:({model:Paint['model'],body:Body}|undefined)[]=[]
export function applyPaint(id:number,{model:kind,skin,rider,colors:palette}:Paint,seat?:Seat|null){
  const car=cars[id], model=template(kind,skin).body
  worn[id]={model:kind,body:model}
  colors[id]=palette.body
  const look=skin?findSkin(skin):undefined
  car.rider.set(seat===undefined?(look?.model===kind?look.rider:undefined):seat??undefined,rider)
  const shell=(look?.model===kind?look.shell:undefined)??bodyShell[model]
  car.dash.fit(car.dressBody(model,shell,palette))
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
const stockCar=carShell(modelLooks.standard.defaults.body!,'standard')
stockCar.position.y=.11
reference.add(stockCar)
for(const side of [-1,1])for(const z of [-1.03,1.03]){
  const {rotor}=makeWheel(side,roadTread)
  rotor.position.set(side,.1+wheelRadius+roadDepth/2,z)
  reference.add(rotor)
}
const referenceWheels=reference.children.slice(1)
const stockShadow=vehicleShadow(reference)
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
const studioCamera=new T.PerspectiveCamera(36,1,.1,150)
export function previewPaint({model:kind,skin}:Paint,area:HTMLElement,yaw:number,zoom:number,time=0,dt=0,referenceYaw?:number){
  renderStudio(template(kind,skin).body,area.getBoundingClientRect(),yaw,zoom,.88,time,dt,referenceYaw)
}
function renderStudio(model:Body,{left,top,width,height}:DOMRect,yaw:number,zoom:number,aim:number,time=0,dt=0,referenceYaw?:number){
  if(!width||!height)return
  cars.forEach(({root},i)=>root.visible=i===0)
  const {root,body}=cars[0]
  const distance=time*6
  const phase=time*Math.PI/4
  const turn=Math.sin(phase)**3
  cars[0].showModel(model,distance,dt,!dt)
  cars[0].steam(time,dt?18:0,dt ? .65 : .05)
  const dash=dt?T.MathUtils.smoothstep(time,.15,.45)*(1-T.MathUtils.smoothstep(Math.abs(Math.sin(phase)),.32,.72)):0
  cars[0].dash.draw(dash,time)
  studioLines(dash,time)
  for(const car of cars)car.trail(null,0)
  cars[0].chassis.rotation.y=.36*turn
  body.position.y=.047*Math.sin(distance*1.4)
  body.rotation.set(-.085*dash,0,(model==='duck'?-.11:-.075)*turn)
  cars[0].rider.move(distance,body.rotation.z,dash*.085)
  const comparing=referenceYaw!==undefined,long=model==='growth'
  const offset=comparing?(long?3.65:2.95):0
  cars[0].shadow.lift(body.position.y)
  if(comparing)stockShadow.fit('standard',stockCar,referenceWheels)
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
  // Fit narrow viewports optically so the car stays in front of the studio fog.
  const fit=comparing?(long ? .70 : 1)*Math.min(1,studioCamera.aspect/2.05)
    :(long?.52:1)*Math.min(1,studioCamera.aspect/1.18)*(1-.07*dash)
  studioCamera.zoom=zoom*fit
  studioCamera.updateProjectionMatrix()
  if(comparing){
    studioCamera.position.set(0,4.8,10)
    studioCamera.lookAt(0,long?1.98:1.55,0)
  }else{
    studioCamera.position.set(0,3.7,7.5)
    studioCamera.lookAt(0,long?1.7:aim,0)
  }
  renderer.setViewport(left,innerHeight-top-height,width,height)
  studio.add(root)
  renderer.render(studio,studioCamera)
  scene.add(root)
  renderer.setViewport(0,0,innerWidth,innerHeight)
}
// Capture just the WebGL turntable, without the player's UI or desktop.
export function lookThumbnail(paint:Paint,restore:Paint){
  // Use a dedicated landscape viewport even when the hangar is tall and narrow.
  const model=template(paint.model,paint.skin).body
  const width=Math.min(innerWidth,innerHeight*1.6,640),height=width/1.6
  const canvas=document.createElement('canvas')
  canvas.width=512
  canvas.height=320
  const ratio=renderer.getPixelRatio()
  try{
    applyPaint(0,paint)
    renderStudio(model,new DOMRect(0,0,width,height),-.72,model==='duck'?1.12:1.1,model==='duck'?1.28:1)
    const ctx=canvas.getContext('2d')!
    ctx.drawImage(renderer.domElement,0,0,width*ratio,height*ratio,0,0,canvas.width,canvas.height)
    return canvas.toDataURL('image/webp',.82)
  }finally{applyPaint(0,restore)}
}
let smokeRace:Race|undefined
let angle=0
export function render(race:Race,mode:number,id:number,zoom:number,dt:number,snap:boolean,orbit:{yaw:number,pitch:number},countdown=0,showBoxes=false){
  const newRace=smokeRace!==race
  if(newRace){
    for(const car of cars)car.trail(null,0)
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
    if(c.charge && !race.done){
      const q=1-c.charge/rules.chargeTicks
      const gate=pose(c.d+7*(1-q*q),c.x)
      entry.show(gate.pos,gate.yaw,time,.18+.92*Math.sqrt(q),.95)
      root.scale.setScalar(Math.min(1,(1-q)*10))
    }else if(c.jumpTick>=0 && !race.done){
      const elapsed=(race.tick-c.jumpTick)/hz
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
    cars[i].visuals[look].stock.update?.(c,race.tick,time,dt,i)
    const coast=Math.min(1,Math.max(0,race.tick/hz-c.time)/1.5)
    const distance=gridPosition(c.d)+18*coast*(2-coast)
    cars[i].showModel(look,distance,dt,newRace)
    cars[i].steam(race.tick/hz,c.v,c.growth??0)
    const {pos,yaw}=pose(distance,T.MathUtils.lerp(c.x,4.8-i*3.2,coast))
    root.position.copy(pos)
    root.rotation.y=yaw
    const chassis=cars[i].chassis
    const yawOffset=c.skidding ? -.55*c.slip+.06*Math.sin(time*24)
      : c.drifting ? -.38 : Math.atan2(c.vx,Math.max(20,c.v))
    chassis.rotation.y=c.spin ? Math.PI*2*c.spin/hz : T.MathUtils.damp(chassis.rotation.y,yawOffset,12,dt)
    cars[i].trail(c,race.tick)
    body.position.y=.047*Math.sin(c.d*1.4+i)+.22*Math.max(0,1-(race.tick-c.wallTick)/24)+(c.model==='duck' ? .72 : .24)*Math.max(0,Math.sin(c.impact*2*Math.PI/hz))
    cars[i].shadow.lift(body.position.y)
    const roll=c.model==='duck'?-.11:-.075
    body.rotation.z=T.MathUtils.damp(body.rotation.z,isBend(c.d)?roll:0,7,dt)
    const dash=c.dashLeft && !race.done && !Number.isFinite(c.time)
      ? T.MathUtils.smoothstep(Math.min(race.dashDuration-c.dashLeft,c.dashLeft)/hz,0,.18):0
    cars[i].dash.draw(dash,time)
    if(mode===1 && i===id)chaseDash=dash
    body.rotation.x=-Math.max(c.boost?.06:0,.085*dash)
    cars[i].rider.move(distance,body.rotation.z,-body.rotation.x,worn[i]?.model===c.model)
  })
  drawSpeedLines(chaseDash,race.tick/hz)
  const car=cars[id].root, aspect=camera.aspect
  if(mode===0){
    camera.fov=48
    const scale=Math.max(1,1.36/aspect)
    const center=race.cars.reduce((sum,c)=>sum+c.d,0)/race.cars.length
    const {pos,yaw}=pose(center)
    camera.position.set(Math.min(8,8/scale),6,15).multiplyScalar(scale)
      .applyAxisAngle(new V(0,1,0),yaw).add(pos)
    camera.lookAt(pos.x,-2.6*scale,pos.z)
  }else if(mode===2){
    updateGate(countdown,overhead)
    return overview()
  }else{
    const delta=car.rotation.y-angle
    angle=snap?car.rotation.y:angle+Math.atan2(Math.sin(delta),Math.cos(delta))*(1-Math.exp(-10*dt))
    const speed=race.cars[id].v
    camera.fov=58+speed*.31+7*chaseDash
    const offset=race.cars[id].model==='growth'?new V(0,7.6,-12):new V(0,3.5,-7)
    const axis=new V(0,1,0)
    const spherical=new T.Spherical().setFromVector3(offset)
    spherical.theta+=angle+orbit.yaw
    spherical.phi=T.MathUtils.clamp(spherical.phi-orbit.pitch,.12,1.34)
    camera.position.copy(car.position).add(offset.setFromSpherical(spherical).multiplyScalar(zoom))
    // Fade out the chase view's forward bias when orbiting toward the front.
    const lead=3*Math.max(0,Math.cos(orbit.yaw))*Math.max(0,1-orbit.pitch)
    camera.lookAt(car.position.clone().add(new V(0,1,lead).applyAxisAngle(axis,angle)))
  }
  if(countdown>0 && mode===1 && !orbit.yaw && !orbit.pitch){
    camera.position.set(0,5,-straight/2-16)
    camera.lookAt(0,2.7,-straight/2)
    camera.fov=Math.max(48,2*Math.atan(10/(15*aspect))*180/Math.PI)
  }
  updateGate(countdown,camera)
  camera.updateProjectionMatrix()
  renderer.render(scene,camera)
}
