import * as T from 'three'
import type {ShellPart} from '../garage/looks'
import type {Paint} from '../garage/paint'

// Loft each part through its rings. All pieces share one mesh and deformation
// field so details stay attached as the inflatable shell loses pressure.
export function buildShell(parts:ShellPart[]){
  const vertices:number[]=[],indices:number[]=[],zones:ShellPart['rings'][number][4][]=[]
  const steps=32,point=new T.Vector3()
  for(const {at,rotate,mirror,rings} of parts){
    const rotation=new T.Euler(...rotate)
    for(const side of mirror?[1,-1]:[1]){
      for(const [row,[y,z,rx,rz,zone]] of rings.entries()){
        const start=vertices.length/3
        zones.push(zone)
        for(let i=0;i<steps;i++){
          const angle=side*i*2*Math.PI/steps
          point.set(rx*Math.cos(angle),y,z+rz*Math.sin(angle)).applyEuler(rotation)
          vertices.push(side*(point.x+at[0]),point.y+at[1],point.z+at[2])
          if(row){
            const a=start+i,b=start+(i+1)%steps
            indices.push(a-steps,a,b-steps,b-steps,a,b)
          }
        }
      }
    }
  }
  const geometry=new T.BufferGeometry()
  geometry.setIndex(indices)
  geometry.setAttribute('position',new T.Float32BufferAttribute(vertices,3))
  const colors=new T.Float32BufferAttribute(new Float32Array(vertices.length),3)
  geometry.setAttribute('color',colors)
  geometry.computeVertexNormals()
  const flat:number[]=[],wind:number[]=[]
  for(let i=0;i<vertices.length;i+=3){
    const [x,y,z]=vertices.slice(i,i+3),h=Math.max(0,y-.65)
    const ripple=.04*Math.sin(12*y+3*z)
    flat.push(x*(.85+ripple),.65+h*.33+ripple,z*.86-.15*h)
    wind.push(x,y,-.32*h+z)
  }
  geometry.morphAttributes.position=[flat,wind].map(v=>new T.Float32BufferAttribute(v,3))
  const mesh=new T.Mesh(geometry,new T.MeshStandardMaterial({vertexColors:true,roughness:.46}))
  function repaint(palette:Paint['colors']){
    const tint=new T.Color()
    zones.forEach((zone,row)=>{
      tint.set(zone==='black'?0x171421:zone==='white'?0xfffafa:palette[zone]!)
      for(let i=0;i<steps;i++)colors.setXYZ(row*steps+i,tint.r,tint.g,tint.b)
    })
    colors.needsUpdate=true
  }
  function deform(loss:number,fold:number){
    mesh.morphTargetInfluences![0]=loss
    mesh.morphTargetInfluences![1]=fold
  }
  return {parts,mesh,repaint,deform,dispose(){geometry.dispose();mesh.material.dispose()}}
}
