import * as T from 'three'
import type {ShellPart} from '../garage/looks'
import type {Paint} from '../garage/paint'

// Loft each part through its rings. All pieces share one mesh and deformation
// field so details stay attached as the inflatable shell loses pressure.
function loft(parts:ShellPart[],fixed:boolean){
  const vertices:number[]=[],indices:number[]=[],zones:ShellPart['rings'][number][4][]=[]
  const point=new T.Vector3()
  for(const {at,rotate,mirror,rings,sides,smoothSides,outline} of parts){
    // Duplicate polygon corners so adjacent faces have independent normals.
    const corners=outline?.length??sides
    const steps=corners?corners*2:smoothSides??32
    const rotation=new T.Euler(...rotate)
    for(const side of mirror?[1,-1]:[1]){
      for(const [row,[y,z,rx,rz,zone]] of rings.entries()){
        const start=vertices.length/3
        for(let i=0;i<steps;i++){
          zones.push(zone)
          const corner=Math.ceil(i/2)
          const angle=side*(corners?corner/corners:i/steps)*2*Math.PI
          const vertex=outline?.[(outline.length+side*corner)%outline.length]
          point.set(rx*(vertex?.[0]??Math.cos(angle)),y,z+rz*(vertex?.[1]??Math.sin(angle))).applyEuler(rotation)
          vertices.push(side*(point.x+at[0]),point.y+at[1],point.z+at[2])
          if(row && (!corners || i%2===0)){
            const a=start+i,b=start+(i+1)%steps
            // At a pointed end only one triangle of the quad has area.
            if(rings[row-1][2]||rings[row-1][3])indices.push(a-steps,a,b-steps)
            if(rx||rz)indices.push(b-steps,a,b)
          }
        }
      }
    }
  }
  const geometry=new T.BufferGeometry()
  geometry.setIndex(indices)
  geometry.setAttribute('position',new T.Float32BufferAttribute(vertices,3))
  geometry.computeVertexNormals()
  if(fixed){
    const flat:number[]=[],wind:number[]=[]
    for(let i=0;i<vertices.length;i+=3){
      const [x,y,z]=vertices.slice(i,i+3),h=Math.max(0,y-.65)
      const ripple=.04*Math.sin(12*y+3*z)
      flat.push(x*(.85+ripple),.65+h*.33+ripple,z*.86-.15*h)
      wind.push(x,y,-.32*h+z)
    }
    geometry.morphAttributes.position=[flat,wind].map(v=>new T.Float32BufferAttribute(v,3))
  }
  const used=[...new Set(zones)]
  const variants=new Map<string,{geometry:T.BufferGeometry,users:number}>()
  function acquire(palette?:Paint['colors']){
    const key=palette?JSON.stringify(used.map(zone=>zone==='black'||zone==='white'?zone:palette[zone])):''
    let variant=variants.get(key)
    if(!variant){
      // Three releases attribute buffers on geometry disposal. Each variant
      // owns its wrappers but shares the immutable loft arrays.
      const painted=new T.BufferGeometry()
      painted.setIndex(new T.BufferAttribute(geometry.index!.array,1))
      for(const name of ['position','normal']){
        painted.setAttribute(name,new T.BufferAttribute(geometry.getAttribute(name).array,3))
      }
      if(fixed)painted.morphAttributes.position=geometry.morphAttributes.position
      const colors=new T.BufferAttribute(new Float32Array(zones.length*3),3)
      if(palette){
        const tint=new T.Color()
        zones.forEach((zone,row)=>{
          tint.set(zone==='black'?0x171421:zone==='white'?0xfffafa:palette[zone]!)
          colors.setXYZ(row,tint.r,tint.g,tint.b)
        })
      }
      painted.setAttribute('color',colors)
      variant={geometry:painted,users:0}
      variants.set(key,variant)
    }
    variant.users++
    return {geometry:variant.geometry,release(){
      if(--variant.users===0){
        variants.delete(key)
        variant.geometry.dispose()
      }
    }}
  }
  return {acquire,users:0}
}

