import * as T from 'three'
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import data from './bodies/underside.json' with {type:'json'}

type Part={finish:string,at:[number,number,number]} & (
  {shape:'box',size:[number,number,number]} |
  {shape:'tube',axis:'x'|'z',size:[number,number]})

// The road shell is open below, which shows when the car rolls over.
// One batched mesh per model, shared by all its cars. The agile nose reaches further.
function build(model:'standard'|'agile'){
  const parts=model==='agile'?[...data.parts,...data.agile]:data.parts
  return mergeGeometries((parts as Part[]).map(part=>{
    const geometry=part.shape==='box'?new T.BoxGeometry(...part.size)
      :new T.CylinderGeometry(part.size[0],part.size[0],part.size[1],12)
    if(part.shape==='tube'){
      if(part.axis==='x')geometry.rotateZ(Math.PI/2)
      else geometry.rotateX(Math.PI/2)
    }
    const color=new T.Color(part.finish),colors=new Float32Array(geometry.attributes.position.count*3)
    for(let i=0;i<colors.length;i+=3)color.toArray(colors,i)
    return geometry.setAttribute('color',new T.BufferAttribute(colors,3)).translate(...part.at)
  }))
}
const geometries:Partial<Record<'standard'|'agile',T.BufferGeometry>>={}
const material=new T.MeshLambertMaterial({vertexColors:true})
export function underside(model:'standard'|'agile'){
  return new T.Mesh(geometries[model]??=build(model),material)
}
