import * as T from 'three'
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import {bridgeProfile,bridgeRise} from '../game/industrialLoop'
import {nightMarket as map,bridges,fairway,freightLane,freightTurn} from '../game/nightMarket'
import {pairOffset} from '../../rulesets/v26/cityCourse'
import {batchClosedBridge,buildBridge} from './bascule'
import {instanceFixtures,loadModels} from './cityKit'
import {blockBatch,buildFeeder} from './feeder'
import {decalSheet,finishLine,jumpArrows,paveRoads} from './industrialSurface'
import {lampsAlong} from './industrialLights'
import {plateauHeight} from './industrialTerrain'
import {area,buildGround,inWater,shore} from './nightMarketGround'
import {yardHeight,yardLevel} from './industrialYards'
import {buildApproach,dockAccess,factoryPlot,quayKerb} from './portApproach'
import {signBoards} from './signBoards'
import {addPalettes,createTown,east,inks,modelName,noise,north,scatter,south,southBlock,southTrees,truck} from './town'
import type {Road} from './road'

const assets=import.meta.glob<string>('../../assets/art/{commercial/*.glb,shop/*.glb,industrial/{building-*,chimney-large,water-tower,detail-tank-large,shipping-container-*}.glb,roads/construction-cone.glb,racing-kit/{treeLarge,raceCarRed,raceCarOrange,raceCarGreen,raceCarWhite,pitsGarage,lightPostModern}.glb}',{eager:true,import:'default',query:'?url'})

const navy=0x243d54,steel=0x435869,white=0xf6f4df,yellow=0xffac18,red=0xc74432
const {roads,closed}=map
const allRoads:Road[]=[...Object.values(roads),...Object.values(closed)]

