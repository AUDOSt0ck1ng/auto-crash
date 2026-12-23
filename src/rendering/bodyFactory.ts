import {vehicleDynamics} from './vehicleChassis.ts'
import {paintBird,releaseBird} from './bird'
import {buildShell} from './inflatableShell'
import {jeepBody} from './jeep'
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js'
import duckUrl from '../../assets/art/duck.glb?url'
import * as T from 'three'
import {paintedBody,sharedAsset,type BodyFactories,type VehicleVisual} from './vehicleVisual'
import {box,dark,type Color} from './primitives'
import {carShell} from './carShell'
import {growthShell,type Body,type ShellPart} from '../garage/looks'
import type {Paint} from '../garage/paint'
import {hz,type Race} from '../game/race'

export const duckAsset=sharedAsset(async()=>{
  const {scene}=await new GLTFLoader().loadAsync(duckUrl)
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
    selected=undefined
    if(!shell)return
    pivot.remove(shell.mesh)
    shell.dispose()
    shell=undefined
  }
  function dress(parts:ShellPart[]|undefined,palette:Paint['colors']){
    if(shell?.parts!==parts){
      undress()
      shell=parts?buildShell(parts):undefined
      if(shell)pivot.add(shell.mesh)
    }
    selected=palette
    if(!shell&&!body){
      if(duckAsset.current)install(duckAsset.current)
      else duckAsset.load().then(()=>{
        if(selected&&!shell&&!body)dress(undefined,selected)
      }).catch(error=>console.error('Duck model unavailable',error))
    }
    if(body)body.visible=!shell
    if(shell)shell.repaint(palette)
    else body?.traverse(node=>{if(node instanceof T.Mesh)paintBird(node,palette)})
    pivot.rotation.z=pivot.position.x=0
    fold=lean=0
    animate(0,0,false,0,0,0,0,0)
    return shell?.bounds
  }
  box(base,dark,0,.62,0,1.72,.24,2.56,.11)
  for(const s of [-1,1])box(base,0xff3349,s*.59,.63,-1.29,.36,.15,.1,.04)
  box(base,accent,0,.6,-1.31,.58,.1,.07,.03)
  let fold=0,lean=0
  return {root:base,dress,undress,update,get pending(){return !shell&&!body},dispose(){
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
    dress(parts,palette){
      if(custom?.parts!==parts){
        shellVisual.undress()
        if(parts){
          custom=buildShell(parts)
          if(parts===growthShell)custom.bounds.setFromObject(custom.mesh,true)
        }
      }
      custom?.repaint(palette)
      return custom?.bounds
    }
  }
  const stock:BodyFactories={
    standard:()=>roadCar(carShell(color,'standard'),'standard'),
    agile:()=>roadCar(agileCar(color),'agile'),
    jeep:()=>{
      const root=jeepBody(color)
      const spare=makeSpare(root)
      return {...paintedBody(root),dispose(){
        spare.dispose()
        releaseMeshes(root,true)
      }}
    },
    duck:()=>duckBody(id===2?0xef273d:color,duckHeight),
    growth:()=>shellVisual,
    motorcycle:()=>shellVisual
  }
  function roadCar(root:ReturnType<typeof carShell>,model:Body){
    root.position.y=vehicleDynamics[model].bodyOffset
    return {...paintedBody(root),dispose:()=>releaseMeshes(root)}
  }
  // At most one stock instance per model per car. Arbitrary skins never enter the cache.
  const cache:Partial<Record<keyof BodyFactories,VehicleVisual>>={}
  return {
    select(model:keyof BodyFactories,parts?:ShellPart[]){
      if(parts&&model!=='duck')return shellVisual
      return cache[model]??=stock[model]()
    },
    dispose(){
      for(const visual of new Set([shellVisual,...Object.values(cache)])){
        visual.root?.removeFromParent()
        visual.undress()
        visual.dispose?.()
      }
      for(const model of Object.keys(cache) as (keyof BodyFactories)[])delete cache[model]
    }
  }
}
