import {yardHeight,dockLane,dockWidth,freightY} from './industrialYards'
import * as T from 'three'
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import {section} from '../game/cityRoad'

const bays=Array.from({length:5},(_,i)=>34+i*14)
export const dockAccess=section([dockLane,-5],[
  [[dockLane,-30],[dockLane,-70],[dockLane,-111]]
],dockWidth)
export const loadingLanes=bays.map(y=>
  section([dockLane,-y+6],[[[dockLane+3,-y],[516,-y],[522,-y]]],4.5))
export const quayRoad=section([352,-125],[
  [[260,-125],[160,-125],[81,-125]],
  [[72.16,-125],[65,-132.16],[65,-141]],
  [[65,-164],[65,-188],[65,-211]],
  [[65,-221],[73,-229],[83,-229]],
  [[150,-229],[225,-229],[295,-229]]
],8)

export const parkingEntry=section([85,-freightY],[[[85,-84],[85,-86],[85,-88]]],8)

function paintParking(c:CanvasRenderingContext2D){
  c.save()
  c.fillStyle='#647582'
  c.beginPath()
  c.roundRect(57,88,121,29,2)
  c.fill()
  // Two opposing rows share a nine-metre aisle. Leave the north entrance open.
  c.strokeStyle='#f7ebc6'
  c.lineWidth=.32
  for(const [start,y,count] of [[60,89,4],[90,89,17],[60,107,23]]){
    c.beginPath()
    const back=y===89?y:y+9
    c.moveTo(start,back)
    c.lineTo(start+count*5,back)
    for(let i=0;i<=count;i++){
      c.moveTo(start+i*5,y)
      c.lineTo(start+i*5,y+9)
    }
    c.stroke()
  }
  c.fillStyle='#315e87'
  c.fillRect(59,99,7,7)
  c.fillStyle='white'
  c.font='bold 6px sans-serif'
  c.textAlign='center'
  c.fillText('P',62.5,104.6)
  c.restore()
}

// Parallel truck stalls leave the centre aisle clear of the quay lights.
const truckRows=[
  {y:114,centres:[530,550]},
  {y:130,centres:[482,502,522,542,562]}
]
function paintTruckParking(c:CanvasRenderingContext2D){
  c.save()
  c.fillStyle='#647582'
  c.beginPath()
  c.roundRect(470,111,103,23,2)
  c.fill()
  c.strokeStyle='#f7ebc6'
  c.lineWidth=.35
  for(const {y,centres} of truckRows){
    for(const z of centres)c.strokeRect(z-10,y-3,20,6)
  }
  c.fillStyle='#315e87'
  c.fillRect(477,112,7,7)
  c.fillStyle='white'
  c.font='bold 6px sans-serif'
  c.fillText('P',478.5,117.5)
  c.restore()
}

export function paintHarbor(c:CanvasRenderingContext2D){
  paintParking(c)
  c.save()
  c.fillStyle='#277e95'
  c.fillRect(105,161,470,55)
  c.fillRect(373,141,202,83)
  c.fillStyle='#42a3ad'
  for(let i=0;i<164;i++)c.fillRect(108+i*53%459,164+i*29%49,2+i%7,.48)
  c.strokeStyle='#f5d38d'
  c.lineWidth=.35
  for(const [z,x,w,h] of [[105,143,259,14],[81,133,16,86],[250,237,103,12],[111,219,52,6]]){
    c.strokeRect(z,x,w,h)
    for(let i=13;i<w;i+=13)c.strokeRect(z+i,x,.1,h)
  }
  c.fillStyle='#efc76b'
  c.font='bold 5px sans-serif'
  c.fillText('TERMINAL   01',108,138)
  c.fillText('YARD   02',266,138)
  c.restore()
  // Bridge approach: fuel depot on the inside, freight shed on the outside.
  c.save()
  c.fillStyle='#829194'
  c.fillRect(467,99,108,42)
  c.fillRect(493,46,82,53)
  c.fillRect(493,11,82,67)
  c.strokeStyle='#f2cd70'
  c.lineWidth=.55
  c.fillStyle='#697981'
  c.fillRect(392,66,43,47)
  c.fillRect(521,20,52,87)
  c.strokeStyle='#efdb99'
  c.strokeRect(393,67,41,45)
  for(const y of bays)c.strokeRect(522,y-5,18,10)
  c.fillStyle='#fece54'
  c.font='bold 6px sans-serif'
  c.fillText('FUEL  03',393,64)
  c.fillText('DOCK  04',539,109)
  paintTruckParking(c)
  c.restore()
}

