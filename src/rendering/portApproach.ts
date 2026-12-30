import {section} from '../game/cityRoad'
import {boxTruck,containerTruck} from './freight'
import {stackContainers,type blockBatch,type Place} from './feeder'
import {approachYards,yardHeight,yardLevel,dockLane,dockWidth,freightY} from './industrialYards'

// District A's side of the A–C bridge. District C shows the same yards, so both build them here.
type Block=ReturnType<typeof blockBatch>['block']
const navy=0x243d54,steel=0x435869,white=0xf6f4df,yellow=0xffac18,red=0xc74432

const bays=Array.from({length:5},(_,i)=>34+i*14)
export const dockAccess=section([dockLane,-5],[
  [[dockLane,-30],[dockLane,-70],[dockLane,-111]]
],dockWidth)
// One open court where trucks turn in from the lane and back up to any bay.
export const truckCourt=section([dockLane,-62],[[[518,-62],[529,-62],[540,-62]]],66)
// Ordinary streets: one through the tank farm, one linking it to the terminal.
export const freightRoads=[
  section([-38,-freightY],[
    [[80,-freightY],[220,-freightY],[352,-freightY]],
    [[363,-freightY],[372,-90],[372,-101]],
    [[372,-102],[372,-104],[372,-105]],
    [[372,-116],[363,-125],[352,-125]]
  ],8),
  section([187,-freightY],[[[187,-95],[187,-110],[187,-125]]],8)
]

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

export function paintApproach(c:CanvasRenderingContext2D){
  // Bridge approach: fuel depot on the inside, freight shed on the outside.
  // Only the raised yards are paved. The ground below them stays grass.
  c.save()
  c.beginPath()
  for(const outline of approachYards){
    outline.forEach(([z,y],i)=>{if(i)c.lineTo(z,y);else c.moveTo(z,y)})
    c.closePath()
  }
  c.clip()
  c.fillStyle='#829194'
  c.fillRect(467,9,108,132)
  c.fillStyle='#697981'
  c.fillRect(392,66,43,47)
  c.strokeStyle='#efdb99'
  c.strokeRect(393,67,41,45)
  c.fillStyle='#fece54'
  c.font='bold 6px sans-serif'
  c.fillText('FUEL  03',393,64)
  paintTruckParking(c)
  c.restore()
}

// Bay lines go on top of the paved court.
export function paintBays(c:CanvasRenderingContext2D){
  c.save()
  c.strokeStyle='#f2cd70'
  c.lineWidth=.4
  c.beginPath()
  for(const y of bays)for(const edge of [y-5,y+5]){
    c.moveTo(523,edge)
    c.lineTo(540,edge)
  }
  c.stroke()
  c.restore()
}

// One plot of the factory row north of the main road.
export const types='adgjmps'
export function factoryPlot(place:Place,side:number,i:number){
  const z=8+i*38,row=z>140&&z<381?124:side===1&&z>380?76:52
  place('building-'+types[(i*3+side+1)%7],z,side*row,32,side*Math.PI/2)
  if(i%3===0)place('chimney-large',z+8,side*(row+(side<0?19:23)),5)
  // Trees stand in front of the gap to the next plot, not of the factory's door.
  for(let j=0;j<3;j++)place('treeLarge',z+13+j*6,side*(row-21),4+j%3)
}

// Black and yellow kerb blocks along a quay. They sit on the yard where one meets the water.
export function quayKerb(block:Block,z0:number,y0:number,z1:number,y1:number,until=Infinity){
  const length=Math.hypot(z1-z0,y1-y0),n=Math.max(1,Math.round(length/4)),yaw=Math.atan2(-(y1-y0),z1-z0)
  for(let k=0;k<n;k++){
    const t=(k+.5)/n,z=z0+(z1-z0)*t,y=y0+(y1-y0)*t
    if(z>until)continue
    const base=Math.max(...[-1,1].flatMap(d=>[yardLevel(z+d,-y),yardLevel(z,-y+d)]))
    block((Math.round(z/4)+Math.round(y/4))%2?yellow:navy,z,base+.45,-y,length/n+.2,.9,1.5,0,yaw)
  }
}

// Heights are above the yard. The barrier follows the outside of the bend and stops short of C's link.
export function buildApproach(block:Block,place:Place){
  const stack=(z:number,x:number,count:number,base:number,size:number)=>stackContainers(place,z,x,count,base+yardHeight,size)
  for(const {y,centres} of truckRows){
    centres.forEach((z,i)=>{
      const yaw=y<122?Math.PI:0
      if(i%2===0)containerTruck(place,z,-y,yaw,yardHeight,i===2?undefined:y<122?'a':'c')
      else if(i===1)boxTruck(place,z,-y,yaw,yardHeight)
    })
  }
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
      if(i===1)containerTruck(place,533.5,x,Math.PI,yardHeight,'b')
      else boxTruck(place,533.5,x,Math.PI,yardHeight)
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
  for(let i=0;i<13;i++){
    const angle=(i-6)*.11
    const z=442+52*Math.cos(angle),x=-50+52*Math.sin(angle)
    if(x<=-50)block(i%2?navy:yellow,z,1-yardHeight,x,1.2,2,5.74,0,angle)
  }
}
