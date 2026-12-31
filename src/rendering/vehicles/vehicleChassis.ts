import * as T from 'three'
import type {Body} from '../../garage/looks'
import {mesh,white,dark} from '../primitives.ts'
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js'

// Shared for the lifetime of the renderer, including spare and comparison wheels.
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
const detailMaterial=new T.MeshLambertMaterial({vertexColors:true})

// Keep each frame below half a tread pitch, even when a frame is dropped.
// Match the rolling distance at low speed, then ease into the visual limit.
export function treadStep(travel:number,pitch:number,dt:number){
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

const road={
  // Where the tires leave marks and smoke, in metres from the middle.
  tracks:[-1,1] as readonly number[],
  scale:1,widthScale:1,halfTrack:1,halfBase:1.03,hubScale:1,
  radius:wheelRadius+roadDepth/2,blocks:roadBlocks,tread:roadTread,axles:false,
  bodyOffset:0,bounce:.047,frequency:1.4,wallLift:.22,wallTicks:24,
  impactLift:.24,roll:-.075,rollDamping:7,boostPitch:.06,dashPitch:.085
}
export type VehicleDynamics=Readonly<typeof road>
export const vehicleDynamics:Readonly<Record<Body,VehicleDynamics>>={
  standard:{...road,bodyOffset:.11},
  agile:{...road,bodyOffset:.11},
  jeep:{
    ...road,scale:jeepWheelScale,widthScale:jeepWidthScale,halfTrack:jeepHalfTrack,
    halfBase:1.17,hubScale:.91,radius:wheelRadius+jeepDepth/2,
    blocks:jeepBlocks,tread:jeepTread,axles:true
  },
  duck:{...road,scale:duckWheelScale,bodyOffset:wheelRadius*(duckWheelScale-1),impactLift:.72,roll:-.11},
  growth:road,
  // One wheel behind the other.
  motorcycle:{...road,tracks:[0]}
}

// Bake fixed Lambert colors in linear space. Keep the paintable rim separate.
function colored(geometry:T.BufferGeometry,hex:number){
  const color=new T.Color(hex)
  const colors=new Float32Array(geometry.attributes.position.count*3)
  for(let i=0;i<colors.length;i+=3)color.toArray(colors,i)
  return geometry.setAttribute('color',new T.BufferAttribute(colors,3))
}
function wheelDetails(side:number,pattern:T.BufferGeometry,hubScale:number){
  return mergeGeometries([
    colored(pattern.clone(),0x303848),
    colored(vents.clone().translate(side*.263,0,0).scale(hubScale,1,1),dark),
    colored(new T.BoxGeometry(.015,.105,.048).translate(side*.231,.403,0),0xffb342),
    colored(new T.CylinderGeometry(.17,.17,.055,32).rotateZ(Math.PI/2)
      .translate(side*.26,0,0).scale(hubScale,1,1),0x42495c)
  ])
}
function sideDetails(side:number){
  return {
    road:wheelDetails(side,roadTread,1),
    jeep:wheelDetails(side,jeepTread,vehicleDynamics.jeep.hubScale)
  }
}
const left=sideDetails(-1),right=sideDetails(1)
// The spare has off-road tread but an uncompressed hub.
const spareDetails=wheelDetails(1,jeepTread,1)
function makeWheel(s:number,spare=false){
  const rotor=new T.Group()
  const tire=new T.Mesh(tireGeometry,rubber)
  const details=s<0?left:right
  const tread=new T.Mesh(spare?spareDetails:details.road,detailMaterial)
  const hub=new T.Group()
  rotor.add(tire,tread,hub)
  const rim=mesh(hub,new T.CylinderGeometry(.32,.32,.055,32),white,s*.235,0,0)
  rim.rotation.z=Math.PI/2
  rim.name='rim'
  return {rotor,tread,hub,details}
}

const axlePair=mergeGeometries([-1,1].map(side=>
  jeepAxle.clone().translate(0,0,side*vehicleDynamics.jeep.halfBase)))
// Only rims and the axle material are private to a mount.
const sharedGeometry=new Set<T.BufferGeometry>([
  axlePair,tireGeometry,left.road,left.jeep,right.road,right.jeep,spareDetails
])
function mount(parent:T.Group,groups:T.Group[]){
  parent.add(...groups)
  let disposed=false
  return ()=>{
    if(disposed)return
    disposed=true
    for(const group of groups){
      group.removeFromParent()
      group.traverse(node=>{
        if(!(node instanceof T.Mesh))return
        if(!sharedGeometry.has(node.geometry))node.geometry.dispose()
        if(node.material!==rubber && node.material!==detailMaterial)node.material.dispose()
      })
    }
  }
}

export function createJeepSpare(jeep:T.Group){
  const spare=makeWheel(1,true).rotor
  spare.rotation.y=Math.PI/2
  spare.scale.set(jeepWheelScale*jeepWidthScale,jeepWheelScale,jeepWheelScale)
  spare.position.set(0,1.72,-1.84875-jeepHalfTire)
  return {spare,dispose:mount(jeep,[spare])}
}

export function createComparisonWheels(reference:T.Group){
  const wheels:T.Group[]=[]
  for(const side of [-1,1])for(const z of [-road.halfBase,road.halfBase]){
    const {rotor}=makeWheel(side)
    rotor.position.set(side,.1+wheelRadius+roadDepth/2,z)
    wheels.push(rotor)
  }
  return {wheels,dispose:mount(reference,wheels)}
}

export function createVehicleChassis(chassis:T.Group){
  const jeep=vehicleDynamics.jeep
  const axles=new T.Group()
  mesh(axles,axlePair,dark,0,.1+jeep.radius*jeep.scale,0)
  const wheels:T.Group[]=[],rolling:ReturnType<typeof makeWheel>[]=[]
  let wheelAngle=0,lastDistance=0
  for(const s of [-1,1]){
    for(const z of [-road.halfBase,road.halfBase]){
      const wheel=new T.Group()
      wheel.position.set(s,.1,z)
      wheels.push(wheel)
      // Keep the smoke emitter at ground level and spin around the axle.
      const parts=makeWheel(s)
      wheel.add(parts.rotor)
      rolling.push(parts)
    }
  }
  const dispose=mount(chassis,[axles,...wheels])
  function update(model:Body,replaced:boolean,distance:number,dt:number,reset:boolean){
    // Hidden wheels retain road dimensions for smoke and distance tracking.
    const config=replaced?road:vehicleDynamics[model]
    const {scale,widthScale,halfTrack,halfBase,radius,blocks}=config
    axles.visible=config.axles
    const travel=distance-lastDistance
    lastDistance=distance
    if(reset || !dt)wheelAngle=0
    else wheelAngle+=treadStep(travel/(radius*scale),2*Math.PI/blocks,dt)
    for(const {rotor,tread,hub,details} of rolling){
      hub.scale.x=config.hubScale
      tread.geometry=config.tread===jeepTread?details.jeep:details.road
      rotor.position.y=radius
      rotor.rotation.x=wheelAngle
    }
    for(const wheel of wheels){
      wheel.visible=!replaced
      wheel.scale.set(scale*widthScale,scale,scale)
      wheel.position.set(Math.sign(wheel.position.x)*halfTrack,.1,Math.sign(wheel.position.z)*halfBase)
    }
  }
  update('standard',false,0,0,true)
  return {wheels,update,dispose}
}
