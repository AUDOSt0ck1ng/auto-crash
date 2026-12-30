import {buildRaceSurface,previewPoint} from './industrialSurface'
import * as T from 'three'
import {industrialLoop as map} from '../game/industrialLoop'
import {section} from '../game/cityRoad'
import type {Road} from './road'
import {shapeGround,plateauHeight} from './industrialTerrain'
import {buildHarbor,feederBerth,paintHarbor,quayRoad,parkingEntry} from './harbor'
import {dockAccess,factoryPlot,freightRoads,paintBays,truckCourt,types} from './portApproach'
import {addYards,paintYards,yardLevel,freightY} from './industrialYards'
import {batchClosedBridge,buildBridge} from './bascule'
import {instanceFixtures,loadModels} from './cityKit'
import {roadLamps} from './industrialLights'
import {blockBatch,type Place} from './feeder'
import {staffCar} from './freight'
import {coneRow,coneSize} from './cones'
import {signBoards} from './signBoards'
import {inStrip,sharedLamps,sharedTrees,strips} from './overlaps'
import {fishingHarbour,harbourKerbs,pitBays,startBlock} from './sharedEdge'
import {addPalettes,createTown,modelName,noise,southBlock,southLot} from './town'
import {joins,nightMarket} from '../game/nightMarket'
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js'

const assets=import.meta.glob<string>('../../assets/art/{commercial/building-{a,b,c,e,g,h,i,j,k,l,m,n}.glb,industrial/*.glb,roads/construction-cone.glb,car/{delivery,delivery-flat,sedan,suv,hatchback-sports,van,taxi}.glb,train/*.glb,watercraft/*.glb,racing-kit/{treeLarge,raceCarRed,raceCarOrange,raceCarGreen,raceCarWhite,pitsGarage,lightPostModern}.glb}',{eager:true,import:'default',query:'?url'})

const factoryStreet=section([65,-269],[
  [[65,-284],[65,-306],[65,-321]],
  [[65,-333],[58,-340],[46,-340]],
  [[18,-340],[-12,-340],[-49,-340]]
],9)

// The tank farm street runs on into the quay road. Painted as one, no seam shows and the dashes carry on.
const [tankStreet,tankLink]=freightRoads
const terminalStreet:Road={...tankStreet,length:tankStreet.length+quayRoad.length,
  sample:(d,x)=>d<tankStreet.length?tankStreet.sample(d,x):quayRoad.sample(d-tankStreet.length,x)}

const southDrive=nightMarket.closed.driveSouthwest,startDrive=nightMarket.closed.driveStart
// District C's pit lane and streets that show at this edge.
const links=[...joins,nightMarket.roads.pit]
const edge=strips.ac[1]

export {previewPoint}
function pavement(){
  const canvas=document.createElement('canvas')
  canvas.width=4096
  canvas.height=3840
  const ctx=canvas.getContext('2d')!
  ctx.scale(6.4,6.4)
  ctx.translate(65,160)
  ctx.fillStyle='#89b775'
  ctx.fillRect(-65,-160,640,600)
  paintYards(ctx)
  ctx.fillStyle='#74838b'
  ctx.fillRect(180,286,59,35)
  ctx.fillStyle='#d8d7be'
  for(const z of [190,203,216,229])ctx.fillRect(z,300,.4,16)
  paintHarbor(ctx)
  ctx.strokeStyle='#efcf83'
  ctx.lineWidth=.45
  for(const z of [189,237,285])ctx.strokeRect(z,47,43,25)
  const serviceRoads=[terminalStreet,tankLink,factoryStreet,parkingEntry,dockAccess,truckCourt,southDrive,startDrive]
  const roads=[...serviceRoads,...links,...Object.values(map.closed),...Object.values(map.roads)].filter(road=>road!==map.roads.bridge)
  function line(road:Road,width:number,color:string,offset=0){
    ctx.beginPath()
    const count=Math.ceil(road.length)
    for(let i=0;i<=count;i++){
      const d=i*road.length/count
      const p=previewPoint(road,d,offset)
      ctx.lineTo(p.z,-p.x)
    }
    ctx.lineWidth=width
    ctx.strokeStyle=color
    ctx.stroke()
  }
  const unmarkedRoads=new Set<Road>([parkingEntry,dockAccess,truckCourt])
  for(const [w,color] of [[5,'#778895'],[4,'#d3d4c8'],[1,'#f9f5db'],[0,'#38495b']] as const){
    for(const road of roads)line(road,road.width+w,color)
    // Round both corners of the dock entrance in each pavement layer.
    const center=dockAccess.sample(0).z
    const edge=(map.closed.departureB.width+w)/2
    const half=(dockAccess.width+w)/2
    ctx.fillStyle=color
    for(const side of [-1,1]){
      const z=center+side*half
      ctx.beginPath()
      ctx.moveTo(z+side*4,edge)
      ctx.quadraticCurveTo(z,edge,z,edge+4)
      ctx.lineTo(center,edge+4)
      ctx.lineTo(center,edge-1)
      ctx.fill()
    }
  }
  paintBays(ctx)
  ctx.setLineDash([3,4])
  for(const road of serviceRoads){
    if(unmarkedRoads.has(road))continue
    line(road,.23,'#ffca50')
  }
  const tex=new T.CanvasTexture(canvas)
  tex.colorSpace=T.SRGBColorSpace
  tex.anisotropy=8
  const terrain=new T.PlaneGeometry(640,600,320,300)
  shapeGround(terrain)
  const ground=new T.Mesh(addYards(terrain),new T.MeshLambertMaterial({map:tex,vertexColors:true}))
  ground.rotation.order='YXZ'
  ground.rotation.set(-Math.PI/2,-Math.PI/2,0)
  ground.position.set(-140,0,255)
  ground.receiveShadow=true
  return ground
}

