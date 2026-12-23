import {buildRaceSurface,previewPoint} from './industrialSurface'
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import * as T from 'three'
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js'
import {bridgeProfile,bridgeRise,rampLength,industrialLoop as map} from '../game/industrialLoop'
import {section} from '../game/cityRoad'
import type {Road} from './road'
import {shapeGround,plateauHeight} from './industrialTerrain'
import {buildHarbor,paintHarbor,dockAccess,loadingLanes,quayRoad,parkingEntry} from './harbor'
import {addYards,paintYards,yardLevel,freightY} from './industrialYards'
import {box} from './primitives'
import {roadLamps} from './industrialLights'

const assets=import.meta.glob<string>('../../assets/art/{industrial/*.glb,roads/construction-cone.glb,racing-kit/{treeLarge,raceCarRed,raceCarOrange,raceCarGreen,raceCarWhite,pitsGarage,lightPostModern}.glb}',{eager:true,import:'default',query:'?url'})

const factoryStreet=section([65,-269],[
  [[65,-284],[65,-306],[65,-321]],
  [[65,-333],[58,-340],[46,-340]],
  [[18,-340],[-12,-340],[-49,-340]]
],9)

const freightRoads=[
  section([-38,-freightY],[
    [[80,-freightY],[220,-freightY],[352,-freightY]],
    [[363,-freightY],[372,-90],[372,-101]],
    [[372,-102],[372,-104],[372,-105]],
    [[372,-116],[363,-125],[352,-125]]
  ],8),
  section([187,-freightY],[[[187,-95],[187,-110],[187,-125]]],8)
]

export {previewPoint}
function pavement(){
  const canvas=document.createElement('canvas')
  canvas.width=4096
  canvas.height=3584
  const ctx=canvas.getContext('2d')!
  ctx.scale(6.4,6.4)
  ctx.translate(65,160)
  ctx.fillStyle='#89b775'
  ctx.fillRect(-65,-160,640,560)
  paintYards(ctx)
  ctx.fillStyle='#74838b'
  ctx.fillRect(180,286,59,35)
  ctx.fillStyle='#d8d7be'
  for(const z of [190,203,216,229])ctx.fillRect(z,300,.4,16)
  paintHarbor(ctx)
  ctx.strokeStyle='#efcf83'
  ctx.lineWidth=.45
  for(const z of [189,237,285])ctx.strokeRect(z,47,43,25)
  const serviceRoads=[...freightRoads,factoryStreet,parkingEntry,dockAccess,...loadingLanes,quayRoad]
  const roads=[...serviceRoads,...Object.values(map.closed),...Object.values(map.roads)].filter(road=>road!==map.roads.bridge)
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
  const unmarkedRoads=new Set<Road>([parkingEntry,dockAccess,...loadingLanes])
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
  ctx.setLineDash([3,4])
  for(const road of serviceRoads){
    if(unmarkedRoads.has(road))continue
    line(road,.23,'#ffca50')
  }
  const tex=new T.CanvasTexture(canvas)
  tex.colorSpace=T.SRGBColorSpace
  tex.anisotropy=8
  const terrain=new T.PlaneGeometry(640,560,320,280)
  shapeGround(terrain)
  const ground=new T.Mesh(addYards(terrain),new T.MeshLambertMaterial({map:tex,vertexColors:true}))
  ground.rotation.order='YXZ'
  ground.rotation.set(-Math.PI/2,-Math.PI/2,0)
  ground.position.set(-120,0,255)
  ground.receiveShadow=true
  return ground
}

