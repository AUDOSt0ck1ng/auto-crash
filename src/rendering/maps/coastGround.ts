import * as T from 'three'
import {coastLoop} from '../../game/coast'
import {shore as harbourShore} from './nightMarketGround'
import {noise} from './town'
import {paintEastTown} from './eastTown'
import {paintPark} from './sharedEdge'

// Painted ground, water and hills. Coordinates are [z, y] metres with y pointing south, as on the plan.
export const area={left:900,right:1700,top:-190,bottom:620}
const width=area.right-area.left,depth=area.bottom-area.top

function shorePath(){
  const p=new T.Path()
  // The same curve as in district C, which runs on west of the map.
  p.moveTo(840,-34)
  p.quadraticCurveTo(960,-24,1085,-60)
  p.bezierCurveTo(1140,-76,1200,-84,1250,-86)
  // Slip of the fishing harbour, inside the hairpin.
  p.lineTo(1272,-86)
  p.lineTo(1311,-86)
  p.lineTo(1311,-47)
  p.lineTo(1329,-47)
  p.lineTo(1329,-86)
  p.lineTo(1376,-86)
  p.lineTo(1390,-88)
  // Lighthouse point.
  p.bezierCurveTo(1430,-92,1440,-134,1490,-136)
  p.bezierCurveTo(1540,-136,1550,-80,1530,-48)
  p.bezierCurveTo(1518,-20,1534,30,1532,70)
  p.bezierCurveTo(1532,104,1516,116,1502,121)
  // Foot of the cliff.
  p.bezierCurveTo(1492,125,1492,132,1492,145)
  p.lineTo(1492,200)
  p.bezierCurveTo(1492,214,1525,212,1534,226)
  p.bezierCurveTo(1540,240,1539,250,1538,258)
  return p
}
// The south shore runs in one sweep from the headland to the south-west. Sand fills the wide middle
// and narrows to a point where the rocks begin again.
function beachPath(){
  const p=new T.Path()
  p.moveTo(1538,258)
  p.bezierCurveTo(1550,330,1512,392,1440,418)
  p.bezierCurveTo(1370,444,1280,458,1207,472)
  p.bezierCurveTo(1190,475,1175,478,1160,481)
  return p
}
function southRocksPath(){
  const p=new T.Path()
  p.moveTo(1160,481)
  // Past the south edge of district C's map.
  p.bezierCurveTo(1110,490,1060,500,1021,506)
  p.bezierCurveTo(960,514,900,512,840,516)
  return p
}
// Just inside the landward edge of the sand.
function duneLine(){
  const p=new T.Path()
  p.moveTo(1538,258)
  p.bezierCurveTo(1530,310,1492,366,1420,380)
  p.bezierCurveTo(1350,392,1290,384,1220,392)
  p.bezierCurveTo(1185,396,1180,440,1160,481)
  return p
}
const list=(path:T.Path)=>path.getPoints(24).map(p=>[p.x,p.y] as const)
export const rocky=list(shorePath()),beach=list(beachPath()),southRocks=list(southRocksPath())
const dunes=list(duneLine()),sand=[...dunes,...[...beach].reverse()]
const sea=[...rocky,...beach,...southRocks,[840,area.bottom],[area.right,area.bottom],[area.right,area.top],[840,area.top]] as const

function inside(outline:readonly (readonly [number,number])[],z:number,y:number){
  let hit=false
  for(let i=0,j=outline.length-1;i<outline.length;j=i++){
    const [a,b]=outline[i],[c,d]=outline[j]
    if((b>y)!==(d>y)&&z<a+(c-a)*(y-b)/(d-b))hit=!hit
  }
  return hit
}
// District C's turning basin reaches in from the west.
export const basin=[[area.left,128],...harbourShore.filter(([z,y])=>z>area.left&&y>100&&y<260),[area.left,256]] as [number,number][]
export const inWater=(z:number,y:number)=>inside(sea,z,y)||inside(basin,z,y)

