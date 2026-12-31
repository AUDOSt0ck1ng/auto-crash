import * as T from 'three'
import type {Road} from './road'
import {nightMarket} from '../../game/nightMarket'
import {industrialLoop as map} from '../../game/industrialLoop'
import {plateauHeight} from './industrialTerrain'
import {yardLevel} from './industrialYards'
import {dockAccess,truckCourt} from './portApproach'
import {parkingEntry} from './harbor'
import {pairOffset} from '../../../rulesets/v26/cityCourse'

export function previewPoint(road:Road,d:number,offset=0){
  const p=road.sample(d,offset)
  if(road===map.roads.upper)p.x+=pairOffset
  else if(road.lanes.length===2)p.x-=pairOffset
  return p
}

// Two paired roads side by side are a little narrower than the full road they leave and rejoin.
// Each widens towards its ends so that the outer kerbs meet the full road's.
const fullWidth=15
function widening(road:Road,d:number){
  if(road.lanes.length!==2)return 0
  return (fullWidth-road.width-2*pairOffset)/2*(1-T.MathUtils.smoothstep(Math.min(d,road.length-d),0,20))
}
// Paving reaches this far past a road's ends, so no kerb shows through the seam with the next road.
const seam=.3

// One batch per paint layer keeps junctions open where multiple roads meet.
// Offsets use the tangent of the sampled centreline to avoid faceted bends.
// Three roads meet around a scrap of verge too small to keep, south of the A–C bridge.
export const forkPatch:[number,number,number][]=[[480.3,-328.2,2]]
// A painted line on the ground from [z, y] to [z, y], with its width and colour. y is -x, as on the plans.
export type Line=[number,number,number,number,number,number]
export function frame(z:number,y:number,w:number,h:number,width:number,color:number):Line[]{
  return [[z,y,z+w,y,width,color],[z,y+h,z+w,y+h,width,color],[z,y,z,y+h,width,color],[z+w,y,z+w,y+h,width,color]]
}
type Paving={
  roads:Road[],connections:Road[],height:(z:number,x:number)=>number
  point:(road:Road,d:number)=>{x:number,z:number}
  service:(road:Road)=>boolean,wide:(road:Road)=>boolean
  closed?:(road:Road)=>boolean // Their lane lines stop where they run onto the race road.
  patches?:[number,number,number][] // Slivers of verge to pave over: z, x and radius.
  west?:number // Roads that run off the map stop at these z.
  east?:number
  unmarked?:Road[] // Roads without a centre line.
  main?:Road[] // Roads paved elsewhere. Lane lines stop where they run onto these.
  lines?:Line[]
}
// Side streets start inside the road they leave, and their corners are rounded into it.
const cornerRadius=4
function mouth(road:Road,mains:{x:number,z:number,half:number}[]){
  const start=road.sample(0,0),near=mains.filter(p=>Math.hypot(p.x-start.x,p.z-start.z)<45)
  // Metres from the paved edge of the nearest through road. Negative on the road itself.
  const beyond=(x:number,z:number)=>near.reduce((least,p)=>Math.min(least,Math.hypot(p.x-x,p.z-z)-p.half),Infinity)
  function at(d:number){
    if(d>=0)return road.sample(d,0)
    return {...start,x:start.x+d*Math.sin(start.yaw),z:start.z+d*Math.cos(start.yaw)}
  }
  let from=0,to=7
  // Reach in until both rounded corners lie on the through road, also where it is met at an angle.
  const reachesIn=(d:number)=>[-1,1].every(side=>{
    const p=at(d),edge=side*(road.width/2+cornerRadius)
    return beyond(p.x+edge*Math.cos(p.yaw),p.z-edge*Math.sin(p.yaw))<-.3
  })
  while(from>-16&&!reachesIn(from))from-=.5
  while(to<14&&beyond(at(to).x,at(to).z)<cornerRadius+1)to+=.5
  // How far the edge on one side swings out to meet the through road's edge. extra is the width of the kerb layer.
  // A point is paved on either road, or in the corner between them where its distances a and b to the two edges
  // satisfy the circle below. It touches both edges at any angle between the roads.
  function flare(d:number,side:number,extra:number){
    const p=at(d),radius=cornerRadius-extra/2
    let a=0
    for(;a<radius;a+=.1){
      const edge=side*((road.width+extra)/2+a+.1)
      const b=beyond(p.x+edge*Math.cos(p.yaw),p.z-edge*Math.sin(p.yaw))-extra/2
      if(b>0&&(b>=radius||(radius-a-.1)**2+(radius-b)**2<radius*radius))break
    }
    return a
  }
  return {from,to,at,flare}
}
export function paveRoads(world:T.Group,{roads,connections,height,point,service,wide,closed=()=>false,patches=[],west=-Infinity,east=Infinity,unmarked=[],lines=[],main=[]}:Paving){
  const points:number[]=[],colors:number[]=[],indices:number[]=[]
  function vertex(z:number,x:number,rgb:T.Color){
    z=T.MathUtils.clamp(z,west,east)
    points.push(x,height(z,x)+(layer===4?.043:.028),z)
    colors.push(rgb.r,rgb.g,rgb.b)
  }
  function ribbon(road:Road,start:number,end:number,offset:number,width:number,color:number){
    const rgb=new T.Color(color)
    const count=Math.ceil((end-start)*2)
    const paving=width>=road.width
    const across=paving&&wide(road)?10:1
    for(let i=0;i<=count;i++){
      const d=T.MathUtils.lerp(start,end,i/count)
      const p=point(road,d)
      const a=road.sample(d-.45,0),b=road.sample(d+.45,0)
      const yaw=Math.atan2(b.x-a.x,b.z-a.z)
      const j=points.length/3
      const past=paving?i===0?-seam:i===count?seam:0:0
      const full=paving?width+2*widening(road,d):width
      for(let k=0;k<=across;k++){
        const edge=offset+full*(k/across-.5)
        vertex(p.z-edge*Math.sin(yaw)+past*Math.cos(yaw),p.x+edge*Math.cos(yaw)+past*Math.sin(yaw),rgb)
      }
      if(i)for(let k=0;k<across;k++){
        const prev=j+k-across-1
        indices.push(prev,j+k,prev+1,prev+1,j+k,j+k+1)
      }
    }
  }
  const mains=roads.filter(road=>!connections.includes(road)).flatMap(road=>Array.from({length:Math.ceil(road.length)+1},(_,i)=>{
    const {x,z}=point(road,Math.min(i,road.length))
    return {x,z,half:road.width/2}
  }))
  const mouths=connections.map(road=>({road,...mouth(road,mains)}))
  function opening({road,from,to,at,flare}:typeof mouths[number],extra:number,color:number){
    const rgb=new T.Color(color),count=Math.ceil((to-from)*5)
    for(let i=0;i<=count;i++){
      const d=T.MathUtils.lerp(from,to,i/count),p=at(d),j=points.length/3
      for(const side of [-1,1]){
        const edge=side*((road.width+extra)/2+flare(d,side,extra))
        vertex(p.z-edge*Math.sin(p.yaw),p.x+edge*Math.cos(p.yaw),rgb)
      }
      if(i)indices.push(j-2,j,j-1,j-1,j,j+1)
    }
  }
  function flush(layer:number){
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(points,3))
    g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
    g.setIndex(indices.slice())
    g.computeVertexNormals()
    const material=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide,
      depthWrite:false,polygonOffset:true,polygonOffsetFactor:-.25,polygonOffsetUnits:-2*layer})
    const mesh=new T.Mesh(g,material)
    mesh.renderOrder=layer
    mesh.receiveShadow=true
    world.add(mesh)
    points.length=colors.length=indices.length=0
  }
  let layer=0
  for(const [extra,color] of [[5,0x778895],[4,0xd3d4c8],[1,0xf9f5db],[0,0x38495b]]){
    for(const road of roads)ribbon(road,0,road.length,0,road.width+extra,color)
    for(const street of mouths)opening(street,extra,color)
    if(!extra)for(const [z,x,r] of patches){
      const rgb=new T.Color(color),centre=points.length/3
      vertex(z,x,rgb)
      for(let i=0;i<=12;i++)vertex(z+r*Math.cos(i*Math.PI/6),x+r*Math.sin(i*Math.PI/6),rgb)
      for(let i=1;i<=12;i++)indices.push(centre,centre+i,centre+i+1)
    }
    flush(++layer)
  }
  const samples=(roads:Road[])=>roads.flatMap(road=>Array.from({length:Math.ceil(road.length)+1},(_,i)=>{
    const {x,z}=point(road,Math.min(i,road.length))
    return {x,z,half:road.width/2}
  }))
  const race=samples(roads.filter(road=>!closed(road))),through=samples(roads.filter(road=>!connections.includes(road)))
  const elsewhere=samples(main)
  // Closed roads give way to the race road, and side streets to every road they leave.
  const givesWay=(road:Road,d:number,offset:number)=>{
    const p=road.sample(d,offset)
    return [...connections.includes(road)?through:race,...elsewhere].some(({x,z,half})=>Math.hypot(x-p.x,z-p.z)<half)
  }
  for(const [z0,y0,z1,y1,width,color] of lines){
    // Half a width longer at both ends, so that corners close.
    const rgb=new T.Color(color),j=points.length/3,k=width/2/Math.hypot(z1-z0,y1-y0),dz=(z1-z0)*k,dy=(y1-y0)*k
    for(const [z,y] of [[z0-dz,y0-dy],[z1+dz,y1+dy]])for(const side of [-1,1])vertex(z-side*dy,-y-side*dz,rgb)
    indices.push(j,j+2,j+1,j+1,j+2,j+3)
  }
  for(const road of roads){
    if(unmarked.includes(road))continue
    const pit=service(road)
    for(let start=0;start<road.length;start+=7){
      const end=Math.min(start+3,road.length)
      for(const offset of road.width<15?[0]:[-3.2,0,3.2]){
        if(closed(road)&&(givesWay(road,start,offset)||givesWay(road,end,offset)))continue
        ribbon(road,start,end,offset,pit?1:.23,pit?0x46efc8:offset||road.lanes.length===2?0xe2e4df:0xffca50)
      }
    }
  }
  flush(++layer)
}

