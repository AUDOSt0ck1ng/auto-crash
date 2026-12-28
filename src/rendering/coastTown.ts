import * as T from 'three'
import {coastLoop as map} from '../game/coast'
import {pairOffset} from '../../rulesets/v26/cityCourse'
import {inPond,onSand,parkPaths,pavilion,pond} from './coastGround'
import type {blockBatch} from './feeder'
import type {signBoards} from './signBoards'
import {east,inks,noise,north,south,truck,type createTown} from './town'

// Everything people built along district B's coast: the fishing village and its harbour, the rest stop,
// the bathing beach, the hotel and the guesthouses. Coordinates are [z, y] metres with y pointing south.
const west=Math.PI
const navy=0x243d54,steel=0x435869,white=0xf6f4df,red=0xc7462f,blue=0x3d83a8,timber=0x8a6644,plank=0x9a7450,glass=0x4f7f98,concrete=0xb9b4aa
const walls=[0xf4ead2,0xe9c9a0,0xd9e4e0,0xf0d5c4,0xc9dbe6,0xf2e3a9,0xe4b7a0],roofs=[0xb5523b,0x9c4433,0x3f6f8a,0xc06a42,0x4f7d6c]
const hulls=[0x2f6da8,0xc7462f,0x2c8f77,0xe0a030]
const shops=['海產店','柑仔店','魚丸湯','釣具行','冰果室','小卷米粉','理髮廳','咖啡','漁網行','早餐店','海味乾貨','剉冰']

