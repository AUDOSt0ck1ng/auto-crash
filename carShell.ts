import * as T from 'three'
import type {Paint,Zone} from './paint'

// Transverse sections from the rear valance, over the cabin and down the nose.
// z, half width, shoulder height, crown height, crown half width
const profile=[
  [-1.67,.89,.36,.37,.64],
  [-1.79,.98,.56,.57,.68],
  [-1.81,1.04,.82,.84,.72],
  [-1.78,1.07,1.06,1.08,.74],
  [-1.68,1.11,1.19,1.21,.76],
  [-1.44,1.16,1.29,1.33,.79],
  [-1.25,1.19,1.32,1.43,.81],
  [-.82,1.16,1.31,1.85,.73],
  [-.59,1.11,1.29,1.94,.72],
  [-.16,1.08,1.26,1.98,.72],
  [.18,1.1,1.24,1.92,.72],
  [.36,1.13,1.24,1.82,.74],
  [.92,1.19,1.34,1.45,.82],
  [1.22,1.19,1.30,1.39,.81],
  [1.51,1.17,1.19,1.28,.79],
  [1.73,1.13,1.02,1.11,.77],
  [1.86,1.07,.79,.87,.74],
  [1.88,1.02,.57,.62,.71],
  [1.8,.94,.36,.38,.68]
]
const steps=6
const curves=profile[0].map((_,column)=>new T.CatmullRomCurve3(
  profile.map((row,i)=>new T.Vector3(i,row[column],0)),false,'catmullrom'))

function section(t:number){
  const [z,w,h,top,roof]=curves.map(curve=>curve.getPoint(t).y)
  const dz=Math.abs(z)-1.03
  const arch=Math.sqrt(Math.max(0,.59**2-dz**2))
  const bottom=Math.min(h-.015,.36+Math.min(1,arch*4)*(.29+arch))
  const edge=Math.max(h,bottom+.07)
  const side=(f:number)=>T.MathUtils.lerp(bottom,edge,f)
  const points=[
    [0,top],[.115,top-.002],[.295,top-.009],[roof*.86,top-.035],
    [roof,top-.068],[w*.82,edge],[w*.94,edge-.028],
    [w,side(.74)],[w*.998,side(.25)],[w*.975,bottom],[.68,bottom-.01],
    [.66,.36]
  ]
  // Flatten the transverse sections into the rear bumper.
  const row=t*(profile.length-1)
  const face=T.MathUtils.smoothstep(5-row,0,1.3)
  const fractions=[0,.115,.295,.61,.76,.88,.96,1,1.01,1,.94,.66]
  return points.map(([x,y],j)=>{
    // Wrap the hood around the nose without folding the wheel arch into the lights.
    if(row>=12){
      const blend=T.MathUtils.smoothstep(row,12,15)
      const u=fractions[j]
      const depth=z-.13*blend*Math.min(u,1)**4
      const taper=1-.8*T.MathUtils.smoothstep(row,16,18)
      if(j<=7){
        return new T.Vector3(T.MathUtils.lerp(x,w*u,blend),
          T.MathUtils.lerp(y,top-.06*taper*(u*u+u**8),blend),depth)
      }
      const base=.35
      const floor=T.MathUtils.lerp(bottom,base,T.MathUtils.smoothstep(row,14,15))
      const lowerZ=T.MathUtils.lerp(depth,1.67,T.MathUtils.smoothstep(row,15,18))
      if(j===8)return new T.Vector3(x,T.MathUtils.lerp(y,T.MathUtils.lerp(floor,top-.12*taper,.34),blend),depth)
      return new T.Vector3(x,j===11?base:floor,lowerZ)
    }
    if(j===points.length-1){
      const end=fractions[j-1]
      return new T.Vector3(T.MathUtils.lerp(x,w*end,face),
        T.MathUtils.lerp(y,top-.045*end*end,face),
        z-Math.sign(z)*face*(.11*end**4+.032*4))
    }
    const f=fractions[j]
    const corner=Math.max(0,j-6)
    return new T.Vector3(
      T.MathUtils.lerp(x,w*f,face),
      T.MathUtils.lerp(y,top-.045*f*f,face),
      z-Math.sign(z)*face*(.11*f**4+.032*corner))
  })
}