export async function buildIndustrialA(scene:T.Scene,mode: 'tour'|'race'='tour'){
  const world=new T.Group()
  scene.add(world)
  world.add(pavement())
  buildRaceSurface(world,[factoryStreet,freightRoads[0],dockAccess])
  const loader=new GLTFLoader()
  const models=new Map<string,T.Group>()
  await Promise.all(Object.entries(assets).map(async ([path,url])=>{
    const name=path.split('/').pop()!.slice(0,-4)
    const model=(await loader.loadAsync(url)).scene
    model.traverse(o=>{o.castShadow=true})
    models.set(name,model)
  }))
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
  const types='adgjmps'
  for(const side of [-1,1]){
    for(let i=0;i<14;i++){
      const z=8+i*38
      if(side<0&&z>140)continue
      const row=z>140&&z<381?124:side===1&&z>380?76:52
      place('building-'+types[(i*3+side+1)%7],z,side*row,32,side*Math.PI/2)
      if(i%3===0)place('chimney-large',z+8,side*(row+(side<0?19:23)),5)
      for(let j=0;j<4;j++)place('treeLarge',z+j*8,side*(row-21),4+j%3)
    }
    for(let i=0;i<8;i++){
      if(side>0)place('shipping-container-'+['a','b','c'][i%3],202+i*16,side*146,13,Math.PI/2)
    }
  }
  for(const z of [36])for(let i=0;i<4;i++)
    place('shipping-container-'+['b','c','a'][i%3],z+i*11,-38,10,Math.PI/2)
  place('water-tower',130,56,10)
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
  for(const [z,x,size] of [[423,-300,5],[429,-306,6],[434,-297,4],[444,-305,7],[449,-309,5],[455,-300,4]]){
    place('treeLarge',z,x,size)
  }
  for(let i=-2;i<=2;i++)place('construction-cone',-32,-freightY+i*2,1.6)
  const {vessel,cargo,structures}=buildHarbor(world,place)
  const moving=new Set(cargo)
  instanceFixtures(vessel,cargo)
  for(const [z,y,color] of [[62.5,93.5,'White'],[72.5,93.5,'Red'],[97.5,93.5,'Green'],
    [117.5,93.5,'Orange'],[122.5,93.5,'White'],[142.5,93.5,'Red'],[162.5,93.5,'Green'],
    [67.5,111.5,'Orange'],[82.5,111.5,'White'],[87.5,111.5,'Red'],[107.5,111.5,'White'],
    [127.5,111.5,'Green'],[147.5,111.5,'White'],[152.5,111.5,'Orange'],[172.5,111.5,'Red']] as const){
    fixtures.push(place('raceCar'+color,z,-y,4.5,y<100?Math.PI/2:-Math.PI/2))
  }
  const bridgeGroup=new T.Group()
  world.add(bridgeGroup)
  const animateBridge=buildBridge(bridgeGroup,vessel)
  if(mode==='race'){
    animateBridge(0)
    batchClosedBridge(bridgeGroup)
  }
  // Keep lamps out of buildings, trees and stacked cargo.
  world.updateMatrixWorld(true)
  const solids=fixtures.map(group=>new T.Box3().setFromObject(group).expandByScalar(.8))
  const down=new T.Raycaster()
  const lamps=roadLamps([...Object.values(map.closed),...freightRoads,factoryStreet,parkingEntry,dockAccess,quayRoad],(x,z)=>{
    if(solids.some(b=>x>b.min.x&&x<b.max.x&&z>b.min.z&&z<b.max.z))return true
    down.set(new T.Vector3(x,60,z),new T.Vector3(0,-1,0))
    const hit=down.intersectObject(structures)[0]
    return !!hit&&hit.point.y>yardLevel(z,x)+.3
  })
  for(const lamp of lamps){
    // The preview lifts the level deck, which would leave its lamps in mid-air.
    if(mode==='tour'&&lamp.height===bridgeRise+1)continue
    const post=place('lightPostModern',lamp.z,lamp.x,2.8,lamp.yaw)
    if(lamp.height!==undefined)post.position.y=lamp.height
  }
  // The red-marked links are removed. Cones only guide traffic at the open ends.
  for(const [x,z] of [[0,475],[-336,493]]){
    for(let i=-3;i<=3;i++)place('construction-cone',z+i*3,x,3)
  }
  instanceFixtures(world,fixtures.filter(group=>!moving.has(group)))
  const cars=mode==='race'?[]:['Red','Green','Orange','White'].map(color=>place('raceCar'+color,0,0,4.5))
  return {cars,animateBridge}
}

