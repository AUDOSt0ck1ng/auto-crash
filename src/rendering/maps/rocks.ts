import * as T from 'three'
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import {loadModels} from './loadModels'
import {noise} from './town'

const assets=import.meta.glob<string>('../../../assets/art/nature/stone_large*.glb',{eager:true,query:'?url',import:'default'})
// The kit's stones are pale blue. These greys match the hills.
const greys=[0x8d9696,0xa7aca5,0x747f82].map(c=>new T.Color(c))

// Shore rocks from the Nature Kit. Each looks the same wherever it is placed at the same spot, so
// neighbouring districts agree on the rocks they share. `up` is the height of the rock's middle.
export async function rockField(){
  const models=await loadModels(assets)
  const kinds=[...models.keys()].sort().map(name=>{
    const parts:T.BufferGeometry[]=[],model=models.get(name)!
    model.updateMatrixWorld(true)
    model.traverse(node=>{
      if(!(node instanceof T.Mesh))return
      const g=(node.geometry as T.BufferGeometry).clone().applyMatrix4(node.matrixWorld)
      for(const key of Object.keys(g.attributes))if(key!=='position'&&key!=='normal')g.deleteAttribute(key)
      parts.push(g.index?g.toNonIndexed():g)
    })
    const geometry=mergeGeometries(parts)
    geometry.computeBoundingBox()
    const box=geometry.boundingBox!,centre=box.getCenter(new T.Vector3()),dim=box.getSize(new T.Vector3())
    geometry.translate(-centre.x,-centre.y,-centre.z)
    const scale=1/Math.max(dim.x,dim.z)
    geometry.scale(scale,scale,scale)
    return {geometry,height:dim.y*scale,matrices:new Array<T.Matrix4>(),colors:new Array<T.Color>()}
  })
  return {
    rock(z:number,up:number,x:number,width:number,height:number){
      const seed=Math.round(z*10)+Math.round(x*10)*.37,kind=kinds[Math.floor(noise(seed)*kinds.length)]
      kind.matrices.push(new T.Matrix4().compose(new T.Vector3(x,up,z),
        new T.Quaternion().setFromEuler(new T.Euler(0,noise(seed+1)*6.28,.24*noise(seed+2)-.12)),
        new T.Vector3(width,height/kind.height,width)))
      kind.colors.push(greys[Math.floor(noise(seed+3)*3)])
    },
    addTo(world:T.Object3D){
      const material=new T.MeshLambertMaterial({side:T.DoubleSide})
      for(const {geometry,matrices,colors} of kinds){
        if(!matrices.length)continue
        const mesh=new T.InstancedMesh(geometry,material,matrices.length)
        matrices.forEach((matrix,i)=>{mesh.setMatrixAt(i,matrix);mesh.setColorAt(i,colors[i])})
        mesh.castShadow=mesh.receiveShadow=true
        world.add(mesh)
      }
    },
  }
}
export type Rock=Awaited<ReturnType<typeof rockField>>['rock']
