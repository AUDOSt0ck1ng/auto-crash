import {yardHeight,freightY} from './industrialYards'
import * as T from 'three'
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import {section} from '../../game/cityRoad'
import {buildApproach,paintApproach,quayKerb} from './portApproach'
import {frame,type Line} from './industrialSurface'
import {boxTruck,containerTruck,freightTrain} from './freight'
import {buildBuoys,paintHarbourQuay} from './sharedEdge'
import {blockBatch,buildFeeder,cargoShip,stackContainers,type Place} from './feeder'

export const quayRoad=section([352,-125],[
  [[260,-125],[160,-125],[81,-125]],
  [[72.16,-125],[65,-132.16],[65,-141]],
  [[65,-164],[65,-188],[65,-211]],
  [[65,-221],[73,-229],[83,-229]],
  [[150,-229],[225,-229],[295,-229]]
],8)

// Amidships of the moored feeder.
export const feederBerth={z:290,x:-202.8}

export const parkingEntry=section([85,-freightY],[[[85,-84],[85,-86],[85,-88]]],8)

function paintParking(c:CanvasRenderingContext2D){
  c.save()
  c.fillStyle='#647582'
  c.beginPath()
  c.roundRect(57,88,121,29,2)
  c.fill()
  c.fillStyle='#315e87'
  c.fillRect(59,99,7,7)
  c.fillStyle='white'
  c.font='bold 6px sans-serif'
  c.textAlign='center'
  c.fillText('P',62.5,104.6)
  c.restore()
}

export function paintHarbor(c:CanvasRenderingContext2D){
  paintParking(c)
  c.save()
  c.fillStyle='#277e95'
  c.fillRect(105,161,470,55)
  c.fillRect(373,141,202,83)
  paintHarbourQuay(c)
  c.fillStyle='#277e95'
  c.fillRect(560,232,15,56)
  c.fillStyle='#42a3ad'
  for(let i=0;i<164;i++)c.fillRect(108+i*53%459,164+i*29%49,2+i%7,.48)
  c.restore()
  paintApproach(c)
}

// Parking bays and the container plots. The strip by the south quay stops at the kerb of the quay road.
export const harborLines=():Line[]=>[
  // Two opposing rows share a nine-metre aisle. Leave the north entrance open.
  ...[[60,89,4],[90,89,17],[60,107,23]].flatMap(([start,y,count])=>{
    const back=y===89?y:y+9
    return [[start,back,start+count*5,back,.3,0xf7ebc6] as Line,
      ...Array.from({length:count+1},(_,i):Line=>[start+i*5,y,start+i*5,y+9,.3,0xf7ebc6])]
  }),
  ...[[105,143,259,14],[81,133,16,86],[250,237,103,12],[111,219,52,3.2]].flatMap(([z,y,w,h])=>[
    ...frame(z,y,w,h,.35,0xf5d38d),
    ...Array.from({length:Math.ceil(w/13)-1},(_,i):Line=>[z+13*(i+1),y,z+13*(i+1),y+h,.35,0xf5d38d])
  ]),
  ...[189,237,285].flatMap(z=>frame(z,47,43,25,.45,0xefcf83))
]