// The ridge walls the village off from the south and drops into the sea on its last side,
// which is why the road takes to piers.
const ridgePath=new T.Path().moveTo(1491,88)
  .bezierCurveTo(1465,112,1420,114,1392,122).bezierCurveTo(1376,134,1382,180,1350,184)
  .bezierCurveTo(1310,186,1262,176,1236,196).bezierCurveTo(1212,220,1220,276,1258,290)
  .bezierCurveTo(1310,306,1390,312,1440,304).bezierCurveTo(1474,292,1490,262,1491,236) as T.Path
const knollPath=new T.Path().moveTo(1456,-84)
  .bezierCurveTo(1456,-122,1482,-130,1504,-128).bezierCurveTo(1530,-124,1532,-92,1520,-76)
  .bezierCurveTo(1500,-66,1466,-68,1456,-84) as T.Path
const ridge=list(ridgePath),knoll=list(knollPath)
function reach(line:typeof ridge,z:number,y:number){
  let best=Infinity
  for(let i=1;i<line.length;i++){
    const [a,b]=line[i-1],[c,d]=line[i],l=(c-a)**2+(d-b)**2
    const t=l?T.MathUtils.clamp(((z-a)*(c-a)+(y-b)*(d-b))/l,0,1):0
    best=Math.min(best,Math.hypot(z-a-t*(c-a),y-b-t*(d-b)))
  }
  return best
}
// Dry sand, clear of the wash.
export const onSand=(z:number,y:number)=>(inside(sand,z,y)||reach(dunes,z,y)<17&&!inWater(z,y))&&reach(beach,z,y)>12
// The lighthouse stands on a level top. A footpath climbs there from the car park on a graded bench.
export const lighthouse={z:1500,y:-104,top:12.5}
const path=coastLoop.lighthousePath
export const pathHeight=(d:number)=>lighthouse.top*T.MathUtils.clamp((d-6)/(path.length-8),0,1)
const bench=Array.from({length:Math.ceil(path.length)+1},(_,d)=>{
  const {x,z}=path.sample(d)
  return {z,y:-x,height:pathHeight(d)}
})
function nearestBench(z:number,y:number){
  let gap=Infinity,height=0
  for(const p of bench){
    const g=Math.hypot(p.z-z,p.y-y)
    if(g<gap){gap=g;height=p.height}
  }
  return {gap,height}
}
function knollHeight(z:number,y:number){
  const natural=inside(knoll,z,y)?13*T.MathUtils.smoothstep(reach(knoll,z,y),0,20):0
  const {gap,height}=nearestBench(z,y)
  const graded=T.MathUtils.lerp(height,natural,T.MathUtils.smoothstep(gap,1.8,6))
  return T.MathUtils.lerp(lighthouse.top,graded,T.MathUtils.smoothstep(Math.hypot(z-lighthouse.z,y-lighthouse.y),10,17))
}
const onKnoll=(z:number,y:number)=>z>1440&&z<1540&&y<-55
export function hillHeight(z:number,y:number){
  if(onKnoll(z,y))return knollHeight(z,y)
  if(!inside(ridge,z,y))return 0
  const top=34+7*Math.sin(z*.043+y*.021)+4*Math.sin(y*.09-z*.03)
  return top*T.MathUtils.smoothstep(reach(ridge,z,y),0,56)*(1-T.MathUtils.smoothstep(z,1480,1491))
}

