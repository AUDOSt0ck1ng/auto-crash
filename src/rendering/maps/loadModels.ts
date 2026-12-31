import * as T from 'three'
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js'

// The kits keep their palette beside the GLB. A packaged build renames both, so point each kit at its own.
const palettes=import.meta.glob<string>('../../../assets/art/{car,commercial,industrial,roads,shop,suburban,train,watercraft}/Textures/colormap.png',{eager:true,import:'default',query:'?url'})

export async function loadModels(assets:Record<string,string>,name=(path:string)=>path.split('/').pop()!.slice(0,-4)){
  const models=new Map<string,T.Group>()
  await Promise.all(Object.entries(assets).map(async ([path,url])=>{
    const palette=palettes[path.slice(0,path.lastIndexOf('/'))+'/Textures/colormap.png'],manager=new T.LoadingManager()
    manager.setURLModifier(file=>palette&&file.endsWith('Textures/colormap.png')?palette:file)
    const loader=new GLTFLoader(manager)
    const model=(await loader.loadAsync(url)).scene
    model.traverse(o=>{o.castShadow=true})
    models.set(name(path),model)
  }))
  return models
}

// GLTF clones share geometry and material. Bake only static transforms after
// the harbor has finished positioning each tier of its container stacks.
export function instanceFixtures(world:T.Object3D,fixtures:T.Group[]){
  const batches=new Map<T.BufferGeometry,{material:T.Material,matrices:T.Matrix4[]}>()
  for(const group of fixtures){
    group.updateMatrixWorld(true)
    group.traverse(object=>{
      if(!(object instanceof T.Mesh))return
      const batch=batches.get(object.geometry)??{material:object.material,matrices:new Array<T.Matrix4>()}
      batch.matrices.push(object.matrixWorld.clone())
      batches.set(object.geometry,batch)
    })
    group.removeFromParent()
  }
  for(const [geometry,{material,matrices}] of batches){
    const mesh=new T.InstancedMesh(geometry,material,matrices.length)
    matrices.forEach((matrix,index)=>mesh.setMatrixAt(index,matrix))
    mesh.castShadow=true
    world.add(mesh)
  }
}
