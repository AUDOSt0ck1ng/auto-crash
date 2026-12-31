import * as T from 'three'
import {eastBlocks} from '../../game/nightMarket'
import type {blockBatch,Place} from './feeder'
import {townTruck} from './freight'
import type {signBoards} from './signBoards'
import {east,north,south,type createTown} from './town'

// The town around the B–C viaduct, which districts B and C both show: the basin's east quay, the truck park
// under the deck, the city blocks and the warehouses on the freight road.
const navy=0x243d54,steel=0x435869,white=0xf6f4df,yellow=0xffac18

export function paintEastTown(c:CanvasRenderingContext2D){
  c.fillStyle='#c9c0ab'
  c.fillRect(935,150,6,84)
  c.beginPath()
  c.arc(907,156,31,-Math.PI/2,0)
  c.lineWidth=6
  c.strokeStyle='#c9c0ab'
  c.stroke()
  c.fillStyle='#8b949a'
  c.fillRect(950,140,20,88)
  c.fillStyle='#e2d3a4'
  c.beginPath()
  c.moveTo(1085,-60)
  c.quadraticCurveTo(960,-24,840,-34)
  c.lineTo(846,-26)
  c.quadraticCurveTo(960,-14,1085,-46)
  c.fill()
}

type Block=ReturnType<typeof blockBatch>['block']
type Town=ReturnType<typeof createTown>
type Site={
  lot:Town['lot'],terrace:Town['terrace'],yardLane:Town['yardLane'],block:Block,glow:{block:Block}
  boards:ReturnType<typeof signBoards>,solids:T.Box3[]
  pools:[number,number,number,number][] // Lamplight: x, z, radius and height.
  sized:(name:string,z:number,y:number,size:number,yaw?:number)=>T.Group
}
// Groves, as rectangles and tree counts.
export const eastTrees=[
  [850,-22,1080,-14,22],[862,350,975,420,30],[910,425,980,486,18],[985,432,1080,486,30],[985,240,1080,278,12],[1012,130,1080,275,34]
] as const
export function buildEastTown({lot,terrace,yardLane,block,glow,boards,solids,pools,sized}:Site){
  for(const y of [65,281,387])yardLane(985.8,1075,y)
  const place:Place=(name,z,x,size,yaw)=>sized(name,z,-x,size,yaw)
  for(const [i,[z,y,yaw]] of ([[1040,67,east],[1022,279,Math.PI],[1050,389,east]] as const).entries())
    townTruck(place,i,z,-y,yaw,.45)
  lot(...eastBlocks.shops)
  terrace(987,1077,24,north,['l','k','e'])
  terrace(987,1077,106,south,['j','g','i'])
  // Cold store with loading docks, and gear warehouses, on the freight road.
  lot(...eastBlocks.coldStore,.4,0x949da6)
  block(white,1032,6.4,-150,86,12,20)
  block(0x3d83a8,1032,12.7,-150,87,.8,21)
  block(0x3d83a8,1032,8.6,-160.1,86.2,1,.3)
  for(let i=0;i<4;i++)for(const dz of [-1.8,1.8])block(steel,1000+i*20,13.8,-146+dz,5,1.8,2.6)
  for(let i=0;i<8;i++){
    const z=997+i*10
    block(0x6f8794,z,2.7,-160.1,4.6,4.2,.4)
    block(yellow,z,5.1,-161.2,5.6,.3,2.6,.12)
    for(const dz of [-2.6,2.6])block(navy,z+dz,1.1,-160.6,.5,1.4,.9)
    if(i%3!==1)townTruck(place,i,z,-166.4,south,.4)
    glow.block(0xffe1a0,z,5.9,-160.5,1.2,.4,.4)
    if(i%2===0)pools.push([-166,z+5,13,.4])
  }
  boards.sign('港邊冷凍廠','#1f5f8a',-160.4,10.6,1032,2.6,south)
  lot(...eastBlocks.warehouses,.4,0x949da6)
  for(const [i,[z,kind,name]] of ([[1001,'d','漁具倉庫'],[1032,'g','水產加工'],[1063,'m','漁網行']] as const).entries()){
    const store=sized('building-'+kind,z,214,27,north)
    store.updateMatrixWorld(true)
    const box=new T.Box3().setFromObject(store)
    solids.push(box)
    boards.sign(name,['#14806a','#c9771b','#2b5fa8'][i],box.max.x+.4,6.6,z,2,north)
    for(let k=0;k<7;k++)for(let j=0;j<1+(k+i)%3;j++)
      block([0x5aa9c4,0xe07b4a,0xf0c04a,0x2f9e79][(k+j+i)%4],z-9+k*3,.95+j*1.05,-195.2,2.5,1,1.8)
    pools.push([-196,z,14,.4])
  }
  lot(...eastBlocks.landing)
  terrace(987,1077,316,south,['e','n','a'])
  lot(...eastBlocks.southeast)
  terrace(987,1077,358,north,['i','j','c','g'])
  terrace(987,1077,422,south,['n','l','m'],false)
  // Fish trucks wait under the viaduct, between the piers.
  for(const [i,y] of [148,163,205,222].entries())townTruck(place,i,960.5,-y,i%2?east:Math.PI,0)
  for(const z of [955,965])glow.block(0xffe1a0,z,6.3,-184,2.4,.3,.6)
  pools.push([-184,960,15,0],[-155,945,14,0],[-184,1000,14,0],[-184,1050,14,0])
}