function trace(c:CanvasRenderingContext2D|Path2D,points:readonly (readonly [number,number])[]){
  points.forEach(([z,y],i)=>{if(i)c.lineTo(z,y);else c.moveTo(z,y)})
}
// The seaside park. One path leads from the freight road to the village, the other rounds the pond.
export const pond={z:1177,y:200,long:21,deep:14},pavilion={z:1141,y:199}
export const parkPaths=[
  [[1105.5,157],[1118,161],[1131,171],[1150,175],[1172,172],[1192,166],[1212,164],[1240,160],[1262,150],[1283,146]],
  [[1131,171],[1134,184],[1141,199],[1148,216],[1166,226],[1188,225],[1204,214],[1207,196],[1200,180],[1192,166]]
].map(points=>new T.SplineCurve(points.map(([z,y])=>new T.Vector2(z,y))).getPoints(80).map(p=>[p.x,p.y] as const))
export const inPond=(z:number,y:number,margin=0)=>Math.hypot((z-pond.z)/(pond.long+margin),(y-pond.y)/(pond.deep+margin))<1
export const parkClear=(z:number,y:number,margin:number)=>!inPond(z,y,margin)&&Math.hypot(z-pavilion.z,y-pavilion.y)>8+margin
  &&parkPaths.every(path=>reach(path,z,y)>1.6+margin)
// Paved plots for the blocks of the plan: [z, y, length, depth, colour].
const plots=[
  [1452,-62,46,26,'#7b8790']
] as const
export const onPlot=(z:number,y:number)=>plots.some(([a,b,w,d])=>z>a-2&&z<a+w+2&&y>b-2&&y<b+d+2)
function paint(c:CanvasRenderingContext2D){
  c.fillStyle='#89b775'
  c.fillRect(area.left,area.top,width,depth)
  c.fillStyle='#7fae6c'
  c.beginPath()
  c.roundRect(1112,140,98,92,8)
  c.fill()
  c.lineCap=c.lineJoin='round'
  for(const [w,color] of [[4,'#c2b48c'],[3.2,'#dccfa9']] as const){
    for(const path of parkPaths){
      c.beginPath()
      trace(c,path)
      c.lineWidth=w
      c.strokeStyle=color
      c.stroke()
    }
    c.fillStyle=color
    c.beginPath()
    c.arc(pavilion.z,pavilion.y,w===4?8.4:8,0,2*Math.PI)
    c.fill()
  }
  for(const [grow,color] of [[1.2,'#b9b49f'],[0,'#5cb3b6'],[-2,'#3c99a8'],[-6,'#2f8a9e']] as const){
    c.fillStyle=color
    c.beginPath()
    c.ellipse(pond.z,pond.y,pond.long+grow,pond.deep+grow,0,0,2*Math.PI)
    c.fill()
  }
  c.lineCap='butt'
  // Dry sand, then wet sand at the water's edge.
  c.fillStyle='#ead9a4'
  c.beginPath()
  trace(c,sand)
  c.fill()
  for(const [line,w,color] of [[dunes,44,'#ead9a4'],[beach,18,'#d6bf87']] as const){
    c.beginPath()
    trace(c,line)
    c.lineWidth=w
    c.strokeStyle=color
    c.stroke()
  }
  // Bare rock along the open coast.
  for(const line of [rocky,southRocks]){
    c.beginPath()
    trace(c,line)
    c.lineWidth=9
    c.strokeStyle='#9aa09c'
    c.stroke()
  }
  for(const [z,y,w,d,color] of plots){
    c.fillStyle=color
    c.beginPath()
    c.roundRect(z,y,w,d,2)
    c.fill()
  }
  // Paving along the old village street, and a lane from there to the harbour.
  c.fillStyle='#c4b59c'
  c.fillRect(1284,70,20,66)
  c.fillRect(1284,98,82,31)
  c.fillRect(1357,40,27,72)
  c.fillRect(1318,-14,22,29)
  paintEastTown(c)
  paintPark(c)
  c.fillStyle='#c9c0ab'
  c.fillRect(690,256,220,5)
  c.fillStyle='#c9c0ab'
  c.fillRect(1262,-87,122,9)
  c.fillRect(1306,-87,28,45)
  const water=new Path2D()
  for(const outline of [sea,basin]){
    trace(water,outline)
    water.closePath()
  }
  c.fillStyle='#277e95'
  c.fill(water)
  c.save()
  c.clip(water)
  // Shallows fade out from the shore, widest off the beach.
  c.lineJoin=c.lineCap='round'
  for(const [line,widths] of [[rocky,[26,14,6]],[southRocks,[26,14,6]],[basin,[5]],[beach,[84,48,22,7]]] as const)widths.forEach((w,i)=>{
    c.beginPath()
    trace(c,line)
    c.lineWidth=w
    c.strokeStyle=['#2f8a9e','#3c99a8','#5cb3b6','#d5efe8'][i+(line===rocky||line===southRocks?1:0)]
    c.stroke()
  })
  c.fillStyle='#42a3ad'
  for(let i=0;i<1500;i++){
    c.globalAlpha=.35+.5*noise(i+9)
    c.fillRect(area.left+noise(i)*width,area.top+noise(i+3000)*depth,2+i%7,.5)
  }
  c.restore()
}

