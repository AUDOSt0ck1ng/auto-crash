import * as T from 'three'

type Footprint={texture:T.DataTexture,x:number,z:number,width:number,length:number}
type Key=string|object
export interface VehicleShadow {
  fit(key:Key,body:T.Object3D|undefined,wheels:T.Object3D[]):void
  lift(height:number):void
  dispose():void
}

// Only project the selected body and wheels, in local space. Ignore world
// transforms, suspension, riders, lights, particle emitters and the shadow.
function project(roots:T.Object3D[]){
  const bounds=new T.Box2()
  const point=new T.Vector2()
  const position=new T.Vector3()
  const batches:{xy:Float32Array,index:T.BufferAttribute|null}[]=[]
  function visit(node:T.Object3D,parent:T.Matrix4){
    if(!node.visible)return
    if(node.matrixAutoUpdate)node.updateMatrix()
    const local=new T.Matrix4().multiplyMatrices(parent,node.matrix)
    if(node instanceof T.Mesh){
      const {attributes,index}=node.geometry
      const matrix=new T.Matrix4()
      const instances=node instanceof T.InstancedMesh?node.count:1
      for(let i=0;i<instances;i++){
        if(node instanceof T.InstancedMesh){
          node.getMatrixAt(i,matrix)
          matrix.premultiply(local)
        }else matrix.copy(local)
        const xy=new Float32Array(attributes.position.count*2)
        for(let v=0;v<attributes.position.count;v++){
          position.fromBufferAttribute(attributes.position,v).applyMatrix4(matrix)
          // PlaneGeometry rotated onto XZ has increasing V towards -Z.
          bounds.expandByPoint(point.set(position.x,-position.z))
          xy[2*v]=point.x
          xy[2*v+1]=point.y
        }
        batches.push({xy,index})
      }
    }
    for(const child of node.children)visit(child,local)
  }
  for(const root of roots)visit(root,new T.Matrix4())
  return {bounds,batches}
}

// Fill projected triangles one scanline at a time. Overlapping faces
// write the same mask value, so dense meshes never darken the shadow.
function raster(mask:Uint8Array,width:number,xy:Float32Array,a:number,b:number,c:number){
  if(xy[a+1]>xy[b+1])[a,b]=[b,a]
  if(xy[b+1]>xy[c+1])[b,c]=[c,b]
  if(xy[a+1]>xy[b+1])[a,b]=[b,a]
  const bottom=xy[a+1],middle=xy[b+1],top=xy[c+1]
  for(let y=Math.ceil(bottom);y<top;y++){
    const left=xy[a]+(xy[c]-xy[a])*(y-bottom)/(top-bottom)
    const right=y<middle?xy[a]+(xy[b]-xy[a])*(y-bottom)/(middle-bottom)
      :xy[b]+(xy[c]-xy[b])*(y-middle)/(top-middle)
    mask.fill(255,y*width+Math.floor(Math.min(left,right)),y*width+Math.ceil(Math.max(left,right)))
  }
}

function soften(mask:Uint8Array,width:number,height:number){
  const scratch=new Uint8Array(mask.length)
  for(let pass=0;pass<2;pass++){
    for(let i=2;i<mask.length-2;i++){
      scratch[i]=(mask[i-2]+mask[i-1]+mask[i]+mask[i+1]+mask[i+2])/5
    }
    for(let i=2*width;i<(height-2)*width;i++){
      mask[i]=(scratch[i-2*width]+scratch[i-width]+scratch[i]+scratch[i+width]+scratch[i+2*width])/5
    }
  }
}

function bake(roots:T.Object3D[]):Footprint{
  const {bounds,batches}=project(roots)
  const size=bounds.getSize(new T.Vector2()),center=bounds.getCenter(new T.Vector2())
  if(!(size.x>0 && size.y>0 && Number.isFinite(size.x+size.y)))throw Error('Empty footprint')
  const w=128,h=size.y>2*size.x?256:128
  const sx=(w-16)/size.x,sy=(h-16)/size.y
  const mask=new Uint8Array(w*h)
  for(const {xy,index} of batches){
    for(let i=0;i<xy.length;i+=2){
      xy[i]=8+(xy[i]-bounds.min.x)*sx
      xy[i+1]=8+(xy[i+1]-bounds.min.y)*sy
    }
    const n=index?.count??xy.length/2
    for(let i=0;i+2<n;i+=3){
      if(index)raster(mask,w,xy,2*index.getX(i),2*index.getX(i+1),2*index.getX(i+2))
      else raster(mask,w,xy,2*i,2*i+2,2*i+4)
    }
  }
  if(!mask.some(Boolean))throw Error('No projected faces')
  soften(mask,w,h)
  const rgba=new Uint8Array(w*h*4).fill(255)
  for(let i=0;i<mask.length;i++)rgba[i*4+3]=mask[i]
  const texture=new T.DataTexture(rgba,w,h)
  texture.minFilter=texture.magFilter=T.LinearFilter
  texture.needsUpdate=true
  return {texture,x:center.x,z:-center.y,width:w/sx,length:h/sy}
}

// Share live masks, including across repaints. Last owner frees the GPU texture.
const masks=new Map<Key,{footprint:Footprint,users:number}>()
export function vehicleShadow(parent:T.Object3D):VehicleShadow{
  const plane=new T.PlaneGeometry()
  const ellipse=new T.CircleGeometry(1,24)
  const material=new T.MeshBasicMaterial({color:0x101526,transparent:true,depthWrite:false,opacity:.42})
  const mesh=new T.Mesh<T.BufferGeometry,T.MeshBasicMaterial>(plane,material)
  mesh.rotation.x=-Math.PI/2
  mesh.visible=false
  parent.add(mesh)
  let current:Key|undefined
  function release(){
    if(current===undefined)return
    const entry=masks.get(current)
    if(entry&&--entry.users===0){
      masks.delete(current)
      entry.footprint.texture.dispose()
    }
    current=undefined
  }
  return {
    fit(key,body,wheels){
      if(current===key)return
      release()
      mesh.visible=true
      current=key
      let entry=masks.get(key)
      if(!entry){
        try{
          entry={footprint:bake(body?[body,...wheels]:wheels),users:0}
          masks.set(key,entry)
        }catch{
          mesh.geometry=ellipse
          mesh.scale.set(1.43,2,1)
          mesh.position.set(0,.093,0)
          material.map=null
          material.needsUpdate=true
          return
        }
      }
      entry.users++
      const {texture,x,z,width,length}=entry.footprint
      mesh.geometry=plane
      mesh.scale.set(width,length,1)
      mesh.position.set(x,.093,z)
      if(!material.map)material.needsUpdate=true
      material.map=texture
    },
    lift(height){material.opacity=.42/(1+Math.max(0,height-.05)*1.6)},
    dispose(){
      release()
      mesh.removeFromParent()
      plane.dispose()
      ellipse.dispose()
      material.dispose()
    }
  }
}