// Streets on the raised yards. Drawn layer by layer with the race roads, so their junctions join up.
export function paveYardRoads(world:T.Group,roads:Road[],rest:Partial<Paving>){
  // A kerb along the very edge of a ramp or yard still belongs to it.
  const reach=[[0,0],[.06,0],[-.06,0],[0,.06],[0,-.06]]
  paveRoads(world,{roads,connections:[],point:(road,d)=>previewPoint(road,d),
    height:(z,x)=>Math.max(plateauHeight(z,x),...reach.map(([a,b])=>yardLevel(z+a,x+b))),
    service:()=>false,wide:()=>false,unmarked:[dockAccess,truckCourt,parkingEntry],closed:()=>true,...rest})
}

export function buildRaceSurface(world:T.Group,connections:Road[],links:Road[]){
  const raced=new Set<Road>(Object.values(map.roads))
  paveRoads(world,{connections,patches:forkPatch,east:575,height:plateauHeight,point:previewPoint,closed:road=>!raced.has(road),
    roads:[...links,...Object.values(map.closed),...Object.values(map.roads)].filter(road=>road!==map.roads.bridge),
    service:road=>road===map.roads.pit||road===map.closed.serviceB||road===nightMarket.roads.pit,
    wide:road=>road===map.roads.turn||road===map.closed.serviceB
  })
  addDecals(world)
}

