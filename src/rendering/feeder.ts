import * as T from 'three'
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js'

export type Place=(name:string,z:number,x:number,size:number,yaw?:number)=>T.Group

// Fixed structures share one vertex-coloured mesh. Heights are measured from floor().
export function blockBatch(floor=()=>0){
  const parts:T.BufferGeometry[]=[]
  function block(color:number,z:number,y:number,x:number,l:number,h:number,w:number,angle=0,yaw=0){
    const g=new T.BoxGeometry(w,h,l)
    g.rotateZ(angle).rotateY(yaw).translate(x,y+floor(),z)
    const data=new Float32Array(3*g.attributes.position.count)
    const rgb=new T.Color(color)
    for(let i=0;i<data.length;i+=3)rgb.toArray(data,i)
    g.setAttribute('color',new T.BufferAttribute(data,3))
    parts.push(g)
  }
  return {parts,block}
}

// The GLB hulls have different origins. Stack using their actual bounds.
export function stackContainers(place:Place,z:number,x:number,count:number,base=0,size=11){
  return Array.from({length:count},(_,i)=>{
    const id=Math.abs(Math.round(z*7+x*3)+i*2)%3
    const model=place('shipping-container-'+['a','b','c'][id],z,x,size)
    model.position.y=base
    base=new T.Box3().setFromObject(model).max.y
    return model
  })
}

// Bow toward +Z, amidships near z 230 and x -202, where district A moors it.
export function buildFeeder(place:Place){
  const navy=0x243d54,steel=0x435869,white=0xf6f4df,red=0xc74432
  const {parts,block}=blockBatch()
  const vessel=new T.Group()
  const cargo:T.Group[]=[]
  const ship=-202
  block(red,230,1,ship,112,2,21)
  block(navy,230,3.4,ship,112,2.8,21)
  block(steel,230,4.9,ship,112,.4,20)
  for(let i=0;i<9;i++){
    block(red,287+i*2,1,ship,2,2,20-i*2)
    block(navy,287+i*2,3.4,ship,2,2.8,20-i*2)
  }
  for(let i=0;i<7;i++)for(let j=0;j<4;j++)
    cargo.push(...stackContainers(place,203+i*12,ship-7.5+j*5,1+(i+j)%2,5.1,10.8))
  block(white,189,10,ship,11,10,15)
  block(navy,189,15,ship,13,2,19)
  block(white,189,16.4,ship,13.5,.8,20)
  block(red,180,11,ship,4,12,5)
  block(navy,180,17,ship,4,2,5)
  block(white,189,20,ship,.5,8,.5)
  block(white,189,22,ship,.5,.5,6)
  const hull=new T.Mesh(mergeGeometries(parts),new T.MeshLambertMaterial({vertexColors:true}))
  hull.castShadow=hull.receiveShadow=true
  vessel.add(hull)
  return {vessel,cargo}
}