export async function buildIndustrialA(scene:T.Scene,mode: 'tour'|'race'='tour'){
  const world=new T.Group()
  scene.add(world)
  world.add(pavement())
  buildRaceSurface(world,[factoryStreet,freightRoads[0],dockAccess,southDrive,startDrive],links)
  const models=await loadModels(assets,modelName)
  await addPalettes(models)
  const fixtures:T.Group[]=[]
  function place(name:string,z:number,x:number,size:number,yaw=0){
    const group=new T.Group(),model=models.get(name)!.clone()
    const bounds=new T.Box3().setFromObject(model),dim=bounds.getSize(new T.Vector3())
    model.position.sub(bounds.getCenter(new T.Vector3()))
    model.position.y=-bounds.min.y
    group.add(model)
    group.scale.setScalar(size/Math.max(dim.x,dim.z))
    group.position.set(x,Math.max(plateauHeight(z,x),yardLevel(z,x)),z)
    group.rotation.y=yaw
    if(!name.startsWith('raceCar'))fixtures.push(group)
    world.add(group)
    return group
  }
  for(const side of [-1,1]){
    for(let i=0;i<14;i++)if(side>0||i<4)factoryPlot(place,side,i)
    for(let i=0;i<8;i++){
      if(side>0)place('shipping-container-'+['a','b','c'][i%3],202+i*16,side*146,13,Math.PI/2)
    }
  }
  // Freight waits in the gap between two factories, clear of their doors.
  for(const [i,x] of [-46,-57].entries())place('shipping-container-'+['b','c'][i],65.5,x,10,Math.PI/2)
  place('water-tower',139.3,56,9)
  place('water-tower',384,-82,13)
  for(const [z,x] of [[224,32],[229,40],[233,29],[233,42],[292,43],[293,33],[299,41],[301,27]]){
    place('treeLarge',z,x,4+z%3)
  }
  for(const z of [197,210,223])place('pitsGarage',z,map.station.x-14,12,Math.PI/2)
  // Three terraces of factories face the two-lane access street.
  const factories=[
    [-39,261,26],[-10,285,22],[-40,309,30],[-7,312,26],[28,310,30],
    [90,305,22],[114,305,20],[101,333,24],
    [-38,371,30],[-5,371,28],[26,371,26],[57,371,28],[88,371,26],[114,371,20]
  ]
  factories.forEach(([z,y,size],i)=>{
    place('building-'+types[(i*3)%7],z,-y,size,y>350?-Math.PI/2:Math.PI/2)
  })
  for(const z of [-42,-14,14,42])place('lightPostModern',z,-349,2.5,Math.PI/2)
  for(let i=-2;i<=2;i++)place('construction-cone',65+i*2,-282,1.6)
  const paved=buildSouth(world,models,place)
  for(let i=-2;i<=2;i++)place('construction-cone',-32,-freightY+i*2,1.6)
  const {vessel,cargo,structures}=buildHarbor(world,place)
  const moving=new Set(cargo)
  instanceFixtures(vessel,cargo)
  const parked=[[62.5,93.5],[72.5,93.5],[97.5,93.5],[117.5,93.5],[122.5,93.5],[142.5,93.5],[162.5,93.5],
    [67.5,111.5],[82.5,111.5],[87.5,111.5],[107.5,111.5],[127.5,111.5],[147.5,111.5],[152.5,111.5],[172.5,111.5]]
  parked.forEach(([z,y],i)=>staffCar(place,i*3,z,-y,y<100?Math.PI/2:-Math.PI/2))
  const bridgeGroup=new T.Group()
  world.add(bridgeGroup)
  const animateBridge=buildCrossing(bridgeGroup,vessel)
  if(mode==='race'){
    animateBridge(0)
    batchClosedBridge(bridgeGroup)
  }
  // Keep lamps out of buildings, trees and stacked cargo.
  world.updateMatrixWorld(true)
  const solids=fixtures.map(group=>new T.Box3().setFromObject(group).expandByScalar(.8))
  const down=new T.Raycaster()
  const ownLamps=roadLamps([...Object.values(map.closed),...freightRoads,factoryStreet,parkingEntry,dockAccess,quayRoad,southDrive,...joins],(x,z)=>{
    if(solids.some(b=>x>b.min.x&&x<b.max.x&&z>b.min.z&&z<b.max.z))return true
    down.set(new T.Vector3(x,60,z),new T.Vector3(0,-1,0))
    const hit=down.intersectObject(structures)[0]
    return !!hit&&hit.point.y>yardLevel(z,x)+.3
  })
  for(const lamp of [...ownLamps.filter(({z})=>!inStrip('ac',z)),...sharedLamps('ac')]){
    // The lifting bridge has lights in its deck instead.
    if(lamp.height!==undefined)continue
    const post=place('lightPostModern',lamp.z,lamp.x,2.8,lamp.yaw)
    post.position.y=Math.max(post.position.y,paved(lamp.z,-lamp.x))
  }
  // Rows of cones close the roads that leave the circuit, each just clear of the race road.
  function closeRoad(...row:Parameters<typeof coneRow>){
    for(const {x,z} of coneRow(...row))place('construction-cone',z,x,coneSize)
  }
  const {toB,serviceB,fromC}=map.closed
  closeRoad(toB,86)
  closeRoad(serviceB,25,-3,3)
  closeRoad(joins[0],37)
  closeRoad(southDrive,15,-3,3)
  // The link from C has only just left the straight here, so one row spans both.
  closeRoad(fromC,75,-9,6)
  instanceFixtures(world,fixtures.filter(group=>!moving.has(group)))
  const cars=mode==='race'?[]:['Red','Green','Orange','White'].map(color=>place('raceCar'+color,0,0,4.5))
  return {cars,animateBridge}
}

