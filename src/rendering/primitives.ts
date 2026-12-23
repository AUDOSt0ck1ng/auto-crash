import * as T from 'three'
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
export type Color=T.ColorRepresentation
export function mesh(parent:T.Object3D,geo:T.BufferGeometry,color:Color,x:number,y:number,z:number){
  const m=new T.Mesh(geo,new T.MeshLambertMaterial({color}))
  parent.add(m)
  m.position.set(x,y,z)
  return m
}
export function box(parent:T.Object3D,color:Color,x:number,y:number,z:number,w:number,h:number,l:number,r=0){
  return mesh(parent,r?new RoundedBoxGeometry(w,h,l,2,r):new T.BoxGeometry(w,h,l),color,x,y,z)
}
export const white=0xfffbea,dark=0x182035
