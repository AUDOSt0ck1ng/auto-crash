import * as T from 'three'

// Energy gathering ahead of the nose during a dash or a warp, for skins whose
// dashEffect or warpEffect is 'charge'. Each skill only shows it when the skin asks for that one.
// Everything follows the given time, so a paused or rewound replay draws the same picture.
const count=44
const violet=0x8f5bff,pale=0xd9c8ff

// Where mote i is, from the core at the origin: it starts on a wide ring and spirals in.
// Also returns how far along it is, from 0 when it appears to 1 when the core takes it.
export function mote(i:number,time:number,out=new T.Vector3()){
  const phase=(i*.618+time*(1.1+i%4*.17))%1
  const left=(1-phase)**1.6
  const angle=i*2.39996+2.6*phase
  const reach=(2.1+i%5*.35)*left
  out.set(Math.cos(angle)*reach,Math.sin(angle)*reach*.72,(1.1-i%7*.42)*left)
  return phase
}

// How strong the energy is around a warp: it builds while the skill charges, peaks at the jump and
// dies away on the far side. charged runs from 0 to 1; since is seconds after the jump.
export const gathering=(charged:number)=>T.MathUtils.smoothstep(charged,0,.12)*(.25+.75*Math.min(1,charged)**1.5)
export const afterglow=(since:number)=>since<0?0:Math.max(0,1-since/.6)

let glow:T.DataTexture|undefined
function glowTexture(){
  if(glow)return glow
  const n=64,data=new Uint8Array(n*n*4).fill(255)
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const r=Math.min(1,Math.hypot(x-(n-1)/2,y-(n-1)/2)/(n/2))
    data[4*(y*n+x)+3]=255*(1-r)**2*(1+2*r)
  }
  glow=new T.DataTexture(data,n,n)
  glow.magFilter=glow.minFilter=T.LinearFilter
  glow.needsUpdate=true
  return glow
}

// Tongues of plasma run back from the core over a shell around the car, tearing apart as they go.
const plasma={
  vertexShader:`varying vec2 at;
void main(){at=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader:`varying vec2 at;
uniform float time,strength;
void main(){
  float a=at.x*6.28318;
  float bend=a+.55*sin(3.*at.y-2.*time)+.3*sin(7.*at.y+3.*time);
  float tongue=.5+.5*sin(5.*bend)*sin(3.*bend+9.*at.y-11.*time);
  float torn=.5+.5*sin(8.*a+17.*at.y-15.*time);
  float wisp=smoothstep(.5+.38*at.y,1.,tongue*.8+torn*.28);
  float alpha=wisp*smoothstep(0.,.08,at.y)*pow(1.-at.y,1.3)*strength;
  gl_FragColor=vec4(mix(vec3(.93,.88,1.),vec3(.45,.2,1.),smoothstep(0.,.55,at.y)),alpha*.85);
  #include <colorspace_fragment>
}`
}
// The shell: narrow at the core, then hugging the car. x is the radius, y the way back.
function shellGeometry(halfWidth:number,halfHeight:number,length:number){
  const rows=18,columns=40,position:number[]=[],uv:number[]=[],index:number[]=[]
  for(let r=0;r<=rows;r++)for(let c=0;c<=columns;c++){
    const v=r/rows,angle=c/columns*2*Math.PI,open=Math.sqrt(Math.min(1,v*2.2))*(1+.12*v)
    position.push(Math.cos(angle)*halfWidth*open,Math.sin(angle)*halfHeight*open,-length*v)
    uv.push(c/columns,v)
    if(r&&c){
      const b=r*(columns+1)+c,a=b-columns-1
      index.push(a-1,b-1,a,a,b-1,b)
    }
  }
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute(position,3))
  geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  geometry.setIndex(index)
  return geometry
}

function build(){
  const group=new T.Group()
  const sprite=(color:number,additive:boolean)=>{
    const node=new T.Sprite(new T.SpriteMaterial({map:glowTexture(),color,transparent:true,depthWrite:false,
      blending:additive?T.AdditiveBlending:T.NormalBlending}))
    group.add(node)
    return node
  }
  const halo=sprite(violet,false),bloom=sprite(pale,true),core=sprite(0xffffff,false)
  const material=new T.ShaderMaterial({...plasma,transparent:true,depthWrite:false,side:T.DoubleSide,
    uniforms:{time:{value:0},strength:{value:0}}})
  const shell=new T.Mesh<T.BufferGeometry,T.ShaderMaterial>(shellGeometry(1,1,1),material)
  // Drawn as streaks along their way in.
  const motes=new T.InstancedMesh(new T.OctahedronGeometry(1,0),
    new T.MeshBasicMaterial({color:pale,transparent:true,depthWrite:false}),count)
  motes.frustumCulled=false
  group.add(shell,motes)
  return {group,halo,bloom,core,shell,motes}
}

export function chargeFx(root:T.Object3D){
  let onDash=false,onWarp=false,parts:ReturnType<typeof build>|undefined
  const box=new T.Box3()
  const at=new T.Vector3(),before=new T.Vector3(),scale=new T.Vector3()
  const matrix=new T.Matrix4(),turn=new T.Quaternion(),ahead=new T.Vector3(0,0,1)
  function place(){
    if(!parts)return
    const halfWidth=Math.max(box.max.x,-box.min.x)
    parts.group.position.set(0,Math.min(.8,box.max.y/2),box.max.z+.55)
    parts.shell.geometry.dispose()
    parts.shell.geometry=shellGeometry(halfWidth+.45,box.max.y/2+.45,(box.max.z-box.min.z)*.95)
  }
  return {
    get group(){return parts?.group},
    // Cars without the effect never build it.
    fit(dash:boolean,warp:boolean,bounds?:T.Box3){
      onDash=dash
      onWarp=warp
      if(bounds&&!bounds.isEmpty())box.copy(bounds)
      else box.set(new T.Vector3(-1.2,0,-1.9),new T.Vector3(1.2,2,1.9))
      place()
      if(!dash&&!warp&&parts)parts.group.visible=false
    },
    draw(dash:number,warp:number,time:number){
      const strength=Math.max(onDash?dash:0,onWarp?warp:0)
      const shown=strength>0
      if(parts)parts.group.visible=shown
      if(!shown)return
      if(!parts){
        parts=build()
        root.add(parts.group)
        place()
      }
      const {halo,bloom,core,shell,motes}=parts
      // A slow swell: quick flashing would be hard on the eyes.
      const swell=1+.07*Math.sin(7*time)+.04*Math.sin(11.3*time)
      halo.scale.setScalar(6.4*strength*swell)
      halo.material.opacity=.75*strength
      bloom.scale.setScalar(4.4*strength*swell)
      bloom.material.opacity=.8*strength
      core.scale.setScalar(2.5*strength*swell)
      core.material.opacity=strength
      shell.material.uniforms.time.value=time
      shell.material.uniforms.strength.value=strength
      motes.material.opacity=.95*strength
      for(let i=0;i<count;i++){
        const phase=mote(i,time,at)
        mote(i,time+.012,before)
        const way=before.sub(at)
        // The next step may already belong to the following round.
        const length=way.length()
        if(length>1e-6&&length<.5)turn.setFromUnitVectors(ahead,way.divideScalar(length))
        const size=.055*Math.sin(Math.PI*Math.min(1,phase*1.15))*strength
        scale.set(size,size,size*(3+7*phase))
        motes.setMatrixAt(i,matrix.compose(at,turn,scale))
      }
      motes.instanceMatrix.needsUpdate=true
    }
  }
}