// The city block and trees south of the bridge, the same ones district C shows.
function buildSouth(world:T.Group,models:Map<string,T.Group>,place:Place){
  const {parts,block}=blockBatch(),boards=signBoards(),floor=.4
  const extent=(name:string)=>new T.Box3().setFromObject(models.get(name)!).getSize(new T.Vector3())
  const floors:[number,number,number,number,number][]=[]
  const town=createTown({extent,block,boards,floors,solids:[],floorAt:()=>floor,
    put(name,z,y,scale,yaw){
      const size=extent(name),group=place(name,z,-y,scale*Math.max(size.x,size.z),yaw)
      group.position.y=floor
      return group
    }
  })
  southBlock(town)
  startBlock(town,edge)
  pitBays(town,(name,z,y,size,yaw)=>{place(name,z,-y,size,yaw).position.y=floor},14-nightMarket.station.x,edge)
  harbourKerbs(block,edge)
  fishingHarbour(block,place,edge)
  const mesh=new T.Mesh(mergeGeometries(parts),new T.MeshLambertMaterial({vertexColors:true}))
  mesh.castShadow=mesh.receiveShadow=true
  world.add(mesh)
  boards.finish(world)
  const paved=[...Object.values(map.roads),...Object.values(map.closed),...joins,southDrive].map(road=>({
    clear:road.width/2+5,points:Array.from({length:Math.ceil(road.length/2)+1},(_,i)=>road.sample(2*i))
  }))
  const [z0,y0,z1,y1]=southLot
  const tree=(z:number,y:number,size:number)=>{
    if(inStrip('ac',z)||y>437||(z>z0&&z<z1&&y>y0&&y<y1)||yardLevel(z,-y)>0)return
    if(paved.some(({clear,points})=>points.some(p=>Math.hypot(p.z-z,-p.x-y)<clear)))return
    place('treeLarge',z,-y,size)
  }
  // District C's ground reaches further south than this one.
  for(const [z,y,size] of sharedTrees('ac'))if(Math.abs(y-140)<297)place('treeLarge',z,-y,size)
  // A thin belt closes off the rest of the southern edge.
  for(let i=0;i<70;i++)tree(-60+i*6.5+4*noise(i),401+noise(i+300)*34,3+2.2*noise(i+600))
  // Height of the paved lots, for whatever else stands on them.
  return (z:number,y:number)=>floors.reduce((h,[a,b,c,d,top])=>z>=a&&z<=c&&y>=b&&y<=d?Math.max(h,top):h,0)
}

// The ship passes under the raised leaves and returns on a 96 second cycle.
function buildCrossing(world:T.Group,vessel:T.Group){
  const pose=buildBridge(world)
  return (time:number)=>{
    const phase=time%96
    const t=48-Math.abs(phase-48)
    const smooth=T.MathUtils.smoothstep
    const lift=smooth(t,21,26)-smooth(t,37,41)
    const closed=smooth(phase,19,21)-smooth(phase,41,43)
      +smooth(phase,56,59)-smooth(phase,75,77)
    pose(lift,closed,(phase>=14&&phase<43)||(phase>=50&&phase<77),time)
    vessel.position.set(feederBerth.x+19.8*smooth(t,7,15),0,feederBerth.z+221*smooth(t,15,40))
    return lift
  }
}
