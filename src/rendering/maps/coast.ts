import * as T from 'three'
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import {bridges,coastLoop as map} from '../../game/coast'
import {pairOffset} from '../../../rulesets/v26/cityCourse'
import {instanceFixtures,loadModels} from './loadModels'
import {area,basin,buildGround,hillHeight,inWater,lighthouse as light,onPlot,parkClear,pathHeight,rocky,southRocks} from './coastGround'
import {buildCoastTown} from './coastTown'
import {boulders,breakwater,lighthouse} from './coastline'
import {rockField} from './rocks'
import {addGreenery,plantTree} from './greenery'
import type {Place} from './feeder'
import {buildEastTown} from './eastTown'
import {blockBatch} from './feeder'
import {lampsAlong} from './industrialLights'
import {decalSheet,finishLine,paveRoads} from './industrialSurface'
import {coneRow,coneSize} from './cones'
import {inStrip,sharedLamps,sharedTrees} from './overlaps'
import {ferryStop,picnics,seaBoats} from './sharedEdge'
import {quayKerb} from './portApproach'
import {signBoards} from './signBoards'
import {addPalettes,createTown,modelName,noise,scatter,treeSpacing} from './town'
import {buildViaduct} from './viaduct'
import type {Road} from './road'

const assets=import.meta.glob<string>('../../../assets/art/{commercial/*.glb,suburban/*.glb,industrial/{building-{d,g,m},shipping-container-*}.glb,car/{delivery,delivery-flat,sedan,suv,hatchback-sports,van,taxi}.glb,roads/construction-cone.glb,racing-kit/{raceCarRed,raceCarOrange,raceCarGreen,raceCarWhite,lightPostModern,pitsGarage}.glb,shop/freezer.glb,watercraft/{boat-fishing-small,boat-tug-*}.glb}',{eager:true,import:'default',query:'?url'})

const {roads,closed}=map
const decks:readonly Road[]=bridges
const allRoads:Road[]=[...Object.values(roads),...Object.values(closed)]
const paved=allRoads.filter(road=>!decks.includes(road))

// The pair is drawn apart so that the lanes stay clear of each other at the fork.
function shift(road:Road){return road===roads.village?-pairOffset:road.lanes.length===2?pairOffset:0}
export function coastPoint(road:Road,d:number,offset=0){
  const p=road.sample(d,offset)
  p.x+=shift(road)
  return p
}
const centres=allRoads.map(road=>({
  half:road.width/2+2.5,
  points:Array.from({length:Math.ceil(road.length/2)+1},(_,i)=>coastPoint(road,2*i))
}))
function offRoad(z:number,y:number,margin:number){
  return centres.every(({half,points})=>points.every(p=>Math.hypot(p.z-z,-p.x-y)>half+margin))
}
const flat=()=>0