// One faceted mesh for the hills. Steep faces show rock, the rest is grass.
function buildHills(){
  const positions:number[]=[],colors:number[]=[]
  const a=new T.Vector3(),b=new T.Vector3()
  const grass=[0x7cab66,0x6f9f5b,0x628f51].map(c=>new T.Color(c)),rock=[0x9a9c94,0x868a85,0xa8a79b].map(c=>new T.Color(c))
  // The knoll needs a finer grid, to carry the footpath. Both leave the ground flat outside their own hill.
  for(const {z0,y0,step,columns,rows,rough} of [
    {z0:1205,y0:80,step:5,columns:60,rows:48,rough:1.8},{z0:1442,y0:-138,step:1.7,columns:56,rows:49,rough:.35}
  ])for(let i=0;i<columns;i++)for(let j=0;j<rows;j++){
    const at=(i:number,j:number)=>{
      const z=z0+i*step+(noise(i*13+j*7)-.5)*step/2,y=y0+j*step+(noise(i*5+j*17)-.5)*step/2,h=hillHeight(z,y)
      if(h<=.05)return new T.Vector3(-y,-.4,z)
      // Sink the ground a little below the paving.
      const paved=onKnoll(z,y)&&(nearestBench(z,y).gap<2.4||Math.hypot(z-lighthouse.z,y-lighthouse.y)<11)
      return new T.Vector3(-y,paved?h-.35:h+(h>4?noise(i*3+j*29)*rough:0),z)
    }
    const p=at(i,j),q=at(i+1,j),r=at(i,j+1),s=at(i+1,j+1)
    for(const [n,face] of [[p,q,r],[q,s,r]].entries()){
      if(face.every(v=>v.y<0))continue
      const normal=a.subVectors(face[1],face[0]).cross(b.subVectors(face[2],face[0])).normalize()
      const pick=Math.floor(noise(i*31+j*11+n)*3),color=(Math.abs(normal.y)<.66?rock:grass)[pick]
      if(normal.y<0)face.reverse()
      for(const v of face){
        positions.push(v.x,v.y,v.z)
        colors.push(color.r,color.g,color.b)
      }
    }
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  g.computeVertexNormals()
  const hills=new T.Mesh(g,new T.MeshLambertMaterial({vertexColors:true}))
  hills.castShadow=hills.receiveShadow=true
  return hills
}

export function buildGround(){
  const canvas=document.createElement('canvas')
  canvas.width=4000 // Keeps the height under 4096 as well.
  canvas.height=Math.round(4000*depth/width)
  const c=canvas.getContext('2d')!
  c.scale(4000/width,4000/width)
  c.translate(-area.left,-area.top)
  paint(c)
  const map=new T.CanvasTexture(canvas)
  map.colorSpace=T.SRGBColorSpace
  map.anisotropy=8
  const ground=new T.Mesh(new T.PlaneGeometry(width,depth),new T.MeshLambertMaterial({map}))
  ground.rotation.order='YXZ'
  ground.rotation.set(-Math.PI/2,-Math.PI/2,0)
  ground.position.set(-(area.top+area.bottom)/2,0,(area.left+area.right)/2)
  ground.receiveShadow=true
  const group=new T.Group()
  group.add(ground,buildHills())
  return group
}
