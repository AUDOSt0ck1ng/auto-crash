import type {Place} from './feeder'

// Trucks, staff cars and the freight train of the port, all from the Kenney kits.
// A yaw of 0 points the nose along +z, and Math.PI along -z.
const truckSize=8.5,bed={middle:-.525,height:.5,length:2.04},truckLength=3.25
export const boxTruck=(place:Place,z:number,x:number,yaw:number,ground:number)=>{
  place('delivery',z,x,truckSize,yaw).position.y=ground
}
// A flatbed with a container on its bed. Bed measurements are in the model's own units.
export function containerTruck(place:Place,z:number,x:number,yaw:number,ground:number,container?:'a'|'b'|'c'){
  const scale=truckSize/truckLength
  place('delivery-flat',z,x,truckSize,yaw).position.y=ground
  if(!container)return
  const along=bed.middle*scale
  place('shipping-container-'+container,z+along*Math.cos(yaw),x+along*Math.sin(yaw),bed.length*scale,yaw)
    .position.y=ground+bed.height*scale
}

// A town's parked trucks: boxes and containers in turn.
export function townTruck(place:Place,i:number,z:number,x:number,yaw:number,ground:number){
  const load=([undefined,'a','b','c'] as const)[i%4]
  if(load)containerTruck(place,z,x,yaw,ground,load)
  else boxTruck(place,z,x,yaw,ground)
}

const staffCars=['sedan','suv','hatchback-sports','van','taxi']
export const staffCar=(place:Place,i:number,z:number,x:number,yaw:number)=>place(staffCars[i%staffCars.length],z,x,4.7,yaw)

// A siding beside the container stacks, with a train being loaded and spare wagons behind it.
const siding={x:-137.6,from:98,sections:17,scale:4}
export function freightTrain(place:Place,ground:number){
  const {x,from,sections,scale}=siding,piece=4*scale,rail=ground+.1*scale
  for(let i=0;i<sections;i++)place('railroad-straight',from+(i+.5)*piece,x,piece).position.y=ground
  const wagon=(name:string,z:number)=>{place('train-'+name,z,x,2.7*scale).position.y=rail}
  const end=from+sections*piece
  place('train-diesel-box-a',end-12,x,2.62*scale).position.y=rail
  const load=['red','blue','green','blue','red','red','green']
  load.forEach((color,i)=>wagon('carriage-container-'+color,end-23.4-i*11.3))
  for(const [i,name] of ['tank-large','tank-large','flatbed','container-blue','flatbed'].entries())wagon('carriage-'+name,from+10+i*11.3)
  return {x,from,end}
}
