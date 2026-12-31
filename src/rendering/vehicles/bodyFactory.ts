import {vehicleDynamics} from './vehicleChassis.ts'
import {paintBird,releaseBird} from './bird'
import {buildShell} from './inflatableShell'
import {jeepBody} from './jeep'
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js'
import duckUrl from '../../../assets/art/duck.glb?url'
import * as T from 'three'
import {paintedBody,sharedAsset,type BodySource,type VehicleVisual} from './vehicleVisual'
import {box,dark,type Color} from '../primitives'
import {carShell} from './carShell'
import {underside} from './underside'
import {bodyShell,growthShell,type Body,type SkinTexture,type StockDuck,type ShellPart} from '../../garage/looks'
import type {Paint} from '../../garage/paint'
import {hz,type Race} from '../../game/race'

import sport from './bodies/agile.json' with {type:'json'}

export const stockBodies={
  standard:{renderer:'road',source:'standard'},
  agile:{renderer:'road',source:'agile',spoiler:sport},
  jeep:{renderer:'assembly',source:jeepBody},
  duck:{renderer:'inflatable',source:duckUrl},
  growth:{renderer:'shell',source:growthShell},
  motorcycle:{renderer:'shell',source:bodyShell.motorcycle!}
} satisfies Record<Body,BodySource>

export const duckAsset=sharedAsset(async()=>{
  const {scene}=await new GLTFLoader().loadAsync(stockBodies.duck.source)
  scene.traverse(node=>{
    if(node instanceof T.Mesh)node.material=new T.MeshLambertMaterial({name:node.material.name,color:node.material.color})
  })
  return scene
})

