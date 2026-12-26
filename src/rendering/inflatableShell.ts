import {bindMotion} from './shellMotion.ts'
import * as T from 'three'
import type {ShellPart,Stride} from '../garage/looks'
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

// Glass shows its outline and the light it reflects, however see-through the middle is.
function shine(shader:T.WebGLProgramParametersWithUniforms){
  shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
    float edge=pow(1.-abs(dot(normal,normalize(vViewPosition))),3.);
    float gleam=max(max(reflectedLight.directSpecular.r,reflectedLight.directSpecular.g),reflectedLight.directSpecular.b);
    diffuseColor.a=min(1.,diffuseColor.a+.45*edge+min(.7,gleam));
    outgoingLight+=.25*edge;
    #include <opaque_fragment>`)
}

// Only live geometries are retained. Pose and motion live on each mesh.
const cache=new Map<string,ReturnType<typeof loft>>()
function piece(definition:ShellPart[]|ShellPart,count?:number,opacity?:number){
  const fixed=Array.isArray(definition)
  const parts=fixed?definition.filter(p=>!p.motion&&p.opacity===opacity):[{...definition,at:[definition.at[0],0,0] as ShellPart['at']}]
  const key=JSON.stringify([fixed,parts.map(p=>[p.at,p.rotate,p.mirror,p.rings,p.sides,p.smoothSides,p.outline])])
  let shared=cache.get(key)
  if(!shared){
    shared=loft(parts,fixed)
    cache.set(key,shared)
  }
  shared.users++
  const retained=shared
  let current=retained.acquire()
  const material=new T.MeshStandardMaterial({vertexColors:true,roughness:.46,
    ...(opacity!==undefined&&{transparent:true,opacity,depthWrite:false,roughness:.2,onBeforeCompile:shine})})
  const mesh=count!==undefined?new T.InstancedMesh(current.geometry,material,count):new T.Mesh(current.geometry,material)
  function repaint(palette:Paint['colors']){
    const next=retained.acquire(palette)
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
    if(--retained.users===0)cache.delete(key)
    material.dispose()
  }}
}

type Motion=NonNullable<ShellPart['motion']>
type Hinge=Extract<Motion,{kind:'hinge'}>
// Left and right doors turn opposite ways, so each side is a mesh of its own.
// The left one is the right one seen in a mirror: same geometry, same angle.
function hingedPart(part:ShellPart,{pivot,axis,angle}:Hinge){
  const root=new T.Group()
  const sides=(part.mirror?[1,-1]:[1]).map(side=>{
    const source=piece({...part,mirror:false},undefined,part.opacity)
    const mirror=new T.Group(),hinge=new T.Group()
    mirror.scale.x=side
    hinge.position.set(...pivot)
    source.mesh.position.set(-pivot[0],part.at[1]-pivot[1],part.at[2]-pivot[2])
    hinge.add(source.mesh)
    root.add(mirror.add(hinge))
    return {source,hinge}
  })
  return {root,
    repaint(palette:Paint['colors']){for(const {source} of sides)source.repaint(palette)},
    open(amount:number){for(const {hinge} of sides)hinge.rotation[axis]=angle*amount},
    dispose(){for(const {source} of sides)source.dispose()}}
}

function movingPart(part:ShellPart,motion:Exclude<Motion,Hinge|Stride>){
  const source=piece(part,motion.kind==='track'?motion.count:undefined,part.opacity)
  const drive=bindMotion(source.mesh,part,motion)
  return {mesh:source.mesh,repaint:source.repaint,roll:drive.roll,pitch:drive.pitch,
    dispose(){drive.dispose?.();source.dispose()}}
}