function shift(road:Road){return road===roads.market?pairOffset:road===roads.ring?-pairOffset:0}
export function marketPoint(road:Road,d:number,offset=0){
  const p=road.sample(d,offset)
  if(road.lanes.length===2)p.x+=road===roads.ring?-pairOffset:pairOffset
  return p
}
const centres=allRoads.filter(road=>!bridges.some(bridge=>bridge===road)).map(road=>({
  half:road.width/2+2.5,
  points:Array.from({length:Math.ceil(road.length/2)+1},(_,i)=>marketPoint(road,2*i,0))
}))
function offRoad(z:number,y:number,margin:number){
  return centres.every(({half,points})=>points.every(p=>Math.hypot(p.z-z,-p.x-y)>half+margin))
}
export async function buildNightMarket(scene:T.Scene,mode:'tour'|'race'='tour'){
  const world=new T.Group()
  scene.add(world)
  world.add(buildGround())
  paveRoads(world,{connections:[dockAccess],west:area.left,height:plateauHeight,point:marketPoint,
    roads:allRoads.filter(road=>!bridges.some(bridge=>bridge===road)),
    service:road=>road===roads.pit||road===closed.serviceA,wide:road=>road===closed.serviceA||road===closed.bridgeA||road===closed.fromA
  })
  paintDecals(world)
  const models=await loadModels(assets,modelName)
  await addPalettes(models)
  const windows=lightWindows(models)
  const fixtures:T.Group[]=[],solids:T.Box3[]=[]
  const floors:[number,number,number,number,number][]=[]
  function floorAt(z:number,y:number){
    return floors.reduce((h,[a,b,c,d,top])=>z>=a&&z<=c&&y>=b&&y<=d?Math.max(h,top):h,
      Math.max(plateauHeight(z,-y),z<=575?yardLevel(z,-y):0))
  }
  function put(name:string,z:number,y:number,scale:number,yaw=0,height=floorAt(z,y)){
    const group=new T.Group(),model=models.get(name)!.clone()
    const bounds=new T.Box3().setFromObject(model)
    model.position.sub(bounds.getCenter(new T.Vector3()))
    model.position.y=-bounds.min.y
    group.add(model)
    group.scale.setScalar(scale)
    group.position.set(-y,height,z)
    group.rotation.y=yaw
    world.add(group)
    fixtures.push(group)
    return group
  }
  function extent(name:string){return new T.Box3().setFromObject(models.get(name)!).getSize(new T.Vector3())}
  function sized(name:string,z:number,y:number,size:number,yaw=0){
    const dim=extent(name)
    return put(name,z,y,size/Math.max(dim.x,dim.z),yaw)
  }
  const {parts,block}=blockBatch()
  // Lit parts such as bulbs and lanterns are kept apart so that they glow at night.
  const glow=blockBatch()
  const boards=signBoards()
  const pools:[number,number,number,number][]=[]

  const {lot,terrace,yardLane}=createTown({extent,put,block,boards,floors,solids,floorAt})
  southBlock({lot,terrace,yardLane,block})
  yardLane(545.8,637,-44)
  yardLane(985.8,1075,65)
  yardLane(985.8,1075,281)
  yardLane(985.8,1075,387)
  yardLane(660,895,452.5,7)
  block(0x38495b,781.5,.42,-437.8,8,.1,22.4)
  for(const [z,y,yaw,color] of [[600,-46,east,0x3d83a8],[1040,67,east,0xe07b4a],[1022,279,Math.PI,white],
    [1050,389,east,0x2c8f77],[845,454.2,east,0xe07b4a]] as const)truck(block,z,y,yaw,color,.45)
  // Start-line shops, the harbour street and the blocks beyond the closed links.
  lot(545,-78,641,-19)
  terrace(547,639,-22,south,['e','a','g','k'])
  terrace(547,639,-52,south,['j','h','l','c'],false)
  lot(588,19,710,84)
  terrace(590,708,22,north,['b','e','c','k','a'])
  terrace(590,708,82,south,['i','h','j','f','e'])
  lot(985,21,1079,108)
  terrace(987,1077,24,north,['l','k','e'])
  terrace(987,1077,106,south,['j','g','i'])
  // Cold store with loading docks, and gear warehouses, on the freight road.
  lot(985,138,1079,176,.4,0x949da6)
  block(white,1032,6.4,-150,86,12,20)
  block(0x3d83a8,1032,12.7,-150,87,.8,21)
  block(0x3d83a8,1032,8.6,-160.1,86.2,1,.3)
  for(let i=0;i<4;i++)for(const dz of [-1.8,1.8])block(steel,1000+i*20,13.8,-146+dz,5,1.8,2.6)
  for(let i=0;i<8;i++){
    const z=997+i*10
    block(0x6f8794,z,2.7,-160.1,4.6,4.2,.4)
    block(yellow,z,5.1,-161.2,5.6,.3,2.6,.12)
    for(const dz of [-2.6,2.6])block(navy,z+dz,1.1,-160.6,.5,1.4,.9)
    if(i%3!==1)truck(block,z,166.4,south,[0x3d83a8,0xe07b4a,white,0x2c8f77][i%4],.4)
    glow.block(0xffe1a0,z,5.9,-160.5,1.2,.4,.4)
    if(i%2===0)pools.push([-166,z+5,13,.4])
  }
  boards.sign('港邊冷凍廠','#1f5f8a',-160.4,10.6,1032,2.6,south)
  lot(985,192,1079,232,.4,0x949da6)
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
  lot(985,274,1079,319)
  terrace(987,1077,316,south,['e','n','a'])
  lot(985,354,1079,424)
  terrace(987,1077,358,north,['i','j','c','g'])
  terrace(987,1077,422,south,['n','l','m'],false)
  // Apartment towers behind the outer ring. Low fronts keep the road in view.
  lot(655,426,900,484)
  terrace(657,773,429,north,['e','i','k','g','j'])
  terrace(790,898,429,north,['c','l','h','b','e'])
  terrace(662,893,482,south,['skyscraper-a','m','skyscraper-b','l','skyscraper-c','n','m','skyscraper-e'],false)

  // Old market blocks either side of the hairpin.
  for(const [a,b] of [[689,738],[789,834]]){
    lot(a,312.5,b,382,.4,0xc4a688)
    terrace(a+1,b-1,315.5,north,a<700?['c','a','d']:['d','c','b'],true,true)
    terrace(a+1,b-1,380.5,south,a<700?['h','c','a']:['a','h','c'],true,true)
    for(let i=0;i<5;i++){
      put('commercial/detail-parasol-'+'ab'[i%2],a+8+i*8,348+3*(i%2),9)
      pools.push([-349,a+8+i*8,9,.4])
    }
  }
  const dishes=['蚵仔煎','鹽酥雞','珍珠奶茶','烤魷魚','魚丸湯','臭豆腐','烤大蝦','車輪餅','生魚片','木瓜牛奶','蚵仔麵線','炸花枝','夾娃娃','彈珠台','射氣球']
  const goods=['display-fruit','display-bread','display-cans','freezer','shelf-boxes','display-flowers','gacha-machine','clothing-rack']
  const canopies=[0xe8452f,0xffb52e,0x2f9e79,0x3a74c4,0xe0608a]
  let stalls=0
  // A vendor cart with a striped awning. Its counter faces the street.
  function stall(z:number,y:number,face:number){
    const n=stalls++,out=face===south?-1:1,x=-y,color=canopies[n%canopies.length]
    for(const dz of [-2.1,2.1])for(const dx of [-1.3,1.3])block(steel,z+dz,1.5,x+dx,.16,3,.16)
    for(let i=0;i<6;i++)block(i%2?white:color,z-2.3+i*.92,3.25,x+out*.35,.92,.16,4.1,-out*.14)
    block(0x8a5a3a,z,.55,x+out*1.05,4.2,1.1,.9)
    block(white,z,1.13,x+out*1.05,4.4,.1,1.1)
    glow.block(0xffe1a0,z-1,2.75,x+out*1.3,.36,.36,.36)
    glow.block(0xffe1a0,z+1,2.75,x+out*1.3,.36,.36,.36)
    boards.sign(dishes[n%dishes.length],inks[(n*5+1)%inks.length],x+out*2.35,3.75,z,1.02,face)
    put('shop/'+goods[n%goods.length],z-1,y+out*.7,n%goods.length===5?1.1:2,face,0)
    put('shop/character-employee',z+1,y+out*.3,2.5,face,0)
    pools.push([x+out*3,z,8,0])
  }
  // Fronts sit just off the kerb of the shifted street.
  const kerb=300-pairOffset
  for(const [a,b] of [[702,734],[793,825]])for(let z=a;z<=b;z+=5.3){
    stall(z,kerb-9,south)
    stall(z,kerb+9.4,north)
    stall(z+1,kerb-15.5,north)
  }
  for(const y of [345,362,380])pools.push([-y,763,17,0])
  for(const [y,face] of [[306,north],[311,south],[343,north],[369,south]])stall(763,y,face)
  // Shoppers keep to the pavements.
  for(let i=0,placed=0;placed<150&&i<1500;i++){
    const z=692+noise(i)*142,y=277+noise(i+2000)*102
    if(!offRoad(z,y,.6)||solids.some(b=>z>b.min.z-1&&z<b.max.z+1&&-y>b.min.x-1&&-y<b.max.x+1))continue
    if(Math.abs(y-kerb)>9.2&&Math.abs(y-kerb)<17.5&&Math.abs(z-763)>28)continue
    // Nobody stands under the jump.
    if(Math.abs(y-kerb)<6)continue
    put('shop/character-employee',z,y,2.5,noise(i+4000)*6.28)
    placed++
  }
  // Gateways and lantern strings over the old street.
  const street=-kerb
  for(const [z,text] of [[829,'港邊夜市'],[699,'歡迎光臨']] as const){
    for(const dx of [-7.6,7.6]){
      block(red,z,4.6,street+dx,1.3,9.2,1.3)
      block(navy,z,.5,street+dx,2,1,2)
    }
    block(red,z,9,street,1.2,1.2,18)
    block(0x2f7d62,z,11.7,street,2.8,.5,19)
    block(0x2f7d62,z,12.2,street,1.4,.6,16)
    block(yellow,z,8.2,street,1.3,.3,16)
    boards.sign(text,'#8f1f1a',street,10.4,z+.55,2.1,0,false,'#ffd765')
    boards.sign(text,'#8f1f1a',street,10.4,z-.55,2.1,Math.PI,false,'#ffd765')
  }
  const lanterns:T.Matrix4[]=[]
  for(const [a,b] of [[704,736],[792,824]])for(let z=a;z<=b;z+=6.4){
    for(const dx of [-6.6,6.6])block(navy,z,3.6,street+dx,.2,7.2,.2)
    for(let i=-4;i<=4;i++){
      const sag=1.1*(1-(i/4.4)**2)
      block(navy,z,7.35-sag,street+i*1.45,.06,.06,1.5)
      lanterns.push(new T.Matrix4().makeTranslation(street+i*1.45,6.75-sag,z))
    }
  }

  // Fish market hall on the east quay.
  lot(812,19,894,84)
  for(const z of [820,836,852,868,884])for(const y of [27,45,63])block(white,z,3.6,-y,.7,7.2,.7)
  for(const [y,tilt] of [[36,.2],[54,-.2]])block(0x3d83a8,852,8.4,-y,74,.5,19.4,tilt)
  block(white,852,10.4,-45,75,.5,1.6)
  boards.sign('港邊魚市場','#1f5f8a',-26,8.4,852,3.4,north)
  boards.sign('港邊魚市場','#1f5f8a',-64.6,8.4,852,3.4,south)
  for(let i=0;i<30;i++){
    const z=822+(i%10)*6.6,y=32+Math.floor(i/10)*13
    block([0x5aa9c4,white,0xe07b4a][i%3],z,1,-y,3.4,1.2,2.2)
    if(i%3===0)put('shop/freezer',z+3,y,3,east)
    if(i%4===1)put('shop/character-employee',z,y+2.6,2.5,noise(i)*6)
  }
  for(let i=0;i<5;i++)put('commercial/detail-awning-wide',826+i*13,79,14,south)
  // Ice, crates and delivery trucks on the landing quay.
  for(let i=0;i<34;i++)for(let j=0;j<1+i%3;j++)
    block([0x5aa9c4,white,0xe07b4a,0xf0c04a][(i+j)%4],820+(i%12)*3.4,.6+j*1.05,-108-Math.floor(i/12)*3.4,2.6,1,1.8)
  for(const [z,color] of [[828,0x3d83a8],[846,white],[864,0xe07b4a],[882,0x3d83a8]])truck(block,z,98,east,color)
  // Ferry stop where the freight road meets the quay.
  for(const z of [902,912])block(steel,z,1.7,-126,.3,3.4,.3)
  block(0x3d83a8,907,3.5,-125.8,12.4,.3,3.2)
  block(0x8a6644,907,.8,-126.4,8,.3,1)
  boards.sign('渡輪碼頭','#1f5f8a',-124,4.4,907,1.5,north)
  pools.push([-120,907,13,0])
  for(const z of [830,852,874])pools.push([-45,z,16,.4],[-108,z,15,0])

  // Tyre shop and service bays outside the pit lane.
  lot(550,368,640,402,.4,0x949da6)
  for(const z of [565,578,591])sized('pitsGarage',z,-map.station.x+14,12,north)
  boards.sign('輪胎行','#14806a',map.station.x-9,14.2,578,3.2,north)
  boards.sign('快速補胎','#c9771b',-381.8,4.2,628,2,north)
  boards.sign('輪胎行','#14806a',-394.2,4.2,628,2.4,south)
  for(let i=0;i<12;i++)for(let j=0;j<1+i%3;j++)block(j%2?0x2b3440:0x39434f,604+(i%6)*2.4,.8+j*.75,-380-Math.floor(i/6)*2.6,1.9,.66,1.9)
  block(white,628,3,-388,16,6,12)
  block(red,628,6.3,-388,17,.7,13)

  // District A's yards, sheds and factory row continue across the shared edge of the map.
  const place=(name:string,z:number,x:number,size:number,yaw=0)=>sized(name,z,-x,size,yaw)
  const approach=blockBatch(()=>yardHeight),before=fixtures.length
  buildApproach(approach.block,place)
  parts.push(...approach.parts)
  for(let i=10;i<14;i++)factoryPlot(place,1,i)
  place('water-tower',384,-82,13)
  world.updateMatrixWorld(true)
  solids.push(...fixtures.slice(before).map(group=>new T.Box3().setFromObject(group)))

  // Quay edge: hazard kerbs along the basin, boulders along the open coast.
  for(let i=1;i<shore.length;i++){
    const [a,b]=shore[i-1],[c,d]=shore[i],length=Math.hypot(c-a,d-b)
    if((b===area.top&&d===area.top)||(a===c&&(a===area.left||a===area.right)))continue
    if((b+d)/2>-6){
      quayKerb(block,a,b,c,d)
      continue
    }
    const n=Math.max(1,Math.round(length/4))
    for(let k=0;k<n;k++){
      const t=(k+.5)/n,z=a+(c-a)*t,y=b+(d-b)*t
      for(let j=0;j<2;j++){
        const s=1.6+2*noise(i*31+k*7+j),q=noise(i*17+k*3+j*5)
        block([0x8d9696,0xa7aca5,0x747f82][(i+k+j)%3],z+4*q-2,s*.3,-y+4*noise(i+k*9+j)-2,s*1.4,s,s*1.2,0,q*3)
      }
    }
  }
  // Breakwaters, rooted in the shore, with the entrance lights: red to starboard on leaving, green to port.
  for(const [z0,y0,z1,y1,lamp] of [[658,-60,727,-98,0xe5402e],[882,-30,797,-98,0x27a36f]]){
    const n=Math.round(Math.hypot(z1-z0,y1-y0)/3.4)
    for(let i=0;i<=n;i++){
      const z=z0+(z1-z0)*i/n,y=y0+(y1-y0)*i/n,yaw=Math.atan2(-(y1-y0),z1-z0)
      block(0xc9c4b4,z,1.2,-y,3.8,2.4,5,0,yaw)
      for(const side of [-1,1]){
        const s=2+1.4*noise(i*5+side+z0)
        block(0x8d9696,z,s*.3,-y+side*4.2,s*1.3,s,s,0,noise(i+z0)*3)
      }
    }
    lighthouse(z1,y1,lamp)
  }
  function lighthouse(z:number,y:number,color:number){
    const tower:T.BufferGeometry[]=[]
    function ring(low:number,high:number,base:number,h:number,c:number){
      const g=new T.CylinderGeometry(high,low,h,16).toNonIndexed()
      g.translate(-y,base+h/2,z)
      const rgb=new Float32Array(g.attributes.position.count*3)
      for(let i=0;i<rgb.length;i+=3)new T.Color(c).toArray(rgb,i)
      g.setAttribute('color',new T.BufferAttribute(rgb,3))
      tower.push(g)
    }
    ring(4.4,4.2,0,3,0xc9c4b4)
    ring(2.6,2.3,3,5,color)
    ring(2.3,2,8,4,0xfffbea)
    ring(2,1.8,12,4,color)
    ring(2.7,2.7,16,.6,navy)
    ring(1.9,.2,18.8,1.8,color)
    const body=new T.Mesh(mergeGeometries(tower),new T.MeshLambertMaterial({vertexColors:true}))
    body.castShadow=true
    world.add(body)
    glow.block(color===0xe5402e?0xff8a6b:0x8dffc8,z,17.7,-y,2.2,2.2,2.2)
  }
  // Fishing boats and a timber jetty along the park.
  function boat(z:number,y:number,yaw:number,color:number){
    const at=(along:number,up:number,l:number,h:number,w:number,c:number)=>
      block(c,z+along*Math.cos(yaw),up,-y+along*Math.sin(yaw),l,h,w,0,yaw)
    at(0,.8,10,1.6,3.6,color)
    at(5.4,1,1.8,1.6,2.4,color)
    at(0,1.7,10.4,.25,3.8,white)
    at(-2,3,3.4,2.4,2.6,white)
    at(-2,4.4,4,.3,3.1,color)
    at(1.6,4.2,.22,5,.22,steel)
    at(3.2,6.4,3.6,.16,.16,steel)
  }
  ;[704,720,737,812,829,846,863].forEach((z,i)=>boat(z,251.6,i%2?0:Math.PI,[0x2f6da8,0xc7462f,0x2c8f77][i%3]))
  ;[846,866].forEach((z,i)=>boat(z,132.6,i%2?Math.PI:0,[0xc7462f,0x2f6da8,0xe0a030][i%3]))
  boat(905,-88,.5,0x2f6da8)
  boat(985,-118,2.7,0xc7462f)
  for(let i=0;i<12;i++)block(i%2?0x9a7450:0x8a6644,780,.9,-254+i*1.6,3.4,.3,1.5)
  // Fishing harbour: floating pontoons, nets drying on the quay and an ice house.
  for(const [n,z] of [580,612,644,674].entries()){
    const length=n===3?22:32
    block(0x9a7450,z,.8,-288+length/2,3,.5,length)
    for(let y=290-length;y<288;y+=9)block(navy,z+1.7,1.6,-y,.4,3.2,.4)
    for(let i=0;i<(n===3?2:3);i++)for(const side of [-1,1]){
      if((n+i+side)%5===0)continue
      boat(z+side*8,282-i*9,side<0?0:Math.PI,[0x2f6da8,0xc7462f,0x2c8f77,0xe0a030][(n+i+(side>0?1:0))%4])
    }
  }
  for(let i=0;i<8;i++){
    const z=562+i*7
    for(const dz of [-2.6,2.6])block(0x8a6644,z+dz,1.5,-294,.2,3,.2)
    block([0x2f9e79,0x3a74c4,0xe07b4a][i%3],z,1.7,-294,5.2,2,.1)
  }
  block(white,638,3.4,-295,20,6.8,7)
  block(0x3d83a8,638,7.1,-295,21,.7,8)
  boards.sign('製冰廠','#1f5f8a',-291.2,4.8,638,2.2,north)
  boards.sign('製冰廠','#1f5f8a',-298.8,4.8,638,2.2,south)
  for(let i=0;i<5;i++)pools.push([-291,566+i*28,13,0])
  // Beacon on the head of the mole.
  block(white,649,2.6,-228,1.8,5.2,1.8)
  block(red,649,4,-228,1.9,1.3,1.9)
  glow.block(0xffe1a0,649,5.8,-228,1.3,1.2,1.3)

  // Temple island in the basin, joined to the park by an arched bridge.
  const isle={z:884,y:188}
  for(let i=0;i<34;i++){
    const angle=i*Math.PI/17,s=3+1.8*noise(i+60),r=17+1.2*noise(i+90)
    block([0x8d9696,0xa7aca5,0x747f82][i%3],isle.z+r*Math.cos(angle),s*.3,-isle.y+r*Math.sin(angle),s*1.3,s,s,0,noise(i)*3)
  }
  const lawn=new T.Mesh(new T.CylinderGeometry(16.5,17.5,1.6,34),new T.MeshLambertMaterial({color:0x89b775}))
  lawn.position.set(-isle.y,.8,isle.z)
  lawn.receiveShadow=true
  world.add(lawn)
  const ground=1.6
  block(0xd9d5c8,isle.z,ground+.4,-isle.y+2,15,.8,12)
  block(0xc9543c,isle.z,ground+3.6,-isle.y+3.4,10,5.6,7)
  for(const dz of [-5.8,-2,2,5.8])block(red,isle.z+dz,ground+3.6,-isle.y-2.6,.7,5.6,.7)
  // Two tiers of tiled roof with upturned ends.
  for(const [up,w,deep] of [[6.7,15,13],[9.6,10,8]]){
    for(const side of [-1,1])block(0xd98a2b,isle.z,ground+up,-isle.y+1.4+side*deep/4,w,.5,deep/1.9,-side*.36)
    block(0x2f7d62,isle.z,ground+up+1.25,-isle.y+1.4,w+.6,.5,.7)
    for(const end of [-1,1])block(0x2f7d62,isle.z+end*(w/2+.2),ground+up+1.8,-isle.y+1.4,.8,1,.6)
  }
  block(red,isle.z,ground+8.4,-isle.y+1.4,7,1.6,4)
  boards.sign('天后宮','#8f1f1a',-isle.y-3.2,ground+5.4,isle.z,1.5,south,false,'#ffd765')
  for(const dz of [-9,9]){
    block(steel,isle.z+dz,ground+1.6,-isle.y-5,.25,3.2,.25)
    glow.block(0xff7a4a,isle.z+dz,ground+3.4,-isle.y-5,1.1,1.2,1.1)
  }
  pools.push([-isle.y-5,isle.z,15,ground],[-isle.y+9,isle.z,10,ground])
  for(const [dz,dy,size] of [[-11,-5,3],[10,-7,3.4],[-9,8,2.6],[12,5,2.8],[1,-13,3]])
    sized('treeLarge',isle.z+dz,isle.y+dy,size).position.y=ground
  const shoreEnd=258,isleEnd=202,planks=28
  for(let i=0;i<planks;i++){
    const t=(i+.5)/planks,y=shoreEnd+(isleEnd-shoreEnd)*t,up=1+4.4*Math.sin(Math.PI*t)
    const tilt=Math.atan(4.4*Math.PI*Math.cos(Math.PI*t)/(shoreEnd-isleEnd))
    block(i%2?0xb8432f:0xa93a28,isle.z,up,-y,4,.4,2.2,tilt)
    for(const side of [-1.9,1.9]){
      block(0xd8553c,isle.z+side,up+1.3,-y,.25,.25,2.2,tilt)
      if(i%3===1)block(0xd8553c,isle.z+side,up+.7,-y,.35,1.5,.35)
    }
    if(i%7===3)for(const side of [-1.5,1.5])block(steel,isle.z+side,up/2-.2,-y,.6,up,.6)
  }

  // Harbour ferry on the north quay, a tug by the park and buoys marking the track.
  const ferry={z:899,y:135}
  block(0x1f5f8a,ferry.z,1.3,-ferry.y,30,2.6,9)
  block(white,ferry.z,2.8,-ferry.y,31,.5,9.6)
  block(white,ferry.z-1,4.6,-ferry.y,23,3.2,7.6)
  for(let i=0;i<7;i++)block(0x315472,ferry.z-10+i*3,4.9,-ferry.y,2,1.3,7.8)
  block(0xe0a030,ferry.z-1,6.4,-ferry.y,24,.4,8.4)
  block(white,ferry.z+6,8,-ferry.y,6,3,6)
  block(0x315472,ferry.z+6.4,8.4,-ferry.y,5.6,1.1,6.2)
  block(red,ferry.z-5,8.2,-ferry.y,2.4,3.4,2.4)
  const tug={z:790,y:247}
  block(0x243d54,tug.z,1.2,-tug.y,14,2.4,6)
  block(0xe07b4a,tug.z,2.6,-tug.y,14.6,.5,6.5)
  block(white,tug.z+1,4.6,-tug.y,5,3.6,4)
  block(yellow,tug.z-2.6,5.4,-tug.y,1.8,4,1.8)
  for(const [z,y,color,light] of [[708,216,0x27a36f,0x8dffc8],[742,232,0x27a36f,0x8dffc8],[806,148,0xe5402e,0xff8a6b],[812,196,0xe5402e,0xff8a6b]]){
    block(color,z,.9,-y,2.4,1.8,2.4)
    block(color,z,2.8,-y,.9,2.4,.9)
    glow.block(light,z,4.4,-y,.9,.9,.9)
  }

  // Scooters: rows on the car park, clusters beside the market.
  const paints=[0xd8402f,0x2f6da8,0xf0f0e8,0x2c8f77,0xe0a030,0x30343c]
  function scooter(z:number,y:number,yaw:number,n:number){
    const at=(along:number,up:number,l:number,h:number,w:number,c:number)=>
      block(c,z+along*Math.cos(yaw),up,-y+along*Math.sin(yaw),l,h,w,0,yaw)
    const color=paints[n%paints.length]
    at(-.62,.32,.62,.62,.2,0x22272e)
    at(.72,.32,.62,.62,.2,0x22272e)
    at(-.45,.78,1,.5,.46,color)
    at(-.4,1.08,.95,.14,.42,0x22272e)
    at(.1,.42,.8,.14,.42,color)
    at(.58,.85,.18,.95,.46,color)
    at(.52,1.36,.14,.12,.8,0x22272e)
  }
  for(let i=0;i<44;i++)if(i%7!==5)scooter(595.2+i*2.4,124,north,i)
  for(let i=0;i<26;i++)scooter(694+i*1.6,386.6,north,i*5+1)
  for(let i=0;i<20;i++)scooter(792+i*1.6,386.6,north,i*5+2)
  for(let i=0;i<20;i++)if(i%5!==2)sized('raceCar'+['Red','White','Green','Orange'][i%4],596.5+i*5,98.5,4.5,i%2?north:south)

  // Fish trucks wait under the viaduct, between the piers.
  for(const [i,y] of [148,163,205,222].entries())truck(block,960.5,y,i%2?east:Math.PI,[0x3d83a8,0xe07b4a,0x2c8f77,white][i])
  for(const z of [955,965])glow.block(0xffe1a0,z,6.3,-184,2.4,.3,.6)
  pools.push([-184,960,15,0],[-155,945,14,0],[-184,1000,14,0],[-184,1050,14,0])

  // Trees fill what is left of the grass.
  const tree=(z:number,y:number,size:number)=>{
    if((z>940&&z<974&&y>105&&y<260)||inWater(z,y)||!offRoad(z,y,2.5)||floorAt(z,y)>plateauHeight(z,-y)+.01)return
    sized('treeLarge',z,y,size)
  }
  for(let i=0;i<52;i++)tree(698+noise(i)*232,261+noise(i+500)*22,2.4+1.4*noise(i+900))
  for(let i=0;i<9;i++)put('commercial/detail-parasol-'+'ab'[i%2],712+i*26,266,9)
  scatter([[850,-22,1080,-14,22],[900,30,935,112,18],[720,392,835,398,10],
    [862,350,975,420,30],[910,425,980,486,18],[985,432,1080,486,30],[985,240,1080,278,12],[1012,130,1080,275,34],[552,304,650,322,12],
    [850,290,940,312,8],[545,-165,640,-84,26],[395,-165,540,-115,30],[850,290,940,325,8]],tree)
  scatter(southTrees,tree)
  // Cones close the links that this lap leaves out.
  for(const [z,x,across] of [[470,0,0],[900,0,0],[925,-336,0],[455,-336,0]]){
    for(let i=-3;i<=3;i++)put('construction-cone',z+across,-x+i*2.2,10,0,plateauHeight(z,x+i*2.2))
  }

  const crossings=new T.Group()
  world.add(crossings)
  const deck=buildDecks(world,crossings)
  const ship=buildShip(world,place)
  world.updateMatrixWorld(true)
  const lampPosts=lampsAlong({
    roads:Object.values(roads),shift,bridges,
    chains:[[roads.grid,roads.harbour,roads.shore,roads.east,roads.eastBridge,roads.landing,roads.ring,
      roads.merged,roads.main,roads.west,roads.westBridge,roads.north],[closed.shopStreet],[closed.driveStart],[closed.driveEast],[closed.driveLanding],[closed.driveSoutheast],
      [closed.driveSouthwest],[closed.toB],[closed.fromB],[closed.fromA],[closed.toA]]
  },[...Object.values(closed),dockAccess],(x,z)=>z<area.left+2||inWater(z,-x)||solids.some(b=>x>b.min.x-1&&x<b.max.x+1&&z>b.min.z-1&&z<b.max.z+1))
  for(const [i,lamp] of lampPosts.entries()){
    // Two chains that meet can each put a lamp at the joint.
    if(lampPosts.slice(0,i).some(other=>Math.hypot(other.x-lamp.x,other.z-lamp.z)<6))continue
    // Lamps cannot stand on the leaves that open.
    if(lamp.height===bridgeRise+1&&lamp.z<940)continue
    const post=sized('lightPostModern',lamp.z,-lamp.x,2.8,lamp.yaw)
    if(lamp.height!==undefined)post.position.y=lamp.height
    else pools.push([lamp.x+3*Math.sin(lamp.yaw),lamp.z+3*Math.cos(lamp.yaw),15,plateauHeight(lamp.z,lamp.x)])
  }
  const moving=new Set(ship.cargo)
  instanceFixtures(world,fixtures.filter(group=>!moving.has(group)))
  const solid=new T.Mesh(mergeGeometries(parts),new T.MeshLambertMaterial({vertexColors:true}))
  solid.castShadow=solid.receiveShadow=true
  const bulbs=new T.Mesh(mergeGeometries(glow.parts),new T.MeshBasicMaterial({vertexColors:true}))
  const paper=new T.InstancedMesh(new T.SphereGeometry(.48,10,8).scale(1,.86,1),new T.MeshBasicMaterial({color:0xf0432c}),lanterns.length)
  lanterns.forEach((matrix,i)=>{
    paper.setMatrixAt(i,matrix)
    paper.setColorAt(i,new T.Color(i%3===1?0xffc23c:0xffffff))
  })
  world.add(solid,bulbs,paper)
  boards.finish(world)
  const cars=(mode==='race'?[]:['Red','Green','Orange','White']).map(color=>{
    const car=models.get('raceCar'+color)!.clone(),box=new T.Box3().setFromObject(car),group=new T.Group()
    car.position.sub(box.getCenter(new T.Vector3()))
    car.position.y=-box.min.y
    group.add(car)
    const dim=box.getSize(new T.Vector3())
    group.scale.setScalar(4.5/Math.max(dim.x,dim.z))
    world.add(group)
    return group
  })
  const driveTrucks=buildTraffic(world),discs=lightPools(world,pools)
  const {animateHarbour,anchor}=animateShip(ship.vessel,deck)
  if(mode==='race'){
    // Both bridges stay down for the race, with the ship between them in the basin.
    anchor()
    batchClosedBridge(crossings)
    driveTrucks(20)
    discs.visible=false
    paper.material.color.setHex(0xe2402c)
  }
  return {cars,windows,driveTrucks,pools:discs,lanterns:paper,animateHarbour}
}