function duckBody(accent:Color,height:number):VehicleVisual{
  const base=new T.Group()
  base.position.y=height
  const pivot=new T.Group()
  base.add(pivot)
  const shapes:T.Mesh[]=[]
  let body:T.Group|undefined
  let stockDuck:StockDuck|undefined
  let selected:Paint['colors']|undefined
  function install(duckTemplate:T.Group){
    body=duckTemplate.clone()
    body.traverse(node=>{
      if(node instanceof T.Mesh){
        node.material=node.material.clone()
        if(node.morphTargetInfluences)shapes.push(node)
      }
    })
    pivot.add(body)
  }
  let shell:ReturnType<typeof buildShell>|undefined
  function undress(){
    stockDuck=undefined
    selected=undefined
    if(!shell)return
    pivot.remove(shell.mesh)
    shell.dispose()
    shell=undefined
  }
  function dress(parts:ShellPart[]|undefined,palette:Paint['colors'],textures?:SkinTexture[],duck?:StockDuck){
    if(shell?.parts!==parts||shell?.textures!==textures){
      undress()
      shell=parts?buildShell(parts,textures):undefined
      if(shell)pivot.add(shell.mesh)
    }
    selected=palette
    stockDuck=duck
    if((!shell||stockDuck)&&!body){
      if(duckAsset.current)install(duckAsset.current)
      else duckAsset.load().then(()=>{
        if(selected&&(!shell||stockDuck)&&!body)dress(shell?.parts,selected,shell?.textures,stockDuck)
      }).catch(error=>console.error('Duck model unavailable',error))
    }
    if(body)body.visible=!shell||!!stockDuck
    if(shell)shell.repaint(palette)
    if(body?.visible)body.traverse(node=>{if(node instanceof T.Mesh)paintBird(node,palette)})
    pivot.rotation.z=pivot.position.x=0
    fold=lean=0
    animate(0,0,false,0,0,0,0,0)
    return shell?.bounds
  }
  box(base,dark,0,.62,0,1.72,.24,2.56,.11)
  for(const s of [-1,1])box(base,0xff3349,s*.59,.63,-1.29,.36,.15,.1,.04)
  box(base,accent,0,.6,-1.31,.58,.1,.07,.03)
  let fold=0,lean=0
  return {root:base,dress,undress,update,get pending(){return (!shell||!!stockDuck)&&!body},dispose(){
    // The template owns GLB geometry. Each instance owns materials and bird variants.
    body?.removeFromParent()
    body?.traverse(node=>{
      if(node instanceof T.Mesh){
        releaseBird(node)
        node.material.dispose()
      }
    })
    releaseMeshes(base)
  }}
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
    shell?.deform(loss,fold+.08*flutter*Math.sin(19*time))
    if(!body?.visible)return
    if(stockDuck){
      const {full,empty}=stockDuck
      const mix=(key:keyof typeof full,i:number)=>T.MathUtils.lerp(full[key][i],empty[key][i],loss)
      body.position.set(mix('at',0),mix('at',1),mix('at',2))
      body.rotation.set(mix('rotate',0),mix('rotate',1),mix('rotate',2))
      body.scale.set(mix('scale',0),mix('scale',1),mix('scale',2))
    }else{
      body.position.set(0,0,0)
      body.rotation.set(0,0,0)
      body.scale.setScalar(1)
    }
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

function addSpoiler(shell:T.Mesh,color:string,definition:typeof sport){
  function attach(part:typeof sport.supports[number]|typeof sport.wing[number],side:number){
    const [x,y,z]=part.at,[w,h,d,r]=part.size
    const mesh=box(shell,part.color??color,side*x,y,z,w,h,d,r)
    mesh.rotation.x=part.tilt
    mesh.name=part.slot??''
  }
  for(const side of [-1,1])for(const part of definition.supports)attach(part,side)
  for(const part of definition.wing)attach(part,1)
}

function releaseMeshes(root:T.Object3D,sharedGeometry=false){
  root.traverse(node=>{
    if(node instanceof T.Mesh){
      if(!sharedGeometry)node.geometry.dispose()
      node.material.dispose()
    }
  })
}

export function bodyFactory(color:string,id:number,duckHeight:number,makeSpare:(jeep:T.Group)=>{dispose():void}){
  let custom:ReturnType<typeof buildShell>|undefined
  const shellVisual:VehicleVisual={
    get root(){return custom?.mesh},
    get rollingShell(){return custom},
    undress(){
      if(!custom)return
      custom.mesh.removeFromParent()
      custom.dispose()
      custom=undefined
    },
    dress(parts,palette,textures){
      if(custom?.parts!==parts||custom?.textures!==textures){
        shellVisual.undress()
        if(parts){
          custom=buildShell(parts,textures)
          if(parts===stockBodies.growth.source)custom.bounds.setFromObject(custom.mesh,true)
        }
      }
      custom?.repaint(palette)
      return custom?.bounds
    }
  }
  function build(model:Body):VehicleVisual{
    const entry=stockBodies[model]
    switch(entry.renderer){
      case 'road':{
        const root=carShell(color,entry.source)
        if('spoiler' in entry)addSpoiler(root,color,entry.spoiler)
        root.position.y=vehicleDynamics[model].bodyOffset
        const floor=underside(entry.source)
        root.add(floor)
        return {...paintedBody(root),dispose(){
          // Cars of one model share the floor.
          floor.removeFromParent()
          releaseMeshes(root)
        }}
      }
      case 'assembly':{
        const root=entry.source(color)
        const spare=makeSpare(root)
        return {...paintedBody(root),dispose(){
          spare.dispose()
          releaseMeshes(root,true)
        }}
      }
      case 'inflatable':return duckBody(id===2?0xef273d:color,duckHeight)
      case 'shell':return shellVisual
    }
  }
  // At most one stock instance per model per car. Arbitrary skins never enter the cache.
  const cache:Partial<Record<Body,VehicleVisual>>={}
  return {
    select(model:Body,parts?:ShellPart[]){
      if(parts&&stockBodies[model].renderer!=='inflatable')return shellVisual
      return cache[model]??=build(model)
    },
    dispose(){
      for(const visual of new Set([shellVisual,...Object.values(cache)])){
        visual.root?.removeFromParent()
        visual.undress()
        visual.dispose?.()
      }
      for(const model of Object.keys(cache) as (Body)[])delete cache[model]
    }
  }
}
