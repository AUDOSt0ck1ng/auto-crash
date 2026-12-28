import * as T from 'three'

// A small car-local volume also shades the middle of large, sparsely tessellated panels.
const size=56,pad=6,plane=size*size
type Surface=T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>

function blur(field:Uint8Array,scratch:Uint8Array,stride:number){
  // Two three-tap passes approximate a Gaussian. Empty padding keeps rows separate.
  for(let i=stride;i<field.length-stride;i++)
    scratch[i]=(field[i-stride]+field[i]+field[i+stride])/3
  for(let i=stride;i<field.length-stride;i++)
    field[i]=(scratch[i-stride]+scratch[i]+scratch[i+stride])/3
}

function bake(casters:Surface[]){
  const bounds=new T.Box3(),p=new T.Vector3()
  for(const {geometry} of casters){
    const position=geometry.attributes.position
    for(let i=0;i<position.count;i++)bounds.expandByPoint(p.fromBufferAttribute(position,i))
  }
  const span=Math.max(...bounds.getSize(p).toArray())
  if(!span)return
  const scale=(size-2*pad)/span,origin=bounds.getCenter(new T.Vector3()).multiplyScalar(-scale).addScalar(size/2)
  const field=new Uint8Array(size*plane)
  const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3()
  // Limit work even for imported shells with many overlapping full-size triangles.
  let budget=1500000
  for(const {geometry} of casters){
    const index=geometry.index
    if(!index)continue
    const read=(v:T.Vector3,i:number)=>v.fromBufferAttribute(geometry.attributes.position,index.getX(i)).multiplyScalar(scale).add(origin)
    for(let i=0;i<index.count;i+=3){
      read(a,i)
      read(b,i+1)
      read(c,i+2)
      const rows=Math.ceil(Math.max(a.distanceTo(c),b.distanceTo(c)))
      for(let j=0;j<=rows;j++){
        const t=j/(rows||1)
        p.lerpVectors(a,c,t)
        const dx=(b.x-a.x)*(1-t),dy=(b.y-a.y)*(1-t),dz=(b.z-a.z)*(1-t)
        const n=Math.ceil(Math.max(Math.abs(dx),Math.abs(dy),Math.abs(dz)))
        budget-=n+1
        if(budget<0)return
        for(let k=0;k<=n;k++){
          const u=k/(n||1)
          field[Math.floor(p.x+dx*u)+size*Math.floor(p.y+dy*u)+plane*Math.floor(p.z+dz*u)]=255
        }
      }
    }
  }
  const scratch=new Uint8Array(field.length)
  for(const stride of [1,size,plane])blur(field,scratch,stride)
  const map=new T.Data3DTexture(field,size,size,size)
  map.format=T.RedFormat
  map.minFilter=map.magFilter=T.LinearFilter
  map.needsUpdate=true
  const transform=new T.Vector4(origin.x,origin.y,origin.z,scale).divideScalar(size)
  return {map,transform}
}

const cache=new Map<string,{volume:ReturnType<typeof bake>,users:number}>()
export function shellOcclusion(key:string,casters:Surface[],receivers:Surface[]){
  let entry=cache.get(key)
  if(!entry){
    entry={volume:bake(casters),users:0}
    cache.set(key,entry)
  }
  const {volume}=entry
  entry.users++
  if(volume)for(const mesh of [...casters,...receivers]){
    // Static vertices use their undeformed coordinates. Wheels and legs are direct
    // children of the shell and sample the same field in their current pose.
    const local=receivers.includes(mesh)?mesh.matrix:new T.Matrix4()
    mesh.material.onBeforeCompile=shader=>{
      shader.uniforms.shellVolume={value:volume.map}
      shader.uniforms.shellSpace={value:volume.transform}
      shader.uniforms.shellLocal={value:local}
      shader.vertexShader=`
        uniform mat4 shellLocal;
        uniform vec4 shellSpace;
        varying vec3 shellPoint, shellNormal;
      `+shader.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        shellPoint=(shellLocal*vec4(position,1.)).xyz*shellSpace.w+shellSpace.xyz;
        shellNormal=mat3(shellLocal)*normal;
      `)
      shader.fragmentShader=`
        uniform highp sampler3D shellVolume;
        varying vec3 shellPoint, shellNormal;
      `+shader.fragmentShader.replace('#include <aomap_fragment>',`
        #include <aomap_fragment>
        vec3 outward=shellNormal/max(length(shellNormal),.001);
        vec3 stepOut=outward/${size}.0;
        float nearDensity=texture(shellVolume,shellPoint+2.4*stepOut).r;
        float farDensity=texture(shellVolume,shellPoint+3.8*stepOut).r;
        float visibility=1.-.72*smoothstep(.05,.36,nearDensity+.55*farDensity);
        reflectedLight.indirectDiffuse*=visibility;
        reflectedLight.indirectSpecular*=visibility;
      `)
    }
  }
  return ()=>{
    if(!--entry.users){
      cache.delete(key)
      volume?.map.dispose()
    }
  }
}
