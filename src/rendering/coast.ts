import * as T from 'three'
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import {coastLoop as map} from '../game/coast'
import {pairOffset} from '../../rulesets/v26/cityCourse'
import {instanceFixtures,loadModels} from './cityKit'
import {area,buildGround,hillHeight,inWater,onPlot,rocky} from './coastGround'
import {boulders,breakwater,lighthouse} from './coastline'
import {blockBatch} from './feeder'
import {lampsAlong} from './industrialLights'
import {decalSheet,finishLine,paveRoads} from './industrialSurface'
import {quayKerb} from './portApproach'
import {modelName,noise,scatter} from './town'
import {buildViaduct} from './viaduct'
import type {Road} from './road'

const assets=import.meta.glob<string>('../../assets/art/{roads/construction-cone.glb,racing-kit/{treeLarge,raceCarRed,raceCarOrange,raceCarGreen,raceCarWhite,lightPostModern}.glb}',{eager:true,import:'default',query:'?url'})

const {roads,closed}=map
export const bridges:Road[]=[roads.cliff,roads.viaduct]
const allRoads:Road[]=[...Object.values(roads),...Object.values(closed)]
const paved=allRoads.filter(road=>!bridges.includes(road))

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

export async function buildCoast(scene:T.Scene){
  const world=new T.Group()
  scene.add(world)
  world.add(buildGround())
  paveRoads(world,{connections:[],west:area.left,height:flat,point:coastPoint,
    roads:paved,service:road=>road===roads.pit,wide:()=>false})
  paintDecals(world)
  for(const bridge of bridges)buildViaduct(world,bridge)
  const models=await loadModels(assets,modelName)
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
  const {parts,block}=blockBatch(),glow=blockBatch()

  // Kerbs line the harbour quay. The open coast is loose rock, larger under the cliff.
  rocky.slice(1).forEach(([c,d],i)=>{
    const [a,b]=rocky[i]
    if(Math.hypot(c-a,d-b)<.01)return
    if(Math.min(a,c)>=1272&&Math.max(a,c)<=1376)quayKerb(block,a,b,c,d)
    // The viaduct's abutments stand among the rocks. Keep those off the road.
    else if(offRoad((a+c)/2,(b+d)/2,2))boulders(block,a,b,c,d,i,a>1480&&b>100&&b<230?1.7:1.15)
  })
  // Rocks awash off the headland and between the piers.
  for(const [i,[z,y]] of [[1410,-108],[1428,-124],[1452,-146],[1522,-146],[1551,-120],[1554,-84],[1546,-20],[1549,24],
    [1544,96],[1503,140],[1500,165],[1503,190],[1533,150],[1537,184],[1552,232],[1551,264],[1212,-94],[1160,-90]].entries()){
    const s=2.5+3.5*noise(i+40)
    block([0x7b8587,0x8d9696,0x6b7678][i%3],z,s*.18,-y,s*1.5,s,s*1.2,.2*noise(i),noise(i+7)*3)
    block(0x8d9696,z+s,s*.08,-y+s*.7,s*.8,s*.6,s*.7,0,noise(i+3)*3)
  }
  for(const [z0,y0,z1,y1] of [[1274,-90,1274,-122],[1274,-122,1306,-132],[1374,-90,1374,-122],[1374,-122,1338,-132]] as const)
    breakwater(block,z0,y0,z1,y1)
  lighthouse(world,glow.block,1307,-132,0xe5402e,2.4,.45)
  lighthouse(world,glow.block,1337,-132,0x27a36f,2.4,.45)
  lighthouse(world,glow.block,1500,-104,0xe5402e,hillHeight(1500,-104)-.5,1.5)

  const tree=(z:number,y:number,size:number)=>{
    if(inWater(z,y)||inWater(z+5,y)||onPlot(z,y)||!offRoad(z,y,2.5)||z>1476&&y>80&&y<245)return
    sized('treeLarge',z,y,size)
  }
  // The ridge is wooded. Plots and the beach stay clear for the buildings to come.
  scatter([[1225,125,1475,300,330],[1458,-126,1524,-70,14],[1100,145,1202,176,22],[1100,196,1202,228,22],
    [1100,-58,1255,-16,34],[1395,-62,1450,-20,16],[985,60,1072,320,46],[1212,24,1236,130,12],[1080,302,1230,320,24],
    [950,360,1120,430,50],[1000,430,1090,490,26],[1140,350,1250,366,10],[1180,30,1232,120,16],[1362,60,1380,120,5],[1455,40,1480,80,6]],tree)
  // Cones close the links to district C.
  for(const x of [0,-336])for(let i=-3;i<=3;i++)sized('construction-cone',951,-x+i*2.2,2.2)

  const lamps=lampsAlong({roads:Object.values(roads),shift,bridges,chains:[
    [roads.grid,roads.coast,roads.leave,roads.cliff,roads.headland,roads.merged,roads.main,roads.beach,roads.foot,roads.viaduct,roads.head],[roads.village]
  ]},Object.values(closed),(x,z)=>inWater(z,-x))
  lamps.forEach((lamp,i)=>{
    // Two chains that meet can each put a lamp at the joint.
    if(!lamps.slice(0,i).some(other=>Math.hypot(other.x-lamp.x,other.z-lamp.z)<6))
      sized('lightPostModern',lamp.z,-lamp.x,2.8,lamp.yaw,lamp.height??0)
  })
  instanceFixtures(world,fixtures)
  const solid=new T.Mesh(mergeGeometries(parts),new T.MeshLambertMaterial({vertexColors:true}))
  solid.castShadow=solid.receiveShadow=true
  world.add(solid,new T.Mesh(mergeGeometries(glow.parts),new T.MeshBasicMaterial({vertexColors:true})))
  const cars=['Red','Green','Orange','White'].map(color=>{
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