const trim=0x172338
function finish(row:number,col:number):Zone|number{
  if(row===2 && col>=3 && col<=6)return 0xff1740
  if(row===15 && col>=3 && col<=6)return 0xfff7cd
  if((row===16 || row===1) && col<3)return trim
  if(row===0 || row===17 || col>=9)return trim
  if((row===6 || row===11) && col<4)return 'glass'
  if(row>=7 && row<=10 && col===4)return 'glass'
  if(col===1 && row>=3 && row<=14)return 'stripe'
  if(row>=7 && row<=10 && col<3)return 'roof'
  return 'body'
}

// Lower the canopy and stretch the nose, leaving the wheel openings in place.
function agileSection(points:T.Vector3[],row:number){
  for(const p of points){
    p.y-=.18*T.MathUtils.smoothstep(p.y,1.4,1.98)
    const nose=T.MathUtils.smoothstep(row,12,16)
    p.z+=nose*(.17-.11*p.x*p.x)
    p.y-=nose*(.17-.095*p.x*p.x)*T.MathUtils.smoothstep(18-row,0,2.5)
    p.x*=1+.055*nose
    // Flare the lower lip along the same sweep as the bumper.
    const lip=T.MathUtils.smoothstep(row,17.25,17.67)
    p.z+=.14*lip
    p.x*=1+.085*lip
  }
}

function agileFinish(row:number,col:number):Zone|number{
  if(col===2 && row>=13 && row<13.67)return trim
  if(row>=15 && row<16 && col>=3 && col<=6)return row<15.5?0xe0ffff:trim
  if(row>=16 && row<17)return col<4 || col===6?trim:'body'
  if(row>=2 && row<3 && col<7)return row<2.5?trim:0xff2444
  if(row>=7 && row<11 && col<3)return 'roof'
  const zone=finish(Math.floor(row),col)
  return zone==='stripe'?'body':zone
}

function shell(paint:string,agile:boolean){
  const faces=new Map<Zone,number[]>()
  const positions:number[]=[],indices:number[]=[],colors:number[]=[]
  const rows=(profile.length-1)*steps
  for(let i=0;i<=rows;i++){
    const half=section(i/rows)
    if(agile)agileSection(half,i/steps)
    const ring=[...half.slice(1).reverse().map(p=>new T.Vector3(-p.x,p.y,p.z)),...half]
    for(const p of ring)positions.push(p.x,p.y,p.z)
    if(!i)continue
    for(let j=0;j<ring.length-1;j++){
      const a=(i-1)*ring.length+j,b=a+ring.length
      indices.push(a,b,a+1,b,b+1,a+1)
      const col=Math.floor(Math.abs(j-(ring.length-2)/2))
      const row=(i-1)/steps
      const zone=agile?agileFinish(row,col):finish(Math.floor(row),col)
      if(typeof zone==='string'){
        if(!faces.has(zone))faces.set(zone,[])
        faces.get(zone)!.push(colors.length/3)
      }
      const color=new T.Color(typeof zone==='number'?zone:zone==='glass'?0x19334e:
        zone==='stripe'?0xfffaf0:zone==='roof'&&agile?trim:paint)
      for(let k=0;k<6;k++)colors.push(color.r,color.g,color.b)
    }
  }
  const surface=new T.BufferGeometry()
  surface.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  surface.setIndex(indices)
  surface.computeVertexNormals()
  const result=surface.toNonIndexed()
  const attribute=new T.Float32BufferAttribute(colors,3)
  result.setAttribute('color',attribute)
  function repaint(palette:Paint['colors']){
    for(const [zone,starts] of faces){
      const c=new T.Color(palette[zone]!)
      for(const start of starts)for(let i=start;i<start+6;i++)attribute.setXYZ(i,c.r,c.g,c.b)
    }
    attribute.needsUpdate=true
  }
  return {result,repaint}
}

const enamel=new T.MeshPhongMaterial({vertexColors:true,shininess:38,specular:0x353535,side:T.DoubleSide})
export function carShell(paint:string,model:'standard'|'agile'){
  const {result,repaint}=shell(paint,model==='agile')
  return Object.assign(new T.Mesh(result,enamel),{repaint})
}
