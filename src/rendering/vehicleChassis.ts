import * as T from 'three'
import type {Body} from '../garage/looks'
import {mesh,box,white,dark} from './primitives.ts'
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
const treadMaterial=new T.MeshLambertMaterial({color:0x303848})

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
  motorcycle:road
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

// Only the marker, hub discs and axle materials are private to a mount.
const sharedGeometry=new Set<T.BufferGeometry>([jeepAxle,roadTread,jeepTread,vents,tireGeometry])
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
        if(node.material!==rubber && node.material!==treadMaterial)node.material.dispose()
      })
    }
  }
}

export function createJeepSpare(jeep:T.Group){
  const spare=makeWheel(1,jeepTread).rotor
  spare.rotation.y=Math.PI/2
  spare.scale.set(jeepWheelScale*jeepWidthScale,jeepWheelScale,jeepWheelScale)
  spare.position.set(0,1.72,-1.84875-jeepHalfTire)
  return {spare,dispose:mount(jeep,[spare])}
}

export function createComparisonWheels(reference:T.Group){
  const wheels:T.Group[]=[]
  for(const side of [-1,1])for(const z of [-road.halfBase,road.halfBase]){
    const {rotor}=makeWheel(side,roadTread)
    rotor.position.set(side,.1+wheelRadius+roadDepth/2,z)
    wheels.push(rotor)
  }
  return {wheels,dispose:mount(reference,wheels)}
}

export function createVehicleChassis(chassis:T.Group){
  const jeep=vehicleDynamics.jeep
  const axles=new T.Group()
  for(const z of [-jeep.halfBase,jeep.halfBase])mesh(axles,jeepAxle,dark,0,.1+jeep.radius*jeep.scale,z)
  const wheels:T.Group[]=[],rolling:ReturnType<typeof makeWheel>[]=[]
  let wheelAngle=0,lastDistance=0
  for(const s of [-1,1]){
    for(const z of [-road.halfBase,road.halfBase]){
      const wheel=new T.Group()
      wheel.position.set(s,.1,z)
      wheels.push(wheel)
      // Keep the smoke emitter at ground level and spin around the axle.
      const parts=makeWheel(s,roadTread)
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
    for(const {rotor,tread,hub} of rolling){
      hub.scale.x=config.hubScale
      tread.geometry=config.tread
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
