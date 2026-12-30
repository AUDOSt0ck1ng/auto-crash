import * as T from 'three'
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js'

// Lots share the pavement canvas coordinates (z, -x), in metres.
export const yardHeight=2.4
export const dockLane=507
export const dockWidth=6
const rampHalf=dockWidth/2+2.5
// The ramp starts beyond the rounded corners of the lane's mouth.
const rampFoot=13
const left=dockLane-rampHalf,right=dockLane+rampHalf
const ramp=[[left,rampFoot],[right,rampFoot],[right,27],[left,27]]
export const freightY=81
const westFoot=-28
const westRamp=[[westFoot,freightY-6.5],[-11,freightY-6.5],[-11,freightY+6.5],[westFoot,freightY+6.5]]
const lots=[
  [-13,-85,144,-29],[144,-156,373,-108],[373,-108,527,-46],
  // The dock yard ends flush with the truck lane's kerb.
  [right,16,575,27],[left,27,575,141],[467,99,left,141],
  [-57,350,128,393],[76,290,128,349]
] as const

// One continuous waterfront slab, with the basin cut out and a rounded
// southwest edge following the inside of the return bend.
const corner=new T.CubicBezierCurve(
  new T.Vector2(81,252),new T.Vector2(45,252),
  new T.Vector2(-11,190),new T.Vector2(-11,150)
).getPoints(20)
const inland=new T.Path()
inland.moveTo(-11,49)
inland.quadraticCurveTo(-11,33,5,33)
inland.lineTo(129,33)
inland.bezierCurveTo(150,33,155,42,181,42)
inland.lineTo(345,42)
inland.bezierCurveTo(366,42,367,57,391,57)
inland.lineTo(426,57)
inland.quadraticCurveTo(437,57,437,68)
const wharf=[
  ...inland.getPoints(12).map(p=>[p.x,p.y]),
  [437,141],[373,141],[373,161],[105,161],[105,216],[373,216],
  [373,249],[366,253],[341,259],[318,258],[282,252],
  ...corner.map(p=>[p.x,p.y])
]
// Follow the outside of the return bend and leave the freight street at grade.
const factoryCurve=new T.CubicBezierCurve(
  new T.Vector2(-57,207),new T.Vector2(-30,252),
  new T.Vector2(9,285),new T.Vector2(55,290)
).getPoints(18)
const factory=[...factoryCurve.map(p=>[p.x,p.y]),[55,330],[-57,330]]
const outlines=[wharf,factory,ramp,westRamp,...lots.map(([a,b,c,d])=>[[a,b],[c,b],[c,d],[a,d]])]

export function yardLevel(z:number,x:number){
  if(z>=westFoot&&z<=-11&&Math.abs(-x-freightY)<=6.5)return yardHeight*(z-westFoot)/(-11-westFoot)
  if(z>=left&&z<=right&&-x>=rampFoot&&-x<=27)return yardHeight*(-x-rampFoot)/(27-rampFoot)
  for(const polygon of outlines){
    let inside=false
    for(let i=0,j=polygon.length-1;i<polygon.length;j=i++){
      const [a,b]=polygon[i],[c,d]=polygon[j]
      if((b>-x)!==(d>-x)&&z<a+(c-a)*(-x-b)/(d-b))inside=!inside
    }
    if(inside)return yardHeight
  }
  return 0
}

export function paintYards(ctx:CanvasRenderingContext2D){
  ctx.save()
  ctx.fillStyle='#949da6'
  ctx.beginPath()
  for(const polygon of [wharf,factory]){
    ctx.moveTo(polygon[0][0],polygon[0][1])
    for(const [z,y] of polygon)ctx.lineTo(z,y)
    ctx.closePath()
  }
  ctx.fill()
  for(const [a,b,c,d] of lots){
    ctx.fillStyle='#949da6'
    ctx.fillRect(a,b,c-a,d-b)
    ctx.strokeStyle='#828c95'
    ctx.lineWidth=.24
    for(let z=a;z<c;z+=16)for(let y=b;y<d;y+=16){
      ctx.strokeRect(z,y,Math.min(c-z,16),Math.min(d-y,16))
    }
    ctx.strokeStyle='#cbd1d2'
    ctx.lineWidth=.6
    ctx.strokeRect(a+.6,b+.6,c-a-1.2,d-b-1.2)
  }
  ctx.restore()
}

// Batch the top and perimeter walls per yard into the existing terrain draw.
// Wall vertices sample the same pavement texels, darkened by vertex color.
type Outline=readonly (readonly number[])[]
// The yards beside the A–C bridge, which both districts show.
export const approachYards:Outline[]=[
  [[373,53.5],[380,56.3],[391,57],[426,57],[434,60],[437,68],[437,141],[373,141]],ramp,
  ...lots.slice(2,6).map(([a,b,c,d])=>[[a,b],[c,b],[c,d],[a,d]])
]
export function addYards(terrain:T.BufferGeometry,shapes:Outline[]=outlines,area={left:-65,right:575,top:-160,bottom:440}){
  const width=area.right-area.left,depth=area.bottom-area.top
  const positions:number[]=[],colors:number[]=[],uv:number[]=[],indices:number[]=[]
  for(const corners of shapes){
    function vertex(i:number,h:number,shade:number){
      const [z,y]=corners[i%corners.length]
      if(corners===ramp&&y===rampFoot)h=0
      if(corners===westRamp&&z===westFoot)h=0
      positions.push(z-(area.left+area.right)/2,(area.top+area.bottom)/2-y,h)
      colors.push(shade,shade,shade)
      uv.push((z-area.left)/width,1-(y-area.top)/depth)
      indices.push(indices.length)
    }
    const faces=T.ShapeUtils.triangulateShape(corners.map(([z,y])=>new T.Vector2(z,y)),[])
    for(const [a,b,c] of faces){
      for(const i of [a,c,b])vertex(i,yardHeight,1)
    }
    for(let i=0;i<corners.length;i++){
      if(corners===ramp&&i===2)continue
      if(corners===westRamp&&i===1)continue
      for(const j of [0,1,2,1,3,2])vertex(i+j%2,j<2?yardHeight:0,j<2?.42:.23)
    }
  }
  const yards=new T.BufferGeometry()
  yards.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  yards.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  yards.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  yards.setIndex(indices)
  yards.computeVertexNormals()
  return mergeGeometries([terrain,yards])
}
