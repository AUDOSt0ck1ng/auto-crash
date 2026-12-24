import * as T from 'three'
import {nightMarket} from '../game/nightMarket'
import {shapeGround} from './industrialTerrain'
import {addYards,approachYards,paintYards} from './industrialYards'
import {dockAccess,freightRoads,loadingLanes,paintApproach} from './portApproach'

// Painted ground and water. Coordinates are [z, y] metres with y pointing south, as on the plan.
export const area={left:373,right:1085,top:-175,bottom:490}
const width=area.right-area.left,depth=area.bottom-area.top

function shorePath(){
  const p=new T.Path()
  p.moveTo(area.left,141)
  p.lineTo(690,141)
  p.quadraticCurveTo(725,141,725,106)
  p.lineTo(725,0)
  p.quadraticCurveTo(725,-30,690,-38)
  p.quadraticCurveTo(655,-50,640,area.top)
  p.lineTo(area.right,area.top)
  p.lineTo(area.right,-60)
  p.quadraticCurveTo(960,-24,840,-34)
  p.quadraticCurveTo(797,-34,797,0)
  p.lineTo(797,96)
  p.quadraticCurveTo(797,128,829,128)
  // Turning basin, wide enough for an island beside the ship's track.
  p.lineTo(907,128)
  p.quadraticCurveTo(935,128,935,156)
  p.lineTo(935,228)
  p.quadraticCurveTo(935,256,907,256)
  p.lineTo(690,256)
  // Fishing harbour, sheltered by a mole along the channel.
  p.lineTo(690,288)
  p.lineTo(560,288)
  p.lineTo(560,232)
  p.lineTo(652,232)
  p.lineTo(652,224)
  p.lineTo(area.left,224)
  p.lineTo(area.left,141)
  return p
}
export const shore=shorePath().getPoints(24).map(p=>[p.x,p.y] as const)

export function inWater(z:number,y:number){
  let inside=false
  for(let i=0,j=shore.length-1;i<shore.length;j=i++){
    const [a,b]=shore[i],[c,d]=shore[j]
    if((b>y)!==(d>y)&&z<a+(c-a)*(y-b)/(d-b))inside=!inside
  }
  return inside
}