// Batch the thigh, shin and toes of each leg so they share one transform and draw.
function strideParts(parts:ShellPart[]){
  const groups=new Map<string,{motion:Stride,parts:ShellPart[]}>()
  for(const part of parts){
    const motion=part.motion
    if(motion?.kind!=='stride')continue
    const key=JSON.stringify([motion,part.opacity])
    let group=groups.get(key)
    if(!group)groups.set(key,group={motion,parts:[]})
    group.parts.push({...part,motion:undefined})
  }
  const soles=new Map<string,number[]>()
  const legs=Array.from(groups.values(),({motion,parts})=>{
    const source=piece(parts,undefined,parts[0].opacity)
    const {pivot:[,y,z],strideLength,lift,angle,phase}=motion
    const {mesh}=source
    // Sample the sole once, including long toes that would otherwise clip the road.
    const positions=mesh.geometry.getAttribute('position')
    const key=JSON.stringify(motion)
    const sole=soles.get(key)??Array<number>(17).fill(Infinity)
    soles.set(key,sole)
    for(let i=0;i<sole.length;i++){
      const a=angle*(i/8-1),cos=Math.cos(a),sin=Math.sin(a)
      let low=sole[i]
      for(let j=0;j<positions.count;j++)
        low=Math.min(low,positions.getY(j)*cos-(positions.getZ(j)-z)*sin)
      sole[i]=low
    }
    function roll(distance:number){
      const t=2*Math.PI*(distance/strideLength+phase)
      const swing=-Math.cos(t),a=angle*swing
      const sample=8*(1+swing),i=Math.min(15,Math.floor(sample))
      const floor=T.MathUtils.lerp(sole[i],sole[i+1],sample-i)
      // Keep the supporting foot level. Only lift it on the return stroke.
      mesh.rotation.x=a
      mesh.position.set(0,sole[8]-floor+z*Math.sin(a)+lift*Math.max(0,-Math.sin(t))**2,
        z*(1-Math.cos(a))-y*Math.sin(a))
    }
    // Limit rapid cycles with the same visual travel filter as tracks.
    // At 60 fps the filter allows 0.44 pitch per frame, at most ~12 fast cycles/s.
    return {...source,fast:motion.fast,roll,pitch:strideLength*(motion.fast?.46:.18)}
  })
  for(const leg of legs)leg.roll(0)
  return legs
}

export function buildShell(parts:ShellPart[]){
  let disposed=false
  const fixed=piece(parts)
  const moving=parts.flatMap(p=>p.motion&&p.motion.kind!=='hinge'&&p.motion.kind!=='stride'?[movingPart(p,p.motion)]:[])
  const legs=strideParts(parts)
  const animated=[...moving,...legs]
  const doors=parts.flatMap(p=>p.motion?.kind==='hinge'?[hingedPart(p,p.motion)]:[])
  const pitch=Math.min(Infinity,...animated.map(m=>m.pitch??Infinity))
  for(const part of animated)fixed.mesh.add(part.mesh)
  for(const door of doors)fixed.mesh.add(door.root)
  // See-through parts need a material of their own, one per opacity.
  const glass=[...new Set(parts.flatMap(p=>!p.motion&&p.opacity!==undefined?[p.opacity]:[]))].map(opacity=>piece(parts,undefined,opacity))
  for(const pane of glass)fixed.mesh.add(pane.mesh)
  let previous=0,opened=0,strideBonus=0
  function open(amount:number){
    if(amount===opened)return
    opened=amount
    for(const door of doors)door.open(amount)
  }
  return {parts,pitch,bounds:new T.Box3().setFromObject(fixed.mesh),mesh:fixed.mesh,
    deform(loss:number,fold:number){for(const part of [fixed,...glass])part.deform(loss,fold)},
    repaint(colors:Paint['colors']){
      if(disposed)return
      fixed.repaint(colors)
      for(const part of [...animated,...doors,...glass])part.repaint(colors)
    },
    get strideBonus(){return strideBonus},
    roll(distance:number,dash=0,reset=false){
      if(distance===previous&&!reset)return
      // Integrate only the extra distance, so ending a dash never snaps legs back.
      if(reset)strideBonus=0
      else if(legs.length)strideBonus+=(distance-previous)*dash*.6
      previous=distance
      for(const part of moving)part.roll(distance)
      for(const leg of legs)leg.roll(distance+(leg.fast?strideBonus:0))
    },
    open,
    // 0 is shut and 1 wide open. Ease there, and hold still while a replay is paused.
    swing(target:number,dt:number,reset=false){
      if(!doors.length)return
      const next=reset?target:T.MathUtils.damp(opened,target,9,dt)
      open(Math.abs(next-target)<.001?target:next)
    },
    dispose(){
      if(disposed)return
      disposed=true
      fixed.dispose()
      for(const part of [...animated,...doors,...glass])part.dispose()
    }}
}