export function buildHarbor(world:T.Group,place:Place){
  const navy=0x243d54,steel=0x435869,white=0xf6f4df,yellow=0xffac18,red=0xc74432
  let floor=yardHeight
  const {parts,block}=blockBatch(()=>floor)
  function girder(z:number,x:number,y:number,u:number,v:number,size:number,color=yellow){
    block(color,z,(y+v)/2,(x+u)/2,size,size,Math.hypot(u-x,v-y),Math.atan2(v-y,u-x))
  }
  function stack(z:number,x:number,count:number,base=0,size=11){
    stackContainers(place,z,x,count,base+floor,size)
  }
  for(let i=0;i<20;i++){
    if(i%5!==4)stack(112+i*13,-147,1+i%3)
    if(i%4!==2)stack(112+i*13,-153,1+(i*7)%2)
  }
  for(let i=0;i<8;i++){
    stack(256+i*13,-241,1+i%3)
    stack(256+i*13,-247,1+i%2)
    if(i<6)stack(113+i*13,-220,1+i%2)
  }
  for(let i=0;i<6;i++)stack(87,-138-i*14,1+i%3)
  for(const x of [-160,-217]){
    block(steel,239,.4,x,268,.8,2)
    for(let i=0;i<67;i++){
      block(i%2?yellow:navy,107+i*4,.87,x,4,.16,1.7)
      if(i%4===0)block(navy,107+i*4,1.1,x,1.5,2.2,2.8)
    }
  }
  block(steel,104,.6,-188,2,1.2,57)
  // The feeder lies ready under the eastern crane, with an empty ship waiting for cargo under the other.
  const {vessel,cargo}=buildFeeder(place)
  cargoShip(place,'red',feederBerth.z-71,feederBerth.x)
  // Harbour tugs, and buoys along the way to the bridge.
  for(const [name,z,x,yaw] of [['boat-tug-a',131,-168,.2],['boat-tug-b',150,-166,-.1],['boat-tug-a',352,-166,Math.PI+.15]] as const)
    place(name,z,x,13,yaw).position.y=-.8
  buildBuoys(place)
  world.add(vessel)
  // Rail-mounted ship-to-shore gantries.
  for(const x of [-219,-235])block(steel,271,.15,x,76,.3,.6)
  for(const z of [245,282]){
    for(const dz of [-7,7]){
      for(const x of [-219,-235]){
        block(navy,z+dz,1,x,5,1.8,2)
        girder(z+dz,x,1,-227+(x+227)*.65,25,1.6)
      }
      block(yellow,z+dz,25,-211,1.7,2,60)
      block(yellow,z+dz,33,-219,1.4,18,1.4)
      girder(z+dz,-219,41,-182,26,.42,steel)
      girder(z+dz,-219,41,-238,26,.42,steel)
      girder(z+dz,-219,40,-199,26,.36,steel)
    }
    for(const x of [-236,-219,-181])block(yellow,z,25,x,15,2,1.8)
    block(yellow,z,41,-219,15,1.6,1.6)
    block(white,z,28,-234,11,4,8)
    block(navy,z,27,-234,11.2,1.5,8.1)
    const hook=z===245?-220:-225
    block(steel,z,24,hook,14,2,4)
    for(const dz of [-4,4])block(navy,z+dz,21,hook,.19,6,.19)
    block(yellow,z,18,hook,11,1,4)
    if(z===282)stack(z,hook,1,13,10)
  }
  // The west end is the production side of the terminal.
  for(const x of [-106,-147,-188]){
    place('building-g',35,x,31,Math.PI/2)
    place('chimney-large',19,x,5)
    for(let i=0;i<3;i++)block(white,52,2,x+i*6-5,2,4,4)
  }
  for(const z of [211,244,277,310,343]){
    place('building-d',z,-106,19,Math.PI/2)
    if(z===211||z===310)place('chimney-large',z+12,-108,4)
  }
  // Traffic keeps right on the quay road.
  const road=yardHeight+.13
  containerTruck(place,164,-127,0,road,'a')
  containerTruck(place,310,-127,0,road,'c')
  boxTruck(place,126,-127,0,road)
  containerTruck(place,232,-123,Math.PI,road)
  containerTruck(place,342,-123,Math.PI,road,'b')
  const siding=freightTrain(place,yardHeight)
  // Buffer stops close both ends of the siding.
  for(const z of [siding.from,siding.end]){
    block(navy,z,.7,siding.x,1,1.4,3.6)
    block(yellow,z,1.7,siding.x,1.4,.7,4.2)
  }
  // Storage groups share a pipe rack on the inland side of the service lane.
  for(const z of [200,221,248,269,296,317]){
    place('detail-tank-large',z,-59,18)
    block(steel,z,1.5,-71,1,3,1)
    block(red,z,3,-68,1,1,7)
  }
  block(red,259,3,-71,120,1,1)
  block(steel,259,2,-72,120,1,1)
  place('building-g',342,-59,20,Math.PI/2)
  buildApproach(block,place)
  floor=0
  // The quay on both sides of the bridge.
  for(const [z0,y0,z1,y1] of [[373,161,373,141],[373,141,575,141],[373,216,373,224],[373,224,575,224]])
    quayKerb(block,z0,y0,z1,y1)
  const mesh=new T.Mesh(mergeGeometries(parts),new T.MeshLambertMaterial({vertexColors:true}))
  mesh.castShadow=mesh.receiveShadow=true
  world.add(mesh)
  return {vessel,cargo,structures:mesh}
}