// Keep small lettering and symbols in a compact atlas rather than stretching
// a whole-map texture under the chase camera. Ten rows fit.
export function decalSheet(height:(z:number,x:number)=>number){
  const canvas=document.createElement('canvas')
  canvas.width=1024
  canvas.height=1024
  const c=canvas.getContext('2d')!
  const positions:number[]=[],uv:number[]=[],indices:number[]=[]
  function patch(row:number,z:number,y:number,w:number,h:number,draw:()=>void){
    c.save()
    c.translate(512,row*96+48)
    c.scale(96/h,96/h)
    draw()
    c.restore()
    const span=w*96/h
    const count=Math.ceil(w)
    for(let i=0;i<=count;i++){
      const t=i/count-.5
      const j=positions.length/3
      for(const side of [-1,1]){
        const x=-y-side*h/2,v=z+w*t
        positions.push(x,height(v,x)+.049,v)
        uv.push(.5+t*span/1024,1-(row*96+48+side*48)/1024)
      }
      if(i)indices.push(j-2,j,j-1,j-1,j,j+1)
    }
  }
  function finish(world:T.Group){
    const tex=new T.CanvasTexture(canvas)
    tex.colorSpace=T.SRGBColorSpace
    tex.anisotropy=8
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(positions,3))
    g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
    g.setIndex(indices)
    const decals=new T.Mesh(g,new T.MeshBasicMaterial({map:tex,transparent:true,side:T.DoubleSide,depthWrite:false}))
    decals.renderOrder=6
    world.add(decals)
  }
  return {c,patch,finish}
}

export function finishLine(c:CanvasRenderingContext2D){
  for(let i=0;i<16;i++)for(let j=0;j<2;j++){
    c.fillStyle=(i+j)%2?'white':'#141a28'
    c.fillRect(j-1,-7.5+i*15/16,1,15/16)
  }
}
export function jumpArrows(c:CanvasRenderingContext2D){
  c.strokeStyle='#ff845a'
  c.lineWidth=1.4
  for(let i=0;i<3;i++){
    const x=-32+i*4
    c.beginPath()
    c.moveTo(x,-2.7)
    c.lineTo(x+3,0)
    c.lineTo(x,2.7)
    c.stroke()
  }
  c.lineWidth=1
  c.beginPath()
  c.arc(29,0,2,0,Math.PI*2)
  c.stroke()
  c.setLineDash([2,2])
  c.beginPath()
  c.moveTo(-21,0)
  c.lineTo(29,0)
  c.stroke()
}

function addDecals(world:T.Group){
  const {c,patch,finish}=decalSheet(plateauHeight)
  c.fillStyle='white'
  c.textAlign='center'
  c.font='bold 6px sans-serif'
  const labels=[
    [90,0,'A   › › ›'],[262,-70-pairOffset,'01  ›'],[210,pairOffset,'02  ›'],
    [122,272,'‹  A'],[363,295,'‹  A'],[538,0,'B  ›'],[540,336,'‹  C'],
    [map.station.z,-map.station.x,'+  PIT']
  ] as const
  labels.forEach(([z,y,label],i)=>patch(i,z,y,30,9,()=>{
    if(i===7)c.rotate(Math.PI)
    c.fillText(label,0,2)
  }))
  patch(8,31,0,2,15,()=>finishLine(c))
  patch(9,258,pairOffset,70,8,()=>jumpArrows(c))
  finish(world)
}
