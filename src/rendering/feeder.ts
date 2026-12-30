import * as T from 'three'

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

// The kit's ships, sized so that their containers match the ones on the quay. Their keels sit below the water.
const shipSize=48.5
export const draught=1.15
export const ship=(place:Place,name:'ship-cargo-a'|'ship-cargo-c',z:number,x:number,yaw=0)=>{
  const group=place(name,z,x,shipSize,yaw)
  group.position.y=-draught
  return group
}
// The container feeder that sails through the bridges: amidships at the origin, bow toward +Z.
export function buildFeeder(place:Place){
  const vessel=new T.Group(),cargo=[ship(place,'ship-cargo-a',0,0)]
  vessel.add(...cargo)
  return {vessel,cargo}
}
