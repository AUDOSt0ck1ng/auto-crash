import * as T from 'three'
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import {currentTrack} from '../../game/track'
import {buildForest} from './forest'

type Builder=(scene:T.Scene,world:T.Group,track:typeof currentTrack)=>Promise<(count:number,view:T.Camera)=>void>
const builders:Record<typeof currentTrack.theme,Builder>={forest:buildForest}

export async function buildMap(scene:T.Scene,track:typeof currentTrack){
  const world=new T.Group()
  const updateGate=await builders[track.theme](scene,world,track)
  // Batch scenery into a single draw call.
  const geometry=mergeGeometries(world.children.map(child=>{
    const m=child as T.Mesh<T.BufferGeometry,T.MeshLambertMaterial>
    m.updateMatrix()
    const g=(m.geometry.index?m.geometry.toNonIndexed():m.geometry).applyMatrix4(m.matrix)
    const c=new Float32Array(g.attributes.position.count*3)
    for(let i=0;i<c.length;i+=3)m.material.color.toArray(c,i)
    g.setAttribute('color',new T.BufferAttribute(c,3))
    return g
  }))
  scene.add(new T.Mesh(geometry,new T.MeshLambertMaterial({vertexColors:true})))
  return updateGate
}