type Place=(name:string,z:number,x:number,size:number,yaw?:number)=>T.Group
export function buildHarbor(world:T.Group,place:Place){
  const navy=0x243d54,steel=0x435869,white=0xf6f4df,yellow=0xffac18,red=0xc74432
  const parts:T.BufferGeometry[]=[]
  const vessel=new T.Group()
  const cargo:T.Group[]=[]
  world.add(vessel)
  let floor=yardHeight
  // Batch the fixed structures into a single mesh.
  function block(color:number,z:number,y:number,x:number,l:number,h:number,w:number,angle=0,yaw=0){
    const g=new T.BoxGeometry(w,h,l)
    g.rotateZ(angle).rotateY(yaw).translate(x,y+floor,z)
    const data=new Float32Array(3*g.attributes.position.count)
    const rgb=new T.Color(color)
    for(let i=0;i<data.length;i+=3)rgb.toArray(data,i)
    g.setAttribute('color',new T.BufferAttribute(data,3))
    parts.push(g)
  }
  function girder(z:number,x:number,y:number,u:number,v:number,size:number,color=yellow){
    block(color,z,(y+v)/2,(x+u)/2,size,size,Math.hypot(u-x,v-y),Math.atan2(v-y,u-x))
  }
  // The GLB hulls have different origins. Stack using their actual bounds.
  function stack(z:number,x:number,count:number,base=0,size=11){
    base+=floor
    for(let i=0;i<count;i++){
      const id=Math.abs(Math.round(z*7+x*3)+i*2)%3
      const model=place('shipping-container-'+['a','b','c'][id],z,x,size)
      if(floor===0)cargo.push(model)
      model.position.y=base
      base=new T.Box3().setFromObject(model).max.y
    }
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
  // Container feeder moored alongside the south quay.
  floor=0
  const hullStart=parts.length
  const ship=-202
  block(red,230,1,ship,112,2,21)
  block(navy,230,3.4,ship,112,2.8,21)
  block(steel,230,4.9,ship,112,.4,20)
  for(let i=0;i<9;i++){
    block(red,287+i*2,1,ship,2,2,20-i*2)
    block(navy,287+i*2,3.4,ship,2,2.8,20-i*2)
  }
  for(let i=0;i<7;i++)for(let j=0;j<4;j++)
    stack(203+i*12,ship-7.5+j*5,1+(i+j)%2,5.1,10.8)
  block(white,189,10,ship,11,10,15)
  block(navy,189,15,ship,13,2,19)
  block(white,189,16.4,ship,13.5,.8,20)
  block(red,180,11,ship,4,12,5)
  block(navy,180,17,ship,4,2,5)
  block(white,189,20,ship,.5,8,.5)
  block(white,189,22,ship,.5,.5,6)
  floor=yardHeight
  const hull=new T.Mesh(mergeGeometries(parts.splice(hullStart)),new T.MeshLambertMaterial({vertexColors:true}))
  hull.castShadow=hull.receiveShadow=true
  vessel.add(hull)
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
  floor=yardHeight+.13
  function truck(z:number,x:number,direction=1){
    block(navy,z,1,x,10,2,4)
    block(white,z+5*direction,2,x,3.5,4,3.8)
    block(0x315472,z+5*direction,2.8,x,3.6,1.2,3.9)
    block(z%3?red:yellow,z-2*direction,3,x,9,3.4,3.8)
    for(const wheel of [-4,0,5])block(navy,z+wheel*direction,.8,x,1.6,1.6,4.4)
  }
  for(const z of [126,164,310,342])truck(z,-125)
  floor=yardHeight
  for(const {y,centres} of truckRows){
    centres.forEach((z,i)=>{if(i%2===0)truck(z,-y,y<122?-1:1)})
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
  // Raised service pipes and containment wall around the tank farm.
  for(const z of [403,424])for(const x of [-78,-100]){
    place('detail-tank-large',z,x,16)
    block(yellow,z,1.8,x+8,2,2.7,1)
  }
  for(const z of [392,435])block(white,z,1,-89,1,2,47)
  for(const x of [-66,-112])block(white,413.5,1,x,43,2,1)
  for(const x of [-88,-90]){
    block(x===-88?red:steel,408,3,x,54,.85,.85)
    for(const z of [382,392,403,424])block(steel,z,1.5,x,.7,3,.7)
  }
  // Loading bays face the truck lane, separate from the race entrance.
  block(steel,556,7,-61,30,14,79)
  block(white,556,14,-61,33,1.4,81)
  for(const z of [548,555,562])block(0x65909b,z,14.8,-61,3,.4,68)
  for(const [i,y] of bays.entries()){
    const x=-y
    block(navy,540,4,x,2,8,9)
    block(yellow,539,8,x,4,.8,10)
    if(i===1||i===3){
      stack(532,x,1,1,12)
      block(navy,532,.6,x,13,1.2,4.3)
      block(white,524,2,x,4,4,4.5)
      block(steel,524,2.9,x,4.1,1.3,4.6)
    }
  }
  for(let i=0;i<4;i++)stack(476+i*8,-106,1+i%2,0,7)
  for(const z of [470,490,535,555]){
    block(navy,z,1,-139,16,2,1.5)
    place('lightPostModern',z,-134,3,Math.PI/2)
  }
  for(const [z,x,h] of [[385,-56,4],[396,-54,5],[411,-56,4],[421,-52,5],[440,-55,4],[448,-62,6],[451,-52,4]]){
    place('treeLarge',z,x,h)
  }
  floor=0
  for(let i=0;i<13;i++){
    const angle=(i-6)*.11
    const z=442+52*Math.cos(angle),x=-50+52*Math.sin(angle)
    block(i%2?navy:yellow,z,1,x,1.2,2,5.74,0,angle)
  }
  const mesh=new T.Mesh(mergeGeometries(parts),new T.MeshLambertMaterial({vertexColors:true}))
  mesh.castShadow=mesh.receiveShadow=true
  world.add(mesh)
  return {vessel,cargo,structures:mesh}
}