// Trucks shuttle between the city and the fish market on a fixed timetable.
function buildTraffic(world:T.Group){
  const road=closed.freight,route:{x:number,z:number}[]=[]
  // Keep right in both directions, and stay a truck's length inside the map.
  const lane=(d:number,side:number)=>{
    const {x,z,yaw}=road.sample(d)
    return {x:x-side*freightLane*Math.cos(yaw),z:z+side*freightLane*Math.sin(yaw)}
  }
  for(let d=6;d<road.length;d++)route.push(lane(d,1))
  const arrive=route.length+20
  for(let d=0;d<freightTurn.length;d++)route.push(freightTurn.sample(d))
  for(let d=road.length;d>6;d--)route.push(lane(d,-1))
  // Points are a metre apart, so an index is close enough to a distance.
  const at=(d:number)=>{
    const i=Math.max(0,Math.min(route.length-2,Math.floor(d))),t=d-i,a=route[i],b=route[i+1]
    return {x:a.x+(b.x-a.x)*t,z:a.z+(b.z-a.z)*t}
  }
  const speed=10,unloading=6,cycle=route.length/speed+unloading
  const trucks=[0x3d83a8,0xe07b4a,white].map(color=>{
    const {parts,block}=blockBatch()
    truck(block,0,0,0,color)
    const mesh=new T.Mesh(mergeGeometries(parts),new T.MeshLambertMaterial({vertexColors:true}))
    mesh.castShadow=mesh.receiveShadow=true
    world.add(mesh)
    return mesh
  })
  return (time:number)=>trucks.forEach((mesh,i)=>{
    const t=(time+i*cycle/trucks.length)%cycle,stop=arrive/speed
    const d=speed*(t<stop?t:Math.max(stop,t-unloading))
    const front=at(d+3.4),back=at(d-3.4)
    mesh.position.set((front.x+back.x)/2,0,(front.z+back.z)/2)
    mesh.rotation.y=Math.atan2(front.x-back.x,front.z-back.z)
  })
}

