import {shellOcclusion} from './shellOcclusion.ts'
import {bindMotion} from './shellMotion.ts'
import * as T from 'three'
import type {ShellPart as Part,SkinTexture,Stride,Sway} from '../../garage/looks'
import type {Paint} from '../../garage/paint'

type ShellPart=Part & {map?:T.DataTexture}

function makeTexture({width,height,palette,pixels}:SkinTexture){
  const bytes=atob(pixels),rgba=new Uint8Array(width*height*4)
  const colors=palette.map(hex=>parseInt(hex.slice(1),16))
  for(let i=0;i<width*height;i++){
    const pair=bytes.charCodeAt(i>>1),rgb=colors[i%2?pair&15:pair>>4]
    rgba[i*4]=rgb>>16
    rgba[i*4+1]=rgb>>8
    rgba[i*4+2]=rgb
    rgba[i*4+3]=255
  }
  const map=new T.DataTexture(rgba,width,height)
  map.colorSpace=T.SRGBColorSpace
  map.wrapT=T.RepeatWrapping
  map.generateMipmaps=true
  map.minFilter=T.LinearMipmapLinearFilter
  map.magFilter=T.LinearFilter
  map.needsUpdate=true
  return map
}

// Parts with the same surface share geometry and follow the same deformation field.
function loft(parts:ShellPart[],fixed:boolean){
  const vertices:number[]=[],indices:number[]=[],zones:ShellPart['rings'][number][4][]=[]
  const point=new T.Vector3(),uv:number[]=[],seams:number[]=[]
  for(const {at,rotate,mirror,rings,sides,smoothSides,outline,texture} of parts){
    // Duplicate polygon corners so adjacent faces have independent normals.
    const corners=outline?.length??sides
    const steps=corners?corners*2:smoothSides??32
    const mapped=texture!==undefined
    const stride=steps+Number(mapped&&!corners)
    const rotation=new T.Euler(...rotate)
    // Include the curved ends in the unwrap instead of pinching them into one texel.
    const length=[0]
    if(mapped)for(let j=1;j<rings.length;j++){
      const [y,z,w,h]=rings[j],prev=rings[j-1]
      length.push(length[j-1]+Math.hypot(y-prev[0],z-prev[1],(w-prev[2])*.707,(h-prev[3])*.707))
    }
    for(const side of mirror?[1,-1]:[1]){
      for(const [row,[y,z,rx,rz,zone]] of rings.entries()){
        const start=vertices.length/3
        if(stride>steps)seams.push(start,start+steps)
        for(let i=0;i<stride;i++){
          zones.push(zone)
          const corner=Math.ceil(i/2)
          const v=corners?corner/corners:i/steps
          const angle=side*v*2*Math.PI
          if(mapped)uv.push(length[row]/(length[length.length-1]||1),v+.25)
          const vertex=outline?.[(outline.length+side*corner)%outline.length]
          point.set(rx*(vertex?.[0]??Math.cos(angle)),y,z+rz*(vertex?.[1]??Math.sin(angle))).applyEuler(rotation)
          vertices.push(side*(point.x+at[0]),point.y+at[1],point.z+at[2])
          if(row && i<steps && (!corners || i%2===0)){
            const a=start+i,b=start+(i+1)%stride
            // At a pointed end only one triangle of the quad has area.
            if(rings[row-1][2]||rings[row-1][3])indices.push(a-stride,a,b-stride)
            if(rx||rz)indices.push(b-stride,a,b)
          }
        }
      }
    }
  }
  const geometry=new T.BufferGeometry()
  geometry.setIndex(indices)
  geometry.setAttribute('position',new T.Float32BufferAttribute(vertices,3))
  geometry.computeVertexNormals()
  if(uv.length){
    geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
    // The seam needs two UVs, but a single normal for continuous lighting.
    const normal=geometry.getAttribute('normal'),other=new T.Vector3()
    for(let i=0;i<seams.length;i+=2){
      const a=seams[i],b=seams[i+1]
      point.fromBufferAttribute(normal,a).add(other.fromBufferAttribute(normal,b)).normalize()
      for(const j of [a,b])normal.setXYZ(j,point.x,point.y,point.z)
    }
  }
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
      for(const name of uv.length?['position','normal','uv']:['position','normal']){
        const attribute=geometry.getAttribute(name)
        painted.setAttribute(name,new T.BufferAttribute(attribute.array,attribute.itemSize))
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
  const key=JSON.stringify([fixed,parts.map(p=>[p.at,p.rotate,p.mirror,p.rings,p.sides,p.smoothSides,p.outline,p.texture!==undefined])])
  let shared=cache.get(key)
  if(!shared){
    // Empty morph targets turn an empty Three.js bounding box into infinite
    // extents, invalidating the hangar camera when it measures a roll.
    shared=loft(parts,fixed&&parts.length>0)
    cache.set(key,shared)
  }
  shared.users++
  const retained=shared
  let current=retained.acquire()
  const material=new T.MeshStandardMaterial({vertexColors:true,map:parts[0]?.map??null,roughness:.46,
    ...(opacity!==undefined&&{transparent:true,opacity,depthWrite:false,roughness:.2,onBeforeCompile:shine})})
  const mesh=count!==undefined?new T.InstancedMesh(current.geometry,material,count):new T.Mesh(current.geometry,material)
  function repaint(palette:Paint['colors']){
    const next=retained.acquire(palette)
    mesh.geometry=next.geometry
    current.release()
    current=next
  }
  function deform(loss:number,fold:number){
    const weights=mesh.morphTargetInfluences
    if(!weights)return
    weights[0]=loss
    weights[1]=fold
  }
  return {key,mesh,repaint,deform,dispose(){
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

// Bake each rotor around its own local origin. Mirroring the whole rotor
// reverses the sweep without moving the axle around the centre of the car.
function rotors(parts:ShellPart[]){
  const groups=new Map<string,ShellPart[]>()
  for(const p of parts){
    if(p.motion?.kind!=='spin')continue
    const key=JSON.stringify([p.at,p.motion,p.mirror,p.opacity,p.texture])
    if(!groups.has(key))groups.set(key,[])
    groups.get(key)!.push(p)
  }
  return Array.from(groups.values()).flatMap(group=>{
    const {at,mirror,opacity,motion}=group[0]
    if(motion?.kind!=='spin')return []
    const local=group.map((p):ShellPart=>({...p,at:[0,0,0],mirror:false,motion:undefined}))
    return (mirror?[1,-1]:[1]).map(side=>{
      const source=piece(local,undefined,opacity)
      const {mesh}=source
      mesh.position.set(side*at[0],at[1],at[2])
      mesh.scale.x=side
      return {...source,pitch:2*Math.PI*motion.radius/motion.blades,
        roll(distance:number){mesh.rotation.y=-side*distance/motion.radius}}
    })
  })
}

function movingPart(part:ShellPart,motion:Exclude<Motion,Hinge|Stride|{kind:'spin'}>){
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
    const key=JSON.stringify([motion,part.opacity,part.texture])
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
    return {...source,motion,fast:motion.fast,roll,pitch:strideLength*(motion.fast?.46:.18)}
  })
  for(const leg of legs)leg.roll(0)
  return legs
}

// Rock the body over the foot that carries it, while the legs stay planted.
function waddler(body:T.Mesh,legs:ReturnType<typeof strideParts>){
  // Up to this many cycles a second the body rocks fully. Quicker steps rock it less, or it would shiver.
  const calm=3
  const feet=new T.Group(),hip=new T.Vector3(),offset=new T.Vector3()
  let amount=0,last=0
  return (sway:Sway|undefined,distance:number,dt:number)=>{
    if(!legs.length||(!sway&&!amount))return
    const {pivot:[x,y,z],strideLength,phase}=legs[0].motion
    const cycle=distance/strideLength+phase,step=Math.abs(cycle-last)
    last=cycle
    if(!sway)amount=0
    else if(dt)amount=T.MathUtils.damp(amount,step?Math.min(1,calm*dt/step):0,6,dt)
    // A paused replay holds its pose, but a jump to another moment stands upright.
    else if(step)amount=0
    if(feet.parent!==body){
      feet.matrixAutoUpdate=false
      body.add(feet)
      for(const leg of legs)feet.add(leg.mesh)
    }
    const {roll,shift,twist,bob}=sway??{roll:0,shift:0,twist:0,bob:0}
    // The first leg carries the body during the first half of its cycle.
    const t=2*Math.PI*cycle,side=amount*Math.sign(x)
    body.rotation.set(0,-side*twist*Math.cos(t),-side*roll*Math.sin(t))
    // Turn about the hips, so the thighs stay in their sockets.
    hip.set(0,y,z)
    offset.set(side*shift*Math.sin(t),-amount*bob*Math.cos(t)**2,0)
    body.position.copy(hip).applyEuler(body.rotation).negate().add(hip).add(offset)
    body.updateMatrix()
    feet.matrix.copy(body.matrix).invert()
    feet.matrixWorldNeedsUpdate=true
  }
}

function leakSurface(group:ShellPart[]){
  const {opacity,leak}=group[0]
  const surface=piece(group,undefined,opacity)
  if(!leak)return {...surface,dynamic:false}
  const {mesh}=surface
  function deform(loss:number){
    if(!Array.isArray(leak))return
    const stage=T.MathUtils.clamp(loss*4,0,4)
    mesh.visible=!!leak[Math.round(stage)]
    if(!mesh.visible)return
    // Hold the last visible pose across a visibility boundary.
    const i=Math.floor(stage),a=leak[i]??leak[i+1]!,b=leak[i+1]??a
    const value=(axis:number)=>T.MathUtils.lerp(a[axis],b[axis],stage-i)
    mesh.position.set(0,value(0),value(1))
    mesh.scale.set(value(2),value(3),value(2))
  }
  deform(0)
  return {...surface,deform,dynamic:Array.isArray(leak)}
}

export function buildShell(source:Part[],textures?:SkinTexture[]){
  const maps=textures?.map(makeTexture)
  const parts:ShellPart[]=maps?source.map(p=>p.texture===undefined?p:{...p,map:maps[p.texture]}):source
  let disposed=false
  const fixed=piece(parts.filter(p=>p.texture===undefined&&!p.leak))
  const moving=parts.flatMap(p=>p.motion&&p.motion.kind!=='hinge'&&p.motion.kind!=='stride'&&p.motion.kind!=='spin'?[movingPart(p,p.motion)]:[])
  moving.push(...rotors(parts))
  const legs=strideParts(parts)
  const animated=[...moving,...legs]
  const doors=parts.flatMap(p=>p.motion?.kind==='hinge'?[hingedPart(p,p.motion)]:[])
  const pitch=Math.min(Infinity,...animated.map(m=>m.pitch??Infinity))
  for(const part of animated)fixed.mesh.add(part.mesh)
  for(const door of doors)fixed.mesh.add(door.root)
  // Batch static parts sharing one texture and opacity.
  const groups=new Map<string,ShellPart[]>()
  for(const p of parts){
    if(p.motion||(!p.leak&&p.texture===undefined&&p.opacity===undefined))continue
    const key=JSON.stringify([p.texture,p.opacity,p.leak])
    if(!groups.has(key))groups.set(key,[])
    groups.get(key)!.push(p)
  }
  const surfaces=Array.from(groups.values(),leakSurface)
  for(const surface of surfaces)fixed.mesh.add(surface.mesh)
  const dynamic=surfaces.filter(p=>p.dynamic)
  const opaque=[fixed,...surfaces.filter(p=>!p.dynamic)].filter(p=>!p.mesh.material.transparent)
  const releaseOcclusion=shellOcclusion(opaque.map(p=>p.key).join('|'),opaque.map(p=>p.mesh),
    [...animated,...dynamic].map(p=>p.mesh).filter(m=>!m.material.transparent&&!(m instanceof T.InstancedMesh)))
  const waddle=waddler(fixed.mesh,legs)
  let previous=0,opened=0,strideBonus=0
  function open(amount:number){
    if(amount===opened)return
    opened=amount
    for(const door of doors)door.open(amount)
  }
  const rigidChassis=parts.some(p=>p.motion?.kind==='wheel'&&p.motion.rigidChassis)
  return {parts:source,textures,pitch,rigidChassis,bounds:new T.Box3().setFromObject(fixed.mesh),mesh:fixed.mesh,
    deform(loss:number,fold:number){for(const part of [fixed,...surfaces])part.deform(loss,fold)},
    repaint(colors:Paint['colors']){
      if(disposed)return
      fixed.repaint(colors)
      for(const part of [...animated,...doors,...surfaces])part.repaint(colors)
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
    // Call after roll. Without sway the body stands still.
    waddle(sway:Sway|undefined,dt:number){waddle(sway,previous+(legs[0]?.fast?strideBonus:0),dt)},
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
      releaseOcclusion()
      fixed.dispose()
      maps?.forEach(map=>map.dispose())
      for(const part of [...animated,...doors,...surfaces])part.dispose()
    }}
}
