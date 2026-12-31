import * as T from 'three'
import type {ShellPart} from '../../garage/looks'

// Hinged parts follow the skills instead of the road. See hingedPart.
type Motion=Exclude<NonNullable<ShellPart['motion']>,{kind:'hinge'|'stride'|'spin'}>
interface Drive {
  pitch?:number
  roll(distance:number):void
  dispose?():void
}

type Drivers={
  [K in Motion['kind']]:(mesh:T.Mesh,part:ShellPart,motion:Extract<Motion,{kind:K}>)=>Drive
}

// Start at the rear of the upper run. Positive travel sends the bottom run backwards.
function trackPoint(matrix:T.Matrix4,distance:number,r:number,h:number){
  const half=2*h+Math.PI*r
  const phase=T.MathUtils.euclideanModulo(distance,2*half)
  const sign=phase<half?1:-1
  const t=phase<half?phase:phase-half
  const a=Math.max(0,t-2*h)/r
  const z=t<=2*h?t-h:h+r*Math.sin(a)
  matrix.makeRotationX(a+(sign<0?Math.PI:0))
  matrix.setPosition(0,sign*r*Math.cos(a),sign*z)
}

const drivers:Drivers={
  wheel(mesh,part,{radius}){
    return {roll(distance){mesh.rotation.x=distance/radius}}
  },
  couplingRod(mesh,{at:[,y,z]},{radius,offset}){
    return {roll(distance){
      const angle=distance/radius
      mesh.position.set(0,y-offset*Math.sin(angle),z+offset*Math.cos(angle))
    }}
  },
  track(mesh,part,motion){
    if(!(mesh instanceof T.InstancedMesh))throw Error('Track requires instancing')
    const belt=mesh
    const {count,radius,halfLength}=motion
    belt.instanceMatrix.setUsage(T.DynamicDrawUsage)
    const matrix=new T.Matrix4()
    const pitch=(4*halfLength+2*Math.PI*radius)/count
    function roll(distance:number){
      for(let i=0;i<count;i++){
        trackPoint(matrix,distance+i*pitch,radius,halfLength)
        belt.setMatrixAt(i,matrix)
      }
      belt.instanceMatrix.needsUpdate=true
    }
    return {pitch,roll,dispose(){belt.dispose()}}
  }
}

export function bindMotion<K extends Motion['kind']>(mesh:T.Mesh,part:ShellPart,motion:Extract<Motion,{kind:K}>&{kind:K}):Drive{
  mesh.position.set(0,part.at[1],part.at[2])
  const drive=drivers[motion.kind](mesh,part,motion)
  drive.roll(0)
  return drive
}