// Definitions are reused by identity until the last shell is undressed.
const cache=new WeakMap<ShellPart[]|ShellPart,ReturnType<typeof loft>>()
function retain(key:ShellPart[]|ShellPart){
  let shared=cache.get(key)
  if(!shared){
    shared=Array.isArray(key)?loft(key.filter(p=>!p.motion),true):loft([{...key,at:[key.at[0],0,0]}],false)
    cache.set(key,shared)
  }
  shared.users++
  return shared
}

function piece(key:ShellPart[]|ShellPart){
  const shared=retain(key)
  let current=shared.acquire()
  const material=new T.MeshStandardMaterial({vertexColors:true,roughness:.46})
  const motion=Array.isArray(key)?undefined:key.motion
  const mesh=motion?.kind==='track'?new T.InstancedMesh(current.geometry,material,motion.count):new T.Mesh(current.geometry,material)
  function repaint(palette:Paint['colors']){
    const next=shared.acquire(palette)
    mesh.geometry=next.geometry
    current.release()
    current=next
  }
  function deform(loss:number,fold:number){
    mesh.morphTargetInfluences![0]=loss
    mesh.morphTargetInfluences![1]=fold
  }
  return {mesh,repaint,deform,dispose(){
    current.release()
    if(--shared.users===0)cache.delete(key)
    material.dispose()
  }}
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

function movingPart(part:ShellPart,motion:NonNullable<ShellPart['motion']>){
  const [,y,z]=part.at
  const source=piece(part)
  if(motion.kind==='wheel'){
    const mesh=source.mesh
    mesh.position.set(0,y,z)
    return {...source,roll(distance:number){mesh.rotation.x=distance/motion.radius}}
  }
  if(motion.kind==='couplingRod'){
    // The crank pins start along +Z and orbit the axle together.
    const {radius,offset}=motion
    function roll(distance:number){
      const angle=distance/radius
      source.mesh.position.set(0,y-offset*Math.sin(angle),z+offset*Math.cos(angle))
    }
    roll(0)
    return {...source,roll}
  }
  const {count,radius,halfLength}=motion
  const mesh=source.mesh as T.InstancedMesh
  mesh.position.set(0,y,z)
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
  const matrix=new T.Matrix4()
  const pitch=(4*halfLength+2*Math.PI*radius)/count
  function roll(distance:number){
    for(let i=0;i<count;i++){
      trackPoint(matrix,distance+i*pitch,radius,halfLength)
      mesh.setMatrixAt(i,matrix)
    }
    mesh.instanceMatrix.needsUpdate=true
  }
  roll(0)
  return {mesh,roll,repaint:source.repaint,dispose(){mesh.dispose();source.dispose()}}
}

export function buildShell(parts:ShellPart[]){
  let disposed=false
  const fixed=piece(parts)
  let pitch=Infinity
  for(const {motion} of parts){
    if(motion?.kind==='track')pitch=Math.min(pitch,(4*motion.halfLength+2*Math.PI*motion.radius)/motion.count)
  }
  const moving=parts.flatMap(p=>p.motion?[movingPart(p,p.motion)]:[])
  for(const part of moving)fixed.mesh.add(part.mesh)
  let previous=0
  return {parts,pitch,bounds:new T.Box3().setFromObject(fixed.mesh),mesh:fixed.mesh,deform:fixed.deform,
    repaint(colors:Paint['colors']){
      if(disposed)return
      fixed.repaint(colors)
      for(const part of moving)part.repaint(colors)
    },
    roll(distance:number){
      if(distance===previous)return
      previous=distance
      for(const part of moving)part.roll(distance)
    },
    dispose(){
      if(disposed)return
      disposed=true
      fixed.dispose()
      for(const part of moving)part.dispose()
    }}
}
