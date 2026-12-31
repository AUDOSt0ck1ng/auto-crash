import * as T from 'three'
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type {Paint} from '../../garage/paint'

import data from './bodies/jeep.json' with {type:'json'}

const trim=data.defaults.frame
type Slot='body'|'roof'|'glass'|'frame'|'stripe'
type Finish=Slot|number
type Part={finish:Slot|`#${string}`,at:[number,number,number]} & (
  {shape:'box',size:[number,number,number,number],tilt?:number} |
  {shape:'disc',size:[number,number]})
function buildGeometry(){
  const parts=new Map<Finish,T.BufferGeometry[]>()
  function add(key:Finish,g:T.BufferGeometry){
    if(!parts.has(key))parts.set(key,[])
    parts.get(key)!.push(g.index?g.toNonIndexed():g)
  }
  function block(key:Finish,x:number,y:number,z:number,w:number,h:number,d:number,r:number,tilt=0){
    add(key,new RoundedBoxGeometry(w,h,d,1,r).rotateX(tilt).translate(x,y,z))
  }
  function disc(key:Finish,x:number,y:number,z:number,r:number,d:number){
    add(key,new T.CylinderGeometry(r,r,d,20).rotateX(Math.PI/2).translate(x,y,z))
  }

  for(const part of data.parts as Part[]){
    const key=part.finish.startsWith('#')?parseInt(part.finish.slice(1),16):part.finish as Slot
    if(part.shape==='box')block(key,...part.at,...part.size,part.tilt)
    else disc(key,...part.at,...part.size)
  }

  // Batch fixed details and share the geometry across all cars.
  return Array.from(parts,([key,list])=>({key,shape:mergeGeometries(list)}))
}
let geometry:ReturnType<typeof buildGeometry>|undefined
export function jeepBody(color:string){
  const group=new T.Group()
  const paints=new Map<Exclude<Finish,number>,T.MeshLambertMaterial>()
  for(const {key,shape} of geometry??=buildGeometry()){
    const mat=new T.MeshLambertMaterial({color:typeof key==='number'?key:key==='body'||key==='roof'?color:data.defaults[key]})
    if(typeof key==='string')paints.set(key,mat)
    group.add(new T.Mesh(shape,mat))
  }
  return Object.assign(group,{repaint(colors:Paint['colors']){
    paints.forEach((mat,key)=>mat.color.set(key==='frame'?colors.frame??trim:colors[key]!))
  }})
}
