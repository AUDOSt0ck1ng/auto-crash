import * as T from 'three'
import type {Road} from './road'
import {industrialLoop as map} from '../game/industrialLoop'
import {plateauHeight} from './industrialTerrain'
import {pairOffset} from '../../rulesets/v26/portCourse'

export function previewPoint(road:Road,d:number,offset=0){
  const p=road.sample(d,offset)
  if(road===map.roads.upper)p.x+=pairOffset
  else if(road.lanes.length===2)p.x-=pairOffset
  return p
}

// One batch per paint layer keeps junctions open where multiple roads meet.
// Offsets use the tangent of the sampled centreline to avoid faceted bends.
type Paving={
  roads:Road[],connections:Road[],height:(z:number,x:number)=>number
  point:(road:Road,d:number)=>{x:number,z:number}
  service:(road:Road)=>boolean,wide:(road:Road)=>boolean
  west?:number // Roads that run off the map stop at this z.
}
export function paveRoads(world:T.Group,{roads,connections,height,point,service,wide,west=-Infinity}:Paving){
  const points:number[]=[],colors:number[]=[],indices:number[]=[]
  function vertex(z:number,x:number,rgb:T.Color){
    points.push(x,height(z,x)+(layer===4?.043:.028),z)
    colors.push(rgb.r,rgb.g,rgb.b)
  }
  function ribbon(road:Road,start:number,end:number,offset:number,width:number,color:number){
    const rgb=new T.Color(color)
    const count=Math.ceil((end-start)*2)
    const across=width>1&&wide(road)?10:1
    for(let i=0;i<=count;i++){
      const d=T.MathUtils.lerp(start,end,i/count)
      const p=point(road,d)
      const a=road.sample(d-.45,0),b=road.sample(d+.45,0)
      const yaw=Math.atan2(b.x-a.x,b.z-a.z)
      const j=points.length/3
      for(let k=0;k<=across;k++){
        const edge=offset+width*(k/across-.5)
        vertex(Math.max(west,p.z-edge*Math.sin(yaw)),p.x+edge*Math.cos(yaw),rgb)
      }
      if(i)for(let k=0;k<across;k++){
        const prev=j+k-across-1
        indices.push(prev,j+k,prev+1,prev+1,j+k,j+k+1)
      }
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
    for(const road of connections)ribbon(road,0,7,0,road.width+extra,color)
    flush(++layer)
  }
  for(const road of roads){
    const pit=service(road)
    for(let start=0;start<road.length;start+=7){
      const end=Math.min(start+3,road.length)
      for(const offset of road.width<15?[0]:[-3.2,0,3.2]){
        ribbon(road,start,end,offset,pit?1:.23,pit?0x46efc8:offset?0xe2e4df:0xffca50)
      }
    }
  }
  flush(++layer)
}

export function buildRaceSurface(world:T.Group,connections:Road[],links:Road[]){
  paveRoads(world,{connections,height:plateauHeight,point:previewPoint,
    roads:[...links,...Object.values(map.closed),...Object.values(map.roads)].filter(road=>road!==map.roads.bridge),
    service:road=>road===map.roads.pit||road===map.closed.serviceB,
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