// Every building takes its panes from one pale blue swatch of the palette, so a mask of that swatch lights them.
function lightWindows(models:Map<string,T.Group>){
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=128
  const c=canvas.getContext('2d')!
  c.fillStyle='black'
  c.fillRect(0,0,128,128)
  c.fillStyle='#ffc070'
  c.fillRect(80,32,16,32)
  const mask=new T.CanvasTexture(canvas)
  mask.flipY=false
  mask.colorSpace=T.SRGBColorSpace
  mask.magFilter=mask.minFilter=T.NearestFilter
  const materials=new Set<T.MeshStandardMaterial>()
  for(const [name,model] of models)if(name.startsWith('commercial/building-'))model.traverse(node=>{
    if(node instanceof T.Mesh&&node.material instanceof T.MeshStandardMaterial)materials.add(node.material)
  })
  for(const material of materials)material.emissiveMap=mask
  return materials
}

// Soft discs of lamplight on the ground, shown after dark.
function lightPools(world:T.Group,spots:[number,number,number,number][]){
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=128
  const c=canvas.getContext('2d')!
  const fade=c.createRadialGradient(64,64,0,64,64,64)
  fade.addColorStop(0,'rgba(255,214,140,.75)')
  fade.addColorStop(.4,'rgba(255,190,100,.32)')
  fade.addColorStop(1,'rgba(255,170,80,0)')
  c.fillStyle=fade
  c.fillRect(0,0,128,128)
  const map=new T.CanvasTexture(canvas)
  map.colorSpace=T.SRGBColorSpace
  const discs=new T.InstancedMesh(new T.PlaneGeometry(2,2).rotateX(-Math.PI/2),
    new T.MeshBasicMaterial({map,transparent:true,depthWrite:false,blending:T.AdditiveBlending}),spots.length)
  spots.forEach(([x,z,r,y],i)=>discs.setMatrixAt(i,new T.Matrix4().makeScale(r,1,r).setPosition(x,y+.5,z)))
  discs.renderOrder=8
  discs.visible=false
  world.add(discs)
  return discs
}