type Batch=ReturnType<typeof blockBatch>
type Town=ReturnType<typeof createTown>
type Site={
  lot:Town['lot'],terrace:Town['terrace'],block:Batch['block'],parts:Batch['parts'],glow:{block:Batch['block']}
  boards:ReturnType<typeof signBoards>,solids:T.Box3[]
  sized:(name:string,z:number,y:number,size:number,yaw?:number)=>T.Group
  offRoad:(z:number,y:number,margin:number)=>boolean
}
export function buildCoastTown({lot,terrace,block,parts,glow,boards,solids,sized,offRoad}:Site){
  // Places blocks around a building: along its front, out from it and up.
  function frame(z:number,y:number,face:number,floor=.4){
    const s=Math.sin(face),c=Math.cos(face)
    const spot=(along:number,out:number)=>({z:z+out*c-along*s,x:-y+out*s+along*c})
    return {spot,at(color:number,along:number,out:number,up:number,l:number,h:number,d:number,into=block){
      const p=spot(along,out)
      into(color,p.z,floor+up,p.x,d,h,l,0,face)
    }}
  }
  // A pitched roof with its ridge across the front, or facing it. The gable ends keep the wall's colour.
  function gable(z:number,x:number,up:number,l:number,h:number,d:number,yaw:number,roof:number,wall:number){
    const g=new T.BoxGeometry(d,h,l),p=g.attributes.position
    for(let i=0;i<p.count;i++)if(p.getY(i)>0)p.setX(i,0)
    g.computeVertexNormals()
    g.rotateY(yaw).translate(x,up+h/2,z)
    const data=new Float32Array(3*p.count),slope=new T.Color(roof),end=new T.Color(wall)
    // The box's last two faces are its ends along z.
    for(let i=0;i<p.count;i++)(i<16?slope:end).toArray(data,3*i)
    g.setAttribute('color',new T.BufferAttribute(data,3))
    parts.push(g)
  }
  let houses=0
  // z, y is the middle of the front wall.
  function house(z:number,y:number,w:number,d:number,storeys:number,face:number,shop=false){
    const n=houses++,{at,spot}=frame(z,y,face),tall=3.3*storeys+.4,wall=walls[Math.floor(noise(n+5)*walls.length)]
    const roof=roofs[Math.floor(noise(n+71)*roofs.length)]
    at(wall,0,-d/2,tall/2,w,tall,d)
    at(0x9b8f80,0,-d/2,.35,w+.2,.7,d+.2)
    for(let level=0;level<storeys;level++){
      const up=3.3*level
      if(!level){
        at(shop?0x2b3440:timber,shop?0:-w*.22,.06,1.5,shop?w*.72:1.5,shop?2.6:2.5,.2)
        if(shop)at(0xffe1a0,0,.14,2.5,w*.68,.35,.12,glow.block)
        else at(glass,w*.2,.06,1.9,w*.32,1.3,.2)
        continue
      }
      for(const side of [-1,1]){
        at(white,side*w*.24,.04,up+2,w*.3,1.7,.2)
        at(glass,side*w*.24,.1,up+2,w*.24,1.35,.2)
        at(glass,side*w*.24,-d-.1,up+2,w*.24,1.35,.2)
      }
      if(n%3===0){
        at(white,0,.6,up+.35,w*.86,.2,1.3)
        at(steel,0,1.2,up+.95,w*.86,.9,.1)
      }
    }
    if(n%4===3){
      // Flat roof with a parapet, a stair head and a steel water tank.
      at(wall,0,-d/2,tall+.1,w+.3,.5,d+.3)
      at(0xa9a294,0,-d/2,tall+.37,w-.6,.1,d-.6)
      at(wall,w*.2,-d*.72,tall+1.4,w*.36,2.4,d*.34)
      at(0xc3ccd0,-w*.25,-d*.6,tall+1.5,1.6,2,1.6)
    }else{
      const p=spot(0,-d/2),front=n%5===2
      if(front)gable(p.z,p.x,.4+tall,d+1,w*.36,w+1.1,face,roof,wall)
      else gable(p.z,p.x,.4+tall,w+.5,d*.32,d+1.5,face+Math.PI/2,roof,wall)
    }
    if(shop){
      at([red,blue,0x2f9e79,0xe0a030][n%4],0,1.1,3.05,w*.92,.18,2.2)
      at(white,0,2.2,2.9,w*.92,.35,.12)
      const p=spot(0,.3)
      boards.sign(shops[n%shops.length],inks[n%inks.length],p.x,4.35,p.z,1.15,face)
    }
    // Pots by the door, crates or a scooter.
    const side=w*.4
    if(n%3===1)for(const k of [0,.9]){at(0xa8583c,side-k,.7,.3,.6,.6,.6);at(0x4f8f4c,side-k,.7,.95,.8,.8,.8)}
    if(n%3===2){at(hulls[n%4],-side,1.1,.75,.5,.7,1.5);at(navy,-side,1.1,.35,.3,.6,1.9);at(steel,-side,1.7,1.25,.9,.12,.12)}
    const a=spot(-w/2,0),b=spot(w/2,-d)
    solids.push(new T.Box3(new T.Vector3(Math.min(a.x,b.x),0,Math.min(a.z,b.z)),new T.Vector3(Math.max(a.x,b.x),tall,Math.max(a.z,b.z))))
  }
  // Houses side by side along a front that runs from a to b.
  function row(a:number,b:number,front:number,face:number,count:number,shopShare=0){
    const step=(b-a)/count
    for(let i=0;i<count;i++){
      const mid=a+(i+.5)*step,w=step-.5-1.2*noise(houses+17),d=9+2*noise(houses+31),storeys=1+Math.floor(noise(houses+3)*2.6)
      const shop=noise(houses+44)<shopShare
      if(face===north||face===south)house(mid,front,w,d,storeys,face,shop)
      else house(front,mid,w,d,storeys,face,shop)
    }
  }
  function car(z:number,y:number,yaw:number,color:number,floor=0){
    const {at}=frame(z,y,yaw,floor)
    at(color,0,0,.85,1.9,.8,4.3)
    at(0x2b4256,0,-.2,1.5,1.65,.7,2.3)
    at(color,0,-.2,1.9,1.6,.12,2)
    for(const d of [-1.35,1.35])at(0x22272e,0,d,.4,2,.75,.75)
  }
  // A striped beach umbrella with a towel's worth of shade.
  function parasol(z:number,y:number,color:number){
    block(white,z,1.4,-y,.12,2.8,.12)
    const g=new T.ConeGeometry(2.1,.9,8,1,true).toNonIndexed(),p=g.attributes.position
    const data=new Float32Array(3*p.count),stripe=[new T.Color(color),new T.Color(white)]
    // Each of the eight panels is two triangles.
    for(let i=0;i<p.count;i++)stripe[Math.floor(i/6)%2].toArray(data,3*i)
    g.setIndex(Array.from({length:p.count},(_,i)=>i))
    g.computeVertexNormals()
    g.setAttribute('color',new T.BufferAttribute(data,3))
    g.translate(-y,3.1,z)
    parts.push(g)
  }
  const paint=[0xc7462f,0xf6f4df,0x2f6da8,0x5e6b75,0xe0a030,0x2c8f77]
  function boat(z:number,y:number,yaw:number,color:number){
    const {at}=frame(z,y,yaw,0)
    at(color,0,0,.8,3.6,1.6,10)
    at(color,0,5.4,1,2.4,1.6,1.8)
    at(white,0,0,1.7,3.8,.25,10.4)
    at(white,0,-2,3,2.6,2.4,3.4)
    at(glass,0,-.25,3.3,2.2,.9,.12)
    at(color,0,-2,4.4,3.1,.3,4)
    at(steel,0,1.6,4.2,.22,5,.22)
    at(steel,0,3.2,6.4,.16,.16,3.6)
    // Squid lamps between the cabin and the mast.
    for(let i=0;i<4;i++)at(0xfff0b8,0,.4+i*.9,5.4,.4,.5,.4,glow.block)
  }

  // The village. Its old street runs between four small blocks.
  const stone=0xc8b196
  lot(1240,76,1284,138,.4,stone)
  row(77,137,1283,east,6,.7)
  row(78,136,1241.5,west,5)
  lot(1303,14,1357,98,.4,stone)
  row(1304,1356,97,south,5,.9)
  row(1304,1356,15.5,north,5,.2)
  row(32,82,1304.5,west,5,.5)
  row(32,82,1355.5,east,5,.5)
  lot(1384,60,1448,110,.4,stone)
  row(1385,1447,61.5,north,6,.4)
  row(1386,1446,96,north,5)
  lot(1282,128,1370,158,.4,stone)
  row(1283,1369,129.5,north,8,.8)
  // The square: a shrine under an old banyan, with tea tables.
  const shrine=frame(1330,46,south)
  shrine.at(0xd9d5c8,0,-2.5,.3,10,.6,10)
  shrine.at(0xc9543c,0,-4,2.8,7.4,4.6,5)
  for(const a of [-3.6,-1.3,1.3,3.6])shrine.at(red,a,.6,2.8,.45,4.4,.45)
  gable(1330,-43.5,5.4,11,2.4,10.5,0,0xd98a2b,0xc9543c)
  shrine.at(0x2f7d62,0,-2.5,7.8,11.6,.45,.7)
  for(const a of [-5.6,5.6])shrine.at(0x2f7d62,a,-2.5,8.3,.6,1,.7)
  boards.sign('福德宮','#8f1f1a',-46.8,4.9,1330,1.2,south,false,'#ffd765')
  solids.push(new T.Box3(new T.Vector3(-51,0,1324.5),new T.Vector3(-38,8,1335.5)))
  const banyan=frame(1330,70,south)
  banyan.at(0x9b8f80,0,0,.4,6,.7,6)
  banyan.at(0x7a5a3c,0,0,2.4,1.5,4.6,1.5)
  for(const [a,o,up,s] of [[0,0,6.4,6.6],[-2.6,1,5.6,4.4],[2.5,-1,5.9,4.6],[.6,2.4,5.4,4]])banyan.at([0x4f8f4c,0x5d9a55,0x477f46][Math.round(up)%3],a,o,up,s,s*.55,s)
  for(const [z,y] of [[1322,62],[1338,64],[1323,74],[1337,76]]){
    block(plank,z,1.25,-y,1.7,.14,1.7)
    block(timber,z,.8,-y,.3,.8,.3)
    for(const side of [-1.5,1.5]){block(red,z+side,.75,-y,.6,.6,.6)}
  }
  // Gateway over the old street, clear of the cars.
  const street=-110-pairOffset
  for(const dx of [-6.8,6.8]){block(timber,1316,4.6,street+dx,1,9.2,1);block(navy,1316,.4,street+dx,1.6,.8,1.6)}
  block(timber,1316,8.6,street,.7,.7,15.4)
  block(blue,1316,11.4,street,2.4,.4,16.4)
  for(const face of [east,west])boards.sign('漁村老街','#1f5f8a',street,9.9,1316+(face===east?.5:-.5),1.9,face,false,'#fff8df')
  // Fish drying on racks beside the lanes, and nets on their frames.
  for(let i=0;i<7;i++){
    const z=1290+i*11,y=151
    for(const dz of [-2.3,2.3])block(timber,z+dz,1.4,-y,.18,2,.18)
    for(const up of [1.5,2.2]){block(plank,z,up,-y,4.8,.1,.1);for(let k=0;k<7;k++)block(0xc9d3d6,z-2+k*.66,up-.35,-y,.3,.6,.1)}
  }

  // The harbour. Its auction hall and ice house stand either side of the slip.
  lot(1257,-57,1296,-32,.4,concrete)
  for(const z of [1260,1270,1282,1292])for(const y of [-55,-35])block(white,z,3.2,-y,.6,5.8,.6)
  for(const [y,tilt] of [[-51,.22],[-39,-.22]])block(blue,1276.5,7.2,-y,38,.4,13,-tilt)
  block(white,1276.5,8.7,45,38.6,.5,1.3)
  boards.sign('海岸漁港','#1f5f8a',58.4,6.6,1276.5,2.5,north)
  boards.sign('漁獲拍賣場','#1f5f8a',31.6,6.6,1276.5,2.3,south)
  for(let i=0;i<20;i++){
    const z=1260+(i%7)*5.2,y=-53+Math.floor(i/7)*7.5
    block([0x5aa9c4,white,0xe07b4a][i%3],z,1,-y,2.8,1.1,1.8)
    if(i%5===2)sized('shop/freezer',z+2.6,y,2.6,east)
  }
  lot(1346,-56,1390,-32,.4,concrete)
  block(white,1358,3.8,44,18,6.8,13)
  block(blue,1358,7.4,44,19,.6,14)
  for(const z of [1353,1363])block(0x6f8794,z,2.2,50.6,4.4,3.6,.3)
  boards.sign('製冰廠','#1f5f8a',51,5.9,1358,1.9,north)
  boards.sign('製冰廠','#1f5f8a',37,5.9,1358,1.9,south)
  solids.push(new T.Box3(new T.Vector3(37,0,1348),new T.Vector3(51,8,1368)),new T.Box3(new T.Vector3(32,0,1257),new T.Vector3(58,9,1296)))
  truck(block,1379,-49,south,blue,.4)
  truck(block,1385,-46,north,white,.4)
  // Quay: crates, nets hung to dry, and the pontoons where the boats lie.
  for(let i=0;i<30;i++)for(let j=0;j<1+i%3;j++){
    const z=i<15?1266+(i%8)*2.6:1348+(i%8)*2.6
    block([0x5aa9c4,white,0xe07b4a,0xf0c04a][(i+j)%4],z,.55+j,80+Math.floor((i%15)/8)*2.2,2.1,.95,1.5)
  }
  for(const z of [1289,1296,1303,1337,1343])for(const side of [-2.4,2.4]){
    block(timber,z+side,1.4,82,.2,2.8,.2)
    if(side<0)block([0x2f9e79,0x3a74c4,0xe07b4a][z%3],z,1.6,82,4.8,1.8,.1)
  }
  for(const z of [1290,1358]){
    block(plank,z,.7,103,2.6,.5,30)
    for(let x=90;x<118;x+=9)block(navy,z+1.4,1.5,x,.35,3,.35)
    for(let i=0;i<4;i++)boat(z+(i%2?6:-6)*(z===1290&&i%2===0?.95:1),-97-Math.floor(i/2)*13,i%2?north:south,hulls[(i+z)%4])
  }
  boat(1315.4,-54,north,hulls[1])
  boat(1324.6,-54,south,hulls[0])
  boat(1322,-150,.6,hulls[2])
  boat(1238,-128,2.8,hulls[3])

  // Car park below the lighthouse.
  for(let i=0;i<11;i++)for(const y of [-58,-40.5])block(white,1455+i*4,.06,-y,.14,.04,5)
  for(const [i,color] of paint.entries())car(1457+[0,8,12,24,32,36][i],i%2?-40.5:-58,i%2?south:north,color)
  boards.sign('燈塔步道','#14806a',62.6,3.2,1482,1.3,south)
  for(const dz of [-2.2,2.2])block(timber,1482+dz,1.6,62.6,.25,3.2,.25)

  // Rest stop between the pit lane and the sand.
  lot(1285,366,1377,380.5,.4,0x949da6)
  const pit=map.station
  for(const z of [-12,0,12])sized('pitsGarage',pit.z+z,-pit.x+13,10.5,north)
  boards.sign('輪胎行','#14806a',pit.x-7.4,7.4,pit.z,2,north)
  const cafe=frame(1299,367,north)
  cafe.at(white,0,-5,2.3,22,4.6,9)
  cafe.at(glass,0,-.42,2.1,20,2.8,.2)
  cafe.at(glass,0,-9.6,2.1,20,2.8,.2)
  cafe.at(0x2c8f77,0,-5,4.9,24,.6,12)
  cafe.at(white,0,-5,5.4,14,.5,7)
  boards.sign('海景休息站','#14806a',-365.8,6.7,1299,2.2,north)
  boards.sign('咖啡・簡餐','#14806a',-378.6,4.2,1299,1.4,south)
  const toilets=frame(1365,367,north)
  toilets.at(0xd9e4e0,0,-4,2,14,4,7)
  toilets.at(blue,0,-4,4.3,15,.5,8.4)
  for(const a of [-3.4,3.4])toilets.at(navy,a,-.4,1.4,1.7,2.6,.2)
  boards.sign('洗手間','#2b5fa8',-366.2,3.5,1365,1,north)
  solids.push(new T.Box3(new T.Vector3(-379,0,1286),new T.Vector3(-364,8,1377)))

  // Bathing beach: parasols and towels on the dry sand.
  const spots:[number,number][]=[]
  for(let i=0;i<900&&spots.length<170;i++){
    const z=1170+366*noise(i+12),y=262+215*noise(i+2012)
    if(!onSand(z,y)||!offRoad(z,y,3)||z>1280&&z<1382&&y<385||spots.some(([a,b])=>Math.hypot(a-z,b-y)<6))continue
    const n=spots.push([z,y])
    parasol(z,y,[red,blue,0xf0a030,0x2f9e79,0xd86a8a][n%5])
    block([red,blue,0xf0c04a,0x2f9e79,white][n%5],z+1.8,.12,-y,1.1,.08,2.4,0,noise(n+4)*3)
  }
  // Lifeguard chair and a net for beach volleyball.
  const guard=frame(1262,444,south,0)
  for(const a of [-1,1])for(const o of [-1,1])guard.at(white,a,o,1.7,.2,3.4,.2)
  guard.at(white,0,0,3.5,2.6,.25,2.6)
  guard.at(red,0,0,5.6,3.2,.25,3.2)
  for(const a of [-1.2,1.2])guard.at(white,a,-1.2,4.5,.15,2.2,.15)
  for(const z of [1226,1236])block(timber,z,1.6,-420,.2,3.2,.2)
  block(white,1231,2.5,-420,10,1.1,.06)
  boards.sign('海水浴場','#1f5f8a',-368,4.6,1246,1.8,north)
  for(const dz of [-3,3])block(timber,1246+dz,2.1,-368,.3,4.2,.3)

  // Seafront hotel, its pool and the shops behind.
  lot(1092,24,1178,108,.4,concrete)
  const hotel=frame(1136,34,north),storeys=8
  hotel.at(0xf4ead2,0,-7,storeys*1.75,60,storeys*3.5,13)
  for(let level=0;level<storeys;level++)for(const side of [1,-1]){
    const out=side>0?-.4:-13.6
    hotel.at(level?glass:0x2b4256,0,out,level*3.5+1.9,57,2.2,.3)
    if(!level)continue
    hotel.at(white,0,out+side*.9,level*3.5+.2,60,.3,2)
    hotel.at(0x9cc3cf,0,out+side*1.8,level*3.5+.9,60,1,.1)
    for(let k=-5;k<=5;k++)hotel.at(white,k*5.8,out+side*.8,level*3.5+1.8,.3,3.2,1.8)
  }
  hotel.at(blue,0,-7,storeys*3.5+.4,62,.8,15)
  hotel.at(0xf4ead2,-18,-7,storeys*3.5+2.6,10,4,8)
  hotel.at(white,0,2.6,4,18,.5,6)
  for(const a of [-8,8])hotel.at(white,a,5,2,.5,4,.5)
  boards.sign('海景大飯店','#1f5f8a',-32.8,storeys*3.5+3.4,1140,4.2,north)
  boards.sign('海景大飯店','#1f5f8a',-49,storeys*3.5+3.4,1140,4.2,south)
  solids.push(new T.Box3(new T.Vector3(-49,0,1105),new T.Vector3(-29,30,1167)))
  block(white,1140,.55,-63,34,.3,15)
  block(0x4fc0d0,1140,.68,-63,31,.12,12)
  for(let i=0;i<8;i++){
    sized('commercial/detail-parasol-'+'ab'[i%2],1125+i*4.4,74,5)
    block(white,1126.6+i*4.4,.8,-73.5,.9,.3,2.2)
  }
  terrace(1112,1177,106,south,['d','h','b','c'])
  for(let i=0;i<5;i++)car(1097+(i%2)*6,60+Math.floor(i/2)*7,i%2?west:east,paint[i],.4)

  // Guesthouse street, facing the beach road.
  lot(1092,250,1200,294,.4,concrete)
  row(1093,1140,292.5,south,4,.2)
  row(1152,1199,292.5,south,4,.2)
  row(1094,1198,252,north,8)
  for(const [z,name] of [[1116.5,'聽海民宿'],[1175.5,'浪花民宿']] as const)boards.sign(name,'#2b5fa8',-293.6,9.6,z,1.7,south)
  for(let i=0;i<8;i++)car(1100+i*12+(i>3?4:0),273,i%2?north:south,paint[i%6],.4)

  // Seaside park between the freight road and the ridge.
  const hut=frame(pavilion.z,pavilion.y,east,0)
  hut.at(0xd9d5c8,0,0,.25,9,.5,9)
  for(const a of [-3.6,3.6])for(const o of [-3.6,3.6])hut.at(timber,a,o,2.2,.4,3.8,.4)
  for(const a of [-3.2,3.2])hut.at(plank,a,0,1,.8,.2,5.4)
  gable(pavilion.z,-pavilion.y,4,10.4,2.4,10.4,0,0x3f6f8a,0x8a6644)
  // A jetty from the pavilion over the pond, stones round its edge and lily pads.
  for(let i=0;i<11;i++)block(i%2?plank:timber,1151+i*1.3,.45,-pavilion.y,1.2,.2,3)
  for(const o of [-1.5,1.5]){
    block(0x9a7450,1157.5,1.25,-pavilion.y+o,14,.12,.12)
    for(let i=0;i<4;i++)block(timber,1151.2+i*4.3,.85,-pavilion.y+o,.2,.9,.2)
  }
  for(let i=0;i<44;i++){
    const turn=i*Math.PI/22,z=pond.z+(pond.long+.6)*Math.cos(turn),y=pond.y+(pond.deep+.6)*Math.sin(turn),s=1+1.1*noise(i+15)
    if(z<1160&&Math.abs(y-pavilion.y)<2.6)continue
    block([0x9aa09c,0xb4b0a2,0x868f90][i%3],z,s*.2,-y,s*1.3,s*.7,s,0,noise(i+4)*3)
  }
  for(let i=0;i<16;i++){
    const turn=noise(i+50)*6.28,r=.35+.45*noise(i+70),z=pond.z+4+pond.long*.8*r*Math.cos(turn),y=pond.y+pond.deep*r*Math.sin(turn)
    block(0x4f8f4c,z,.08,-y,1.3,.08,1.3,0,turn)
    if(i%3===0)block(0xe89ab8,z,.28,-y,.5,.35,.5,0,turn)
  }
  // Benches, lamps and flower beds follow the paths.
  for(const [n,path] of parkPaths.entries())for(let i=6;i<path.length-4;i+=n?9:8){
    const [a,b]=path[i],[c,d]=path[i+1],l=Math.hypot(c-a,d-b),yaw=Math.atan2(-(d-b),c-a)
    const side=n||i%16<8?1:-1,z=a-side*(d-b)/l*3.4,y=b+side*(c-a)/l*3.4
    if(z>1262||inPond(z,y,1.5)||Math.hypot(z-pavilion.z,y-pavilion.y)<9||!parkPaths.every(p=>p.every(([e,f])=>Math.hypot(e-z,f-y)>2.6)))continue
    const kind=Math.floor(i/(n?9:8))%3
    if(kind===0){
      block(plank,z,.65,-y,2.6,.14,.9,0,yaw)
      block(plank,z-side*(d-b)/l*.42,1.15,-y-side*(c-a)/l*.42,2.6,.6,.12,0,yaw)
      block(steel,z,.32,-y,2,.6,.5,0,yaw)
    }else if(kind===1){
      block(steel,z,1.8,-y,.16,3.6,.16)
      glow.block(0xffe1a0,z,3.7,-y,.55,.55,.55)
    }else{
      block(0x9b8f80,z,.2,-y,5,.4,2,0,yaw)
      for(let k=0;k<10;k++)block([0xd8402f,0xf0c04a,0xe89ab8,0x8f6bb5,white][Math.floor(noise(i+k*3)*5)],
        z+(k%5-2)*.9*Math.cos(yaw),.6,-y+(k%5-2)*.9*Math.sin(yaw)+(k<5?-.4:.4),.5,.5,.5)
    }
  }
  // Signs where the path leaves the freight road and where it enters the village yard.
  for(const [text,z,y,yaw] of [['海濱公園',1110,151.5,west],['海濱公園',1276,142.5,east]] as const){
    boards.sign(text,'#14806a',-y,2.7,z,1.1,yaw)
    for(const o of [-1.8,1.8])block(timber,z,1.5,-y+o,.22,3,.22)
  }
}
