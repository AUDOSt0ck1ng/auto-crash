import type {blockBatch,Place} from './feeder'
import type {signBoards} from './signBoards'
import {quayKerb} from './portApproach'
import {north,south,type createTown} from './town'

// District C's scenery that reaches into the edges of districts A and B. All of them build it here.
// until is the z where the other map ends.
type Block=ReturnType<typeof blockBatch>['block']
type Town=ReturnType<typeof createTown>
type Sized=(name:string,z:number,y:number,size:number,yaw:number)=>unknown
const navy=0x243d54,steel=0x435869

// The shops beside C's start line, and the lane behind them.
export function startBlock({lot,terrace,yardLane}:Pick<Town,'lot'|'terrace'|'yardLane'>,until=Infinity){
  yardLane(545.8,Math.min(637,until),-44)
  lot(545,-78,Math.min(641,until),-19)
  terrace(547,639,-22,south,['e','a','g','k'],true,false,until)
  terrace(547,639,-52,south,['j','h','l','c'],false,false,until)
}
// Service bays outside C's pit lane.
export function pitBays({lot}:Pick<Town,'lot'>,sized:Sized,y:number,until=Infinity){
  lot(550,368,Math.min(640,until),402,.4,0x949da6)
  for(const z of [565,578,591])if(z<until)sized('pitsGarage',z,y,12,north)
}
export function buildBuoys(place:Place){
  for(const z of [392,425,482,530])for(const x of [-153,-213])place('buoy',z,x,2.6).position.y=-.6
}
// The kit's small working boats: name and length in the model's own units. Blue, red, green and yellow.
const fleet=[['boat-fishing-small',3.87],['boat-tug-a',3.47],['boat-tug-b',2.87],['boat-tug-c',2.87]] as const
export function fishingBoat(place:Place,i:number,z:number,y:number,yaw:number,scale=2.7){
  const [name,length]=fleet[i%fleet.length]
  place(name,z,-y,length*scale,yaw).position.y=-.2*scale
}
// Floating pontoons and nets drying on the quay.
export function fishingHarbour(block:Block,place:Place,until=Infinity){
  for(const [n,z] of [580,612,644,674].entries()){
    const length=n===3?22:32
    if(z<until){
      block(0x9a7450,z,.8,-288+length/2,3,.5,length)
      for(let y=290-length;y<288;y+=9)block(navy,z+1.7,1.6,-y,.4,3.2,.4)
    }
    for(let i=0;i<(n===3?2:3);i++)for(const side of [-1,1]){
      if((n+i+side)%5===0||z+side*8>until)continue
      fishingBoat(place,n+i+(side>0?1:0),z+side*8,282-i*9,side<0?0:Math.PI)
    }
  }
  for(let i=0;i<8;i++){
    const z=562+i*7
    if(z+2.6>until)break
    for(const dz of [-2.6,2.6])block(0x8a6644,z+dz,1.5,-294,.2,3,.2)
    block([0x2f9e79,0x3a74c4,0xe07b4a][i%3],z,1.7,-294,5.2,2,.1)
  }
}
export function harbourKerbs(block:Block,until:number){
  quayKerb(block,690,288,560,288,until)
  quayKerb(block,560,288,560,232)
  quayKerb(block,560,232,652,232,until)
}
export function paintHarbourQuay(c:CanvasRenderingContext2D){
  c.fillStyle='#c9c0ab'
  c.fillRect(552,288,144,12)
  c.fillRect(552,224,8,70)
  c.fillRect(560,224,92,8)
}
// Ferry stop where the freight road meets the quay.
export function ferryStop(block:Block,boards:ReturnType<typeof signBoards>){
  for(const z of [902,912])block(steel,z,1.7,-126,.3,3.4,.3)
  block(0x3d83a8,907,3.5,-125.8,12.4,.3,3.2)
  block(0x8a6644,907,.8,-126.4,8,.3,1)
  boards.sign('渡輪碼頭','#1f5f8a',-124,4.4,907,1.5,north)
}
export function seaBoats(place:Place){
  fishingBoat(place,0,905,-88,.5)
  fishingBoat(place,1,985,-118,2.7)
}
// The harbour park with its winding path, and the promenade beside the basin.
export function paintPark(c:CanvasRenderingContext2D){
  c.fillStyle='#7fae6c'
  c.fillRect(696,258,236,28)
  c.strokeStyle='#dccfa9'
  c.lineWidth=3
  c.beginPath()
  c.moveTo(700,271)
  for(let z=720;z<=930;z+=30)c.quadraticCurveTo(z-15,z%60?265:277,z,271)
  c.stroke()
}
export const picnics=Array.from({length:9},(_,i)=>[712+i*26,266,'commercial/detail-parasol-'+'ab'[i%2]] as const)
