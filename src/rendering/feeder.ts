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

// The kit's cargo ship, enlarged without the oversized containers it comes with. Its keel sits below the water.
const shipSize=65,draught=1.5,deckHeight=1.104*shipSize/10.55-draught
// Hull colours, as steps across the kit's palette from the ship's own orange.
const hulls={blue:.375,red:.25,green:-.125}
const painted=new Map<T.BufferGeometry,Map<number,T.BufferGeometry>>()
function repaint(geometry:T.BufferGeometry,step:number){
  const known=painted.get(geometry)??new Map<number,T.BufferGeometry>()
  painted.set(geometry,known)
  let copy=known.get(step)
  if(!copy){
    copy=geometry.clone()
    const uv=copy.attributes.uv
    for(let i=0;i<uv.count;i++)if(uv.getX(i)>.375&&uv.getX(i)<.5&&uv.getY(i)>.5&&uv.getY(i)<.75)uv.setX(i,uv.getX(i)+step)
    known.set(step,copy)
  }
  return copy
}
export function cargoShip(place:Place,color:keyof typeof hulls,z:number,x:number,yaw=0){
  const group=place('ship-cargo-a',z,x,shipSize,yaw)
  for(const load of ['a','b','c'])group.getObjectByName('cargo-'+load)?.removeFromParent()
  group.traverse(node=>{if(node instanceof T.Mesh)node.geometry=repaint(node.geometry as T.BufferGeometry,hulls[color])})
  group.position.y=-draught
  return group
}
// The container feeder that sails through the bridges: amidships at the origin, bow toward +Z.
// Containers of the quay's size stand three abreast on its deck, highest amidships.
const tiers=[[1,2,1],[2,3,2],[3,2,3]]
export function buildFeeder(place:Place){
  const vessel=new T.Group(),cargo=[cargoShip(place,'blue',0,0)]
  tiers.forEach((row,i)=>row.forEach((count,j)=>cargo.push(...stackContainers(place,-24.6+i*12,(j-1)*5.3,count,deckHeight))))
  vessel.add(...cargo)
  return {vessel,cargo}
}
