import * as T from 'three'

// Local +Z points forward. The long inner jets stay attached to the car
// while shorter streaks peel away along either side.
const spike=new T.ConeGeometry(1,1,6).translate(0,.5,0).rotateX(-Math.PI/2)
export function dashTrail(root:T.Group){
  const group=new T.Group()
  root.add(group)
  const blue=new T.MeshBasicMaterial({color:0x16bbff,transparent:true,depthWrite:false})
  const white=blue.clone()
  white.color.set(0xe0ffff)
  const streaks=Array.from({length:20},(_,i)=>{
    const streak=new T.Mesh(spike,i%4<2?blue:white)
    group.add(streak)
    return streak
  })
  let sideOffset=1.24,rear=-1.25,jets=.83
  // The jets of a narrow vehicle sit close together.
  function fit(bounds=new T.Box3(),narrow=false){
    jets=narrow?.24:.83
    sideOffset=Math.max(1.24,bounds.max.x+.08,-bounds.min.x+.08)
    rear=Math.min(-1.25,bounds.min.z+.25)
  }
  function draw(strength:number,time:number){
    group.visible=strength>0
    if(!group.visible)return
    blue.opacity=.68*strength
    white.opacity=.95*strength
    streaks.forEach((mesh,i)=>{
      const side=i%2?1:-1
      if(i<4){
        const width=i<2?.18:.085
        mesh.position.set(side*jets,.59,rear)
        mesh.scale.set(width,width,(i<2?6:4)*strength*(1+.09*Math.sin(32*time+side)))
      }else{
        const phase=(i*.618+time*(2+i%3*.4))%1
        const width=.045*Math.sin(Math.PI*phase)
        mesh.position.set(side*(sideOffset+.5*phase),.25+(i*7%13)*.095,1-phase*6)
        mesh.scale.set(width,width,(2+i%4)*strength)
      }
    })
  }
  return {fit,draw}
}

// Screen-space wedges accelerate outwards, leaving the center unobstructed.
export function speedLines(scene:T.Scene){
  const count=96
  const points=new T.BufferAttribute(new Float32Array(count*9),3)
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',points)
  const material=new T.ShaderMaterial({
    transparent:true,depthTest:false,depthWrite:false,
    uniforms:{intensity:{value:0}},
    vertexShader:'void main(){gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader:'uniform float intensity; void main(){gl_FragColor=vec4(.8,.96,1.,intensity);}'
  })
  const lines=new T.Mesh(geometry,material)
  lines.frustumCulled=false
  lines.renderOrder=1000
  scene.add(lines)
  return (strength:number,time:number)=>{
    lines.visible=strength>0
    if(!lines.visible)return
    material.uniforms.intensity.value=.58*strength
    for(let i=0;i<count;i++){
      const angle=i*2.39996
      const x=Math.cos(angle),y=Math.sin(angle)
      const phase=(time*(2+i%5*.25)+i*.371)%1
      const start=.54+.07*(i%4)+phase*phase
      const end=start+.14+.4*phase
      const w=.009*Math.sin(Math.PI*phase)
      points.setXYZ(3*i,x*start,y*start,0)
      points.setXYZ(3*i+1,x*end+y*w,y*end-x*w,0)
      points.setXYZ(3*i+2,x*end-y*w,y*end+x*w,0)
    }
    points.needsUpdate=true
  }
}