function buildDecks(world:T.Group,crossings:T.Group){
  // The bridge is modelled at the A–C crossing. Move and turn it for the harbour.
  const west=new T.Group(),turned=new T.Group(),harbour=new T.Group()
  const middle=roads.westBridge.sample(roads.westBridge.length/2)
  harbour.position.set(-middle.x,0,-middle.z)
  const centre=roads.harbour.sample(roads.harbour.length/2)
  turned.position.set(centre.x,0,centre.z)
  turned.rotation.y=Math.PI/2
  turned.add(harbour)
  // The builder hangs its spans from the group's own origin, so offset a parent instead.
  const span=new T.Group()
  harbour.add(span)
  crossings.add(west,turned)
  buildViaduct(world)
  const lifts=[buildBridge(span),buildBridge(west)]
  return lifts
}

// The B–C crossing never opens. It is a concrete viaduct on the same deck profile.
function buildViaduct(world:T.Group){
  const road=roads.eastBridge,half=road.width/2,edge=half+1.5
  const positions:number[]=[],colors:number[]=[],indices:number[]=[]
  // Sweep a line from (a, low) to (b, high) in cross section. Heights follow the deck unless grounded.
  function strip(a:number,b:number,low:number,high:number,color:number,from=0,to=road.length,grounded=false){
    const rgb=new T.Color(color),n=Math.ceil(to-from)
    for(let i=0;i<=n;i++){
      const d=from+(to-from)*i/n,{height}=bridgeProfile(d)
      const p=road.sample(d,a),q=road.sample(d,b),j=positions.length/3
      positions.push(p.x,grounded?0:Math.max(0,height+low),p.z,q.x,height+high,q.z)
      colors.push(rgb.r,rgb.g,rgb.b,rgb.r,rgb.g,rgb.b)
      if(i)indices.push(j-2,j,j-1,j-1,j,j+1)
    }
  }
  strip(-half,half,.03,.03,0x38495b)
  strip(-half,half,-1.4,-1.4,0x8f959a)
  strip(-.12,.12,.06,.06,0xffca50)
  for(const side of [-1,1]){
    strip(side*3.2-.1,side*3.2+.1,.06,.06,0xd8e4eb)
    strip(side*edge,side*edge,-1.4,1,0xc9c4b4)
    strip(side*half,side*half,0,1,0xb4afa1)
    strip(side*half,side*edge,1,1,0xf1ecdc)
    // The approaches are filled embankments.
    for(const [from,to] of [[0,24],[road.length-24,road.length]])strip(side*edge,side*edge,0,0,0xb4afa1,from,to,true)
  }
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  const deck=new T.Mesh(geometry,new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide}))
  deck.castShadow=deck.receiveShadow=true
  const {parts,block}=blockBatch()
  for(const d of [24,42,60,84,102,118]){
    const {x,z}=road.sample(d),top=bridgeProfile(d).height-1.4
    if(d===24||d===118)block(0xa9a598,z,top/2,x,18,top,1)
    else{
      for(const side of [-5,5])block(0xb9b5a8,z+side,top/2,x,2,top,2)
      block(0xa9a598,z,top-.6,x,16,1.2,2.6)
    }
  }
  const piers=new T.Mesh(mergeGeometries(parts),new T.MeshLambertMaterial({vertexColors:true}))
  piers.castShadow=piers.receiveShadow=true
  world.add(deck,piers)
}