function paint(c:CanvasRenderingContext2D){
  c.fillStyle='#89b775'
  c.fillRect(area.left,area.top,width,depth)
  // District A's yards, painted exactly as they are over there.
  c.save()
  const yards=new Path2D()
  for(const outline of approachYards){
    outline.forEach(([z,y],i)=>{if(i)yards.lineTo(z,y);else yards.moveTo(z,y)})
    yards.closePath()
  }
  c.clip(yards)
  paintYards(c)
  paintApproach(c)
  const lanes=[freightRoads[0],dockAccess,...loadingLanes]
  for(const [extra,color] of [[5,'#778895'],[4,'#d3d4c8'],[1,'#f9f5db'],[0,'#38495b']] as const)for(const road of lanes){
    c.beginPath()
    for(let d=0;d<=road.length;d++){
      const p=road.sample(d)
      c.lineTo(p.z,-p.x)
    }
    c.lineWidth=road.width+extra
    c.strokeStyle=color
    c.stroke()
  }
  c.restore()
  // Harbour park with a winding path.
  c.fillStyle='#7fae6c'
  c.fillRect(696,258,236,28)
  c.strokeStyle='#dccfa9'
  c.lineWidth=3
  c.beginPath()
  c.moveTo(700,271)
  for(let z=720;z<=930;z+=30)c.quadraticCurveTo(z-15,z%60?265:277,z,271)
  c.stroke()
  // The old quarter is paved between the two branches and out to the park.
  c.fillStyle='#c8b196'
  c.beginPath()
  c.roundRect(684,278,158,20,4)
  c.rect(736,290,54,50)
  c.fill()
  c.beginPath()
  for(const road of [nightMarket.roads.market,nightMarket.roads.ring]){
    const back=road===nightMarket.roads.ring
    for(let i=0;i<=120;i++){
      const s=road.sample(road.length*(back?120-i:i)/120)
      c.lineTo(s.z,-s.x+(back?3.2:-3.2))
    }
  }
  c.fill()
  c.save()
  c.clip()
  c.strokeStyle='#b89f83'
  c.lineWidth=.35
  c.beginPath()
  for(let z=640;z<890;z+=5){
    c.moveTo(z,290)
    c.lineTo(z,420)
  }
  for(let y=290;y<420;y+=5){
    c.moveTo(640,y)
    c.lineTo(890,y)
  }
  c.stroke()
  c.restore()
  // Waterside promenade beside the basin, the fishing harbour and the sea wall.
  c.fillStyle='#c9c0ab'
  c.fillRect(690,256,220,5)
  c.fillRect(935,150,6,84)
  c.beginPath()
  c.arc(907,156,31,-Math.PI/2,0)
  c.lineWidth=6
  c.strokeStyle='#c9c0ab'
  c.stroke()
  c.fillRect(552,288,144,12)
  c.fillRect(552,224,8,70)
  c.fillRect(560,224,92,8)
  c.fillRect(800,118,122,10)
  // Truck park beneath the viaduct.
  c.fillStyle='#8b949a'
  c.fillRect(950,140,20,88)
  c.fillStyle='#b5b1a8'
  c.beginPath()
  c.roundRect(808,84,94,44,2)
  c.fill()
  c.fillStyle='#e2d3a4'
  c.beginPath()
  c.moveTo(area.right,-60)
  c.quadraticCurveTo(960,-24,840,-34)
  c.lineTo(846,-26)
  c.quadraticCurveTo(960,-14,area.right,-46)
  c.fill()
  const water=new Path2D()
  shore.forEach(([z,y],i)=>{if(i)water.lineTo(z,y);else water.moveTo(z,y)})
  water.closePath()
  c.fillStyle='#277e95'
  c.fill(water)
  c.save()
  c.clip(water)
  c.strokeStyle='#3c97a6'
  c.lineWidth=5
  c.stroke(water)
  c.fillStyle='#42a3ad'
  for(let i=0;i<620;i++)c.fillRect(area.left+i*53.7%width,area.top+i*29.3%420,2+i%7,.48)
  c.restore()
  // Car park with scooter stalls on the west quay.
  c.fillStyle='#647582'
  c.beginPath()
  c.roundRect(588,92,122,40,2)
  c.fill()
  c.strokeStyle='#f7ebc6'
  c.lineWidth=.32
  for(let i=0;i<=20;i++){
    c.beginPath()
    c.moveTo(594+i*5,94)
    c.lineTo(594+i*5,103)
    c.stroke()
  }
  for(let i=0;i<=44;i++){
    c.beginPath()
    c.moveTo(594+i*2.4,122)
    c.lineTo(594+i*2.4,126)
    c.stroke()
  }
  c.fillStyle='#f7ebc6'
  c.font='bold 6px sans-serif'
  c.textAlign='center'
  c.fillText('P',702,116)
}

export function buildGround(){
  const canvas=document.createElement('canvas')
  canvas.width=4096
  canvas.height=Math.round(4096*depth/width)
  const c=canvas.getContext('2d')!
  c.scale(4096/width,4096/width)
  c.translate(-area.left,-area.top)
  paint(c)
  const map=new T.CanvasTexture(canvas)
  map.colorSpace=T.SRGBColorSpace
  map.anisotropy=8
  const terrain=new T.PlaneGeometry(width,depth,width/2,depth/2)
  const z0=(area.left+area.right)/2,y0=(area.top+area.bottom)/2
  // District A's plateau runs out at the western edge.
  shapeGround(terrain,z0,-y0)
  const ground=new T.Mesh(addYards(terrain,approachYards,area),new T.MeshLambertMaterial({map,vertexColors:true}))
  ground.rotation.order='YXZ'
  ground.rotation.set(-Math.PI/2,-Math.PI/2,0)
  ground.position.set(-y0,0,z0)
  ground.receiveShadow=true
  return ground
}
