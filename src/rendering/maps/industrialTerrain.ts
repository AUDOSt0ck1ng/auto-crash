import * as T from 'three'
import {plateauHeight} from '../../../rulesets/v26/industrialTerrain.ts'
export {plateauHeight,plateauProfile} from '../../../rulesets/v26/industrialTerrain.ts'

export function shapeGround(geometry:T.PlaneGeometry,z0=255,x0=-140){
  const pos=geometry.attributes.position
  const colors=[]
  for(let i=0;i<pos.count;i++){
    const z=pos.getX(i)+z0,x=pos.getY(i)+x0
    const height=plateauHeight(z,x)
    pos.setZ(i,height)
    const grade=Math.abs(plateauHeight(z,x+1)-plateauHeight(z,x-1))/2
    const shade=T.MathUtils.smoothstep(grade,.04,.65)
    colors.push(1-.27*shade,1-.38*shade,1-.52*shade)
  }
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  geometry.computeVertexNormals()
}