function buildShip(world:T.Group,place:Parameters<typeof buildFeeder>[0]){
  const {vessel:hull,cargo}=buildFeeder(place)
  hull.updateMatrixWorld(true)
  instanceFixtures(hull,cargo)
  // Centre the hull on its keel so that it turns about amidships.
  hull.scale.z=.75
  hull.position.set(202,0,-232*.75)
  const vessel=new T.Group()
  vessel.add(hull)
  world.add(vessel)
  // Off the edge of the board the ship is cut away.
  const edges=[
    new T.Plane(new T.Vector3(0,0,1),-area.left),
    new T.Plane(new T.Vector3(-1,0,0),-area.top)
  ]
  vessel.traverse(node=>{
    if(!(node instanceof T.Mesh))return
    node.material=node.material.clone()
    node.material.clippingPlanes=edges
    node.material.side=T.DoubleSide
  })
  return {vessel,cargo}
}

const knots=14 // metres per second
const berth=14 // seconds out of sight between passages
const passage=fairway.length/knots
export const shipCycle=2*(passage+berth)
function along(bridge:Pick<Road,'length'>&{sample:(d:number)=>{x:number,z:number}}){
  const mid=bridge.sample(bridge.length/2)
  let best=0,gap=Infinity
  for(let d=0;d<fairway.length;d+=.5){
    const p=fairway.sample(d),g=Math.hypot(p.x-mid.x,p.z-mid.z)
    if(g<gap){gap=g;best=d}
  }
  return best
}
const crossings=[along(roads.harbour),along(roads.westBridge)]
// Distance the ship has still to run to a bridge is negative, then positive once past.
function clearance(index:number,time:number){
  const phase=time%shipCycle,inbound=phase<passage+berth
  const run=Math.min(phase-(inbound?0:passage+berth),passage)*knots
  return run-(inbound?crossings[index]:fairway.length-crossings[index])
}
// Cars hold from the first warning until the gates are up again.
export function bridgeHeld(index:number,time:number){
  const d=clearance(index,time)
  return d>-225&&d<150
}