export async function buildCoast(scene:T.Scene,mode:'tour'|'race'='tour'){
  const world=new T.Group()
  scene.add(world)
  world.add(buildGround())
  const raced=new Set<Road>(Object.values(roads))
  const {viewpointLane,streetEast,streetLanding,streetSoutheast,guestDrive}=closed
  paveRoads(world,{connections:[viewpointLane,streetEast,streetLanding,streetSoutheast,guestDrive],closed:road=>!raced.has(road),west:area.left,height:flat,point:coastPoint,
    roads:paved,service:road=>road===roads.pit,wide:()=>false})
  paintDecals(world)
  for(const bridge of bridges)buildViaduct(world,bridge)
  const models=await loadModels(assets,modelName),rocks=await rockField()
  await Promise.all([addPalettes(models),addGreenery(models)])
  const fixtures:T.Group[]=[]
  function sized(name:string,z:number,y:number,size:number,yaw=0,height=hillHeight(z,y)){
    const group=new T.Group(),model=models.get(name)!.clone(),bounds=new T.Box3().setFromObject(model)
    const dim=bounds.getSize(new T.Vector3())
    model.position.sub(bounds.getCenter(new T.Vector3()))
    model.position.y=-bounds.min.y
    group.add(model)
    group.scale.setScalar(size/Math.max(dim.x,dim.z))
    group.position.set(-y,height,z)
    group.rotation.y=yaw
    world.add(group)
    fixtures.push(group)
    return group
  }
  const {parts,block}=blockBatch(),glow=blockBatch(),boards=signBoards()
  const floors:[number,number,number,number,number][]=[],solids:T.Box3[]=[],pools:[number,number,number,number][]=[]
  const floorAt=(z:number,y:number)=>floors.reduce((h,[a,b,c,d,top])=>z>=a&&z<=c&&y>=b&&y<=d?Math.max(h,top):h,hillHeight(z,y))
  function extent(name:string){return new T.Box3().setFromObject(models.get(name)!).getSize(new T.Vector3())}
  const put=(name:string,z:number,y:number,scale:number,yaw:number)=>{
    const {x,z:deep}=extent(name)
    return sized(name,z,y,scale*Math.max(x,deep),yaw,floorAt(z,y))
  }
  // District C names twenty shops before it reaches this side of the viaduct.
  const {lot,terrace,yardLane}=createTown({extent,put,block,boards,floors,solids,floorAt,shops:20})
  buildEastTown({lot,terrace,yardLane,block,glow,boards,solids,pools,sized:(name,z,y,size,yaw)=>sized(name,z,y,size,yaw,floorAt(z,y))})
  buildCoastTown({lot,terrace,extent,block,parts,glow,boards,solids,offRoad,sized:(name,z,y,size,yaw)=>sized(name,z,y,size,yaw,floorAt(z,y)),rock:rocks.rock})
  // The basin's east quay, as in district C.
  basin.slice(1).forEach(([c,d],i)=>{
    const [a,b]=basin[i]
    if(Math.min(a,c)>=area.left&&Math.hypot(c-a,d-b)>.01)quayKerb(block,a,b,c,d)
  })

  // Stone steps climb the knoll, with a timber handrail on the downhill side.
  const path=map.lighthousePath,stones=[0xc9c2ae,0xb8b09b,0xd6cfbb]
  for(let i=0;i*.9<path.length;i++){
    const d=i*.9,{x,z,yaw}=path.sample(d),up=pathHeight(d)
    block(stones[i%3],z,up-.3,x,1,.8,path.width,0,yaw)
    if(i%3)continue
    const post=path.sample(d,-1.35)
    block(0x8a6644,post.z,up+.55,post.x,.18,1.3,.18)
    const next=path.sample(Math.min(d+2.7,path.length),-1.35),rise=pathHeight(d+2.7)-up
    const rail=new T.Vector3(next.x-post.x,rise,next.z-post.z)
    // A run of short blocks keeps the rail on the slope.
    for(let k=0;k<4;k++)block(0x9a7450,post.z+rail.z*(k+.5)/4,up+1.1+rail.y*(k+.5)/4,post.x+rail.x*(k+.5)/4,rail.length()/4+.06,.14,.14,0,Math.atan2(rail.x,rail.z))
  }
  // Kerbs line the harbour quay. The open coast is loose rock, larger under the cliff.
  rocky.slice(1).forEach(([c,d],i)=>{
    const [a,b]=rocky[i]
    if(Math.hypot(c-a,d-b)<.01||Math.min(a,c)<area.left+2)return
    if(Math.min(a,c)>=1272&&Math.max(a,c)<=1376)quayKerb(block,a,b,c,d)
    // The viaduct's abutments stand among the rocks. Keep those off the road.
    else if(offRoad((a+c)/2,(b+d)/2,2))boulders(rocks.rock,a,b,c,d,a>1480&&b>100&&b<230?1.7:1.15)
  })
  southRocks.slice(1).forEach(([c,d],i)=>{
    const [a,b]=southRocks[i]
    if(Math.min(a,c)>=area.left+2&&Math.hypot(c-a,d-b)>.01)boulders(rocks.rock,a,b,c,d)
  })
  // Rocks awash off the headland and between the piers.
  for(const [i,[z,y]] of [[1410,-108],[1428,-124],[1452,-146],[1522,-146],[1551,-120],[1554,-84],[1546,-20],[1549,24],
    [1544,96],[1503,140],[1500,165],[1503,190],[1533,150],[1537,184],[1552,232],[1551,264],[1212,-94],[1160,-90]].entries()){
    const s=2.5+3.5*noise(i+40)
    rocks.rock(z,s*.18,-y,s*1.9,s*1.1)
    rocks.rock(z+s,s*.08,-y+s*.7,s,s*.7)
  }
  for(const [z0,y0,z1,y1] of [[1274,-90,1274,-122],[1274,-122,1306,-132],[1374,-90,1374,-122],[1374,-122,1338,-132]] as const)
    breakwater(block,rocks.rock,z0,y0,z1,y1)
  lighthouse(world,glow.block,1307,-132,0xe5402e,2.4,.45)
  lighthouse(world,glow.block,1337,-132,0x27a36f,2.4,.45)
  lighthouse(world,glow.block,light.z,light.y,0xe5402e,light.top,1.5)
  // A paved court around the tower, with a railing.
  const court=new T.Mesh(new T.CylinderGeometry(10.5,11,1,32),new T.MeshLambertMaterial({color:0xd3d0c4}))
  court.position.set(-light.y,light.top-.46,light.z)
  court.receiveShadow=true
  world.add(court)
  for(let i=0;i<24;i++){
    // The gap faces the footpath.
    const turn=i*Math.PI/12,z=light.z+10*Math.cos(turn),y=light.y+10*Math.sin(turn)
    if(Math.hypot(z-1492,y+110)<3.5)continue
    block(0xf6f4df,z,light.top+.6,-y,.3,1.2,.3)
    block(0xf6f4df,z,light.top+1.1,-y,2.7,.18,.18,0,Math.PI/2-turn)
  }

  const apart=treeSpacing(),place:Place=(name,z,x,size,yaw)=>sized(name,z,-x,size,yaw)
  // What district C also shows of this edge comes first.
  for(const [z,y,size] of sharedTrees('bc'))if(apart(z,y,size))plantTree(place,z,-y,size)
  apart(1220,-40,1) // A street lamp stands here.
  const tree=(z:number,y:number,size:number)=>{
    if(inStrip('bc',z)||z<area.left+2||z>940&&z<974&&y>105&&y<260||floors.some(([a,b,c,d])=>z>a-2&&z<c+2&&y>b-2&&y<d+2)||inWater(z,y)||inWater(z+5,y)||onPlot(z,y)||!parkClear(z,y,2.6)||Math.hypot(z-light.z,y-light.y)<14||path.points.some(([a,b])=>Math.hypot(a-z,-b-y)<3)||!offRoad(z,y,2.5)||z>1476&&y>80&&y<245||!apart(z,y,size))return
    plantTree(place,z,-y,size)
  }
  // The ridge is wooded. Plots and the beach stay clear for the buildings to come.
  scatter([[1225,125,1475,300,330],[1458,-126,1524,-70,14],[1114,142,1208,176,34],[1114,178,1138,230,12],[1150,214,1208,231,16],
    [1100,-58,1255,-16,30],[1395,-62,1450,-20,16],[1212,24,1236,130,12],[1080,302,1230,320,24],
    [1090,350,1130,400,16],[1140,350,1250,366,10],[1180,30,1232,120,16],[1362,60,1380,120,5],[1455,40,1480,80,6],[1248,-24,1312,10,12],[1346,-24,1392,8,10],[1210,-40,1232,-4,5],[1090,436,1152,474,12],[1088,384,1168,430,12]],tree)
  for(const [z,y,name] of picnics)if(z>area.left)put(name,z,y,9,0)
  ferryStop(block,boards)
  seaBoats((name,z,x,size,yaw)=>sized(name,z,-x,size,yaw))
  // Cones close the viewpoint lane and every road that belongs to district C.
  // Each row stands just clear of the race road.
  for(const row of [coneRow(viewpointLane,13,-2,2),coneRow(closed.fromC,61),coneRow(closed.toC,70),coneRow(closed.eastC,98),coneRow(closed.landingC,60)])
    for(const {x,z} of row)sized('construction-cone',z,-x,coneSize)

  const ownLamps=lampsAlong({roads:Object.values(roads),shift,bridges,chains:[
    [roads.grid,roads.coast,roads.leave,roads.cliff,roads.headland,roads.merged,roads.main,roads.beach,roads.foot,roads.viaduct,roads.head],[roads.village],
    [closed.streetEast],[closed.streetLanding],[closed.streetSoutheast],[closed.fromC],[closed.toC]
  ]},Object.values(closed),(x,z)=>inWater(z,-x)||z<area.left+2||solids.some(b=>x>b.min.x-1&&x<b.max.x+1&&z>b.min.z-1&&z<b.max.z+1))
  const lamps=[...sharedLamps('bc'),...ownLamps.filter(({z})=>!inStrip('bc',z))]
  lamps.forEach((lamp,i)=>{
    // Two chains that meet can each put a lamp at the joint.
    if(!lamps.slice(0,i).some(other=>Math.hypot(other.x-lamp.x,other.z-lamp.z)<6))
      sized('lightPostModern',lamp.z,-lamp.x,2.8,lamp.yaw,lamp.height??floorAt(lamp.z,-lamp.x))
  })
  instanceFixtures(world,fixtures)
  rocks.addTo(world)
  const solid=new T.Mesh(mergeGeometries(parts),new T.MeshLambertMaterial({vertexColors:true}))
  solid.castShadow=solid.receiveShadow=true
  world.add(solid,new T.Mesh(mergeGeometries(glow.parts),new T.MeshBasicMaterial({vertexColors:true})))
  boards.finish(world)
  const cars=(mode==='race'?[]:['Red','Green','Orange','White']).map(color=>{
    const car=models.get('raceCar'+color)!.clone(),box=new T.Box3().setFromObject(car),group=new T.Group()
    const dim=box.getSize(new T.Vector3())
    car.position.sub(box.getCenter(new T.Vector3()))
    car.position.y=-box.min.y
    group.add(car)
    group.scale.setScalar(4.5/Math.max(dim.x,dim.z))
    world.add(group)
    return group
  })
  return {cars}
}

function paintDecals(world:T.Group){
  const {c,patch,finish}=decalSheet(flat)
  c.fillStyle='white'
  c.textAlign='center'
  c.font='bold 6px sans-serif'
  const labels:[number,number,string][]=[
    [1160,0,'B   › › ›'],[1376,-66-pairOffset,'01  ›'],[1331,110+pairOffset,'02  ›'],[1150,336,'‹  C'],
    [map.station.z,-map.station.x,'+  PIT']
  ]
  labels.forEach(([z,y,label],i)=>patch(i,z,y,30,9,()=>{c.fillText(label,0,2)}))
  patch(8,map.finish,0,2,15,()=>finishLine(c))
  finish(world)
}