// Race mode locks the deck down. Bake its panels, towers, gears and gates
// once, leaving the self-lit signals on their own material.
function batchClosedBridge(group:T.Group){
  const parts:T.BufferGeometry[]=[]
  const signals:T.Mesh[]=[]
  group.updateMatrixWorld(true)
  group.traverse(node=>{
    if(!(node instanceof T.Mesh))return
    if(node.material instanceof T.MeshBasicMaterial){
      signals.push(node)
      return
    }
    const g=node.geometry.index?node.geometry.toNonIndexed():node.geometry.clone()
    g.deleteAttribute('uv')
    g.applyMatrix4(node.matrixWorld)
    const rgb=new Float32Array(g.attributes.position.count*3)
    for(let i=0;i<rgb.length;i+=3)node.material.color.toArray(rgb,i)
    g.setAttribute('color',new T.BufferAttribute(rgb,3))
    parts.push(g)
  })
  group.clear()
  const deck=new T.Mesh(mergeGeometries(parts),new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide}))
  deck.receiveShadow=deck.castShadow=true
  group.add(deck,...signals)
}

function buildBridge(world:T.Group,vessel:T.Group){
  const bridge=map.roads.bridge
  const length=bridge.length
  const half=bridge.width/2
  const mid=length/2
  const hinges=[rampLength,length-rampLength]
  const leaves=hinges.map(d=>{
    const pivot=new T.Group()
    const p=bridge.sample(d)
    pivot.position.set(p.x,bridgeProfile(d).height,p.z)
    world.add(pivot)
    return pivot
  })
  const spans=[0,rampLength,mid,length-rampLength,length]
  // Sweep a cross section along the same elevation curve used by the cars.
  function strip(a:number,b:number,y1:number,y2:number,color:number){
    for(let i=0;i<4;i++)panel(i,a,b,y1,y2,color)
  }
  function panel(index:number,a:number,b:number,y1:number,y2:number,color:number){
    const vertices:number[]=[],indices:number[]=[]
    const count=index===0||index===3?Math.ceil(rampLength):1
    for(let i=0;i<=count;i++){
      const d=T.MathUtils.lerp(spans[index],spans[index+1],i/count)
      const {height}=bridgeProfile(d)
      const p=bridge.sample(d,a),q=bridge.sample(d,b)
      vertices.push(p.x,height+y1,p.z,q.x,height+y2,q.z)
      const n=2*i
      if(i)indices.push(n-2,n,n-1,n-1,n,n+1)
    }
    const geometry=new T.BufferGeometry()
    geometry.setAttribute('position',new T.Float32BufferAttribute(vertices,3))
    geometry.setIndex(indices)
    geometry.computeVertexNormals()
    const surface=new T.Mesh(geometry,new T.MeshLambertMaterial({color,side:T.DoubleSide}))
    surface.castShadow=y1!==y2||y1<0
    surface.receiveShadow=true
    const parent=leaves[index-1]??world
    surface.position.copy(parent.position).negate()
    parent.add(surface)
  }
  strip(-half,half,0,0,0x38495b)
  strip(-9,9,-1.6,-1.6,0x253b52)
  strip(-.12,.12,.025,.025,0xffca50)
  for(const [i,leaf] of leaves.entries()){
    const tip=(i?1:-1)*(mid-rampLength)
    box(leaf,0x263f55,tip,-.8,0,.22,1.58,18)
    for(let j=-8;j<=8;j+=2)box(leaf,0xffb334,tip,-.8,j,.26,1.2,1)
  }
  for(const side of [-1,1]){
    const edge=side*9
    strip(edge,edge,-1.6,1,0x315574)
    strip(side*half,side*half,0,1,0x526d7d)
    strip(side*half,edge,1,1,0xe9eada)
    strip(side*3.2-.1,side*3.2+.1,.025,.025,0xd8e4eb)
    for(const d of [rampLength,length-rampLength]){
      const {x,z}=bridge.sample(d,edge)
      const top=bridgeProfile(d).height+28
      const tower=box(world,0xe85235,x,top/2,z,2.6,top,2.6)
      tower.castShadow=true
      if(side===1){
        const center=bridge.sample(d)
        box(world,0xe85235,x,top-3,center.z,2,2,20)
        box(world,0x647784,x,1.2,center.z,5,2.4,20)
      }
      const brace=box(world,0xc33f2c,x,top-6,z-side*3,.95,8.5,.95)
      brace.rotation.x=side*Math.PI/4
      const leaf=leaves[d===rampLength?0:1]
      const wheel=new T.Mesh(new T.CylinderGeometry(2.5,2.5,1.5,16),new T.MeshLambertMaterial({color:0x284760}))
      wheel.rotation.x=Math.PI/2
      wheel.position.z=side*10.6
      leaf.add(wheel)
      box(leaf,0xffb334,0,0,side*11.4,2,2,.3)
      for(let tooth=0;tooth<12;tooth++){
        const a=tooth*Math.PI/6
        box(leaf,0x516d81,2.6*Math.cos(a),2.6*Math.sin(a),side*10.6,.75,.72,1.4).rotation.z=a
      }
    }
  }
  const lamps=new T.MeshBasicMaterial()
  const gates=hinges.map((d,i)=>{
    const stop=d+(i?12:-12)
    const p=bridge.sample(stop)
    const gate=new T.Group()
    gate.position.set(p.x,bridgeProfile(stop).height+1,p.z-7.5)
    world.add(gate)
    box(gate,0xfff5df,0,0,7.5,.45,.65,15)
    for(let j=0;j<7;j++)box(gate,0xe3452c,0,0,1+j*2,.49,.69,1)
    for(const side of [-1,1]){
      box(world,0x294254,p.x,gate.position.y,p.z+side*8,1,4,1)
      const lamp=new T.Mesh(new T.SphereGeometry(.75,10,8),lamps)
      lamp.position.set(p.x,gate.position.y+2,p.z+side*8)
      world.add(lamp)
    }
    return gate
  })
  // The feeder must fit between the open bridge and the eastern map edge.
  vessel.scale.z=.75
  return (time:number)=>{
    const phase=time%96
    const t=48-Math.abs(phase-48)
    const smooth=T.MathUtils.smoothstep
    const lift=smooth(t,21,26)-smooth(t,37,41)
    const closed=smooth(phase,19,21)-smooth(phase,41,43)
      +smooth(phase,56,59)-smooth(phase,75,77)
    leaves[0].rotation.z=-lift*Math.PI*75/180
    leaves[1].rotation.z=-leaves[0].rotation.z
    for(const gate of gates)gate.rotation.x=(closed-1)*Math.PI/2
    lamps.color.setHex(((phase>=14&&phase<43)||(phase>=50&&phase<77))?(Math.floor(time*4)%2?0xff381b:0xffae30):0x49f49a)
    vessel.position.set(19*smooth(t,7,15),0,230*.25+281*smooth(t,15,40))
    return lift
  }
}


// GLTF clones share geometry and material. Bake only static transforms after
// the harbor has finished positioning each tier of its container stacks.
function instanceFixtures(world:T.Group,fixtures:T.Group[]){
  const batches=new Map<T.BufferGeometry,{material:T.Material,matrices:T.Matrix4[]}>()
  for(const group of fixtures){
    group.updateMatrixWorld(true)
    group.traverse(object=>{
      if(!(object instanceof T.Mesh))return
      const batch=batches.get(object.geometry)??{material:object.material,matrices:new Array<T.Matrix4>()}
      batch.matrices.push(object.matrixWorld.clone())
      batches.set(object.geometry,batch)
    })
    group.removeFromParent()
  }
  for(const [geometry,{material,matrices}] of batches){
    const mesh=new T.InstancedMesh(geometry,material,matrices.length)
    matrices.forEach((matrix,index)=>mesh.setMatrixAt(index,matrix))
    mesh.castShadow=true
    world.add(mesh)
  }
}