function animateShip(vessel:T.Group,decks:ReturnType<typeof buildDecks>){
  const smooth=T.MathUtils.smoothstep
  function anchor(){
    const p=fairway.sample((crossings[0]+crossings[1])/2)
    vessel.position.set(p.x,0,p.z)
    vessel.rotation.y=p.yaw
    for(const pose of decks)pose(0,0,false,0)
  }
  return {anchor,animateHarbour(time:number){
    const phase=time%shipCycle,inbound=phase<passage+berth
    const run=Math.min(phase-(inbound?0:passage+berth),passage)*knots
    const p=fairway.sample(inbound?run:fairway.length-run)
    vessel.position.set(p.x,0,p.z)
    vessel.rotation.y=p.yaw+(inbound?0:Math.PI)
    return decks.map((pose,i)=>{
      const d=clearance(i,time)
      const lift=smooth(d,-125,-62)-smooth(d,64,125)
      pose(lift,smooth(d,-150,-125)-smooth(d,125,150),bridgeHeld(i,time),time)
      return lift
    })
  }}
}

function paintDecals(world:T.Group){
  const {c,patch,finish}=decalSheet(plateauHeight)
  c.fillStyle='white'
  c.textAlign='center'
  c.font='bold 6px sans-serif'
  const labels:[number,number,string][]=[
    [660,0,'C   › › ›'],[1010,0,'B  ›'],[1010,336,'‹  B'],[434,336,'‹  A'],[578,336,'‹  C'],
    [815,300-pairOffset,'‹  01'],[763,410+pairOffset,'‹  02'],[map.station.z,-map.station.x,'+  PIT']
  ]
  labels.forEach(([z,y,label],i)=>patch(i,z,y,30,9,()=>{c.fillText(label,0,2)}))
  patch(8,map.finish,0,2,15,()=>finishLine(c))
  patch(9,768,300-pairOffset,70,8,()=>{
    c.rotate(Math.PI)
    jumpArrows(c)
  })
  finish(world)
}
