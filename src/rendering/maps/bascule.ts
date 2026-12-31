import * as T from 'three'
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import {bridgeProfile,rampLength,industrialLoop as map} from '../../game/industrialLoop'
import {box} from '../primitives'
import {at,deckLift,deckPoint,kerbEdge,kerbHeight,type Along} from './bridgeEnds'

// The A–C bascule bridge at its own coordinates. Other crossings move the group it is built in.
export function buildBridge(world:T.Group){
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
  function strip(a:Along,b:Along,y1:Along,y2:Along,color:number){
    for(let i=0;i<4;i++)panel(i,a,b,y1,y2,color)
  }
  function panel(index:number,a:Along,b:Along,y1:Along,y2:Along,color:number){
    const vertices:number[]=[],indices:number[]=[]
    const count=index===0||index===3?Math.ceil(rampLength):1
    for(let i=0;i<=count;i++){
      const d=T.MathUtils.lerp(spans[index],spans[index+1],i/count)
      const {height}=bridgeProfile(d)
      const p=deckPoint(bridge,d,at(a,d)),q=deckPoint(bridge,d,at(b,d))
      vertices.push(p.x,height+at(y1,d),p.z,q.x,height+at(y2,d),q.z)
      const n=2*i
      if(i)indices.push(n-2,n,n-1,n-1,n,n+1)
    }
    const geometry=new T.BufferGeometry()
    geometry.setAttribute('position',new T.Float32BufferAttribute(vertices,3))
    geometry.setIndex(indices)
    geometry.computeVertexNormals()
    const surface=new T.Mesh(geometry,new T.MeshLambertMaterial({color,side:T.DoubleSide}))
    surface.castShadow=y1!==y2||at(y1,mid)<0
    surface.receiveShadow=true
    const parent=leaves[index-1]??world
    surface.position.copy(parent.position).negate()
    parent.add(surface)
  }
  strip(-half,half,deckLift,deckLift,0x38495b)
  strip(-9,9,-1.6,-1.6,0x253b52)
  strip(-.12,.12,.055,.055,0xffca50)
  for(const [i,leaf] of leaves.entries()){
    const tip=(i?1:-1)*(mid-rampLength)
    box(leaf,0x263f55,tip,-.8,0,.22,1.58,18)
    for(let j=-8;j<=8;j+=2)box(leaf,0xffb334,tip,-.8,j,.26,1.2,1)
  }
  for(const side of [-1,1]){
    const edge=side*9
    const outer=kerbEdge(bridge,side),top=kerbHeight(bridge)
    strip(outer,outer,-1.6,top,0x315574)
    strip(side*half,side*half,0,top,0x526d7d)
    // The two tones of the kerbs on the ground.
    strip(side*half,side*(half+.5),top,top,0xf9f5db)
    strip(side*(half+.5),outer,top,top,0xd3d4c8)
    strip(side*3.2-.1,side*3.2+.1,.055,.055,0xd8e4eb)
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
  // Lamp posts would swing with the leaves, so lights set in the deck line both kerbs and lift with it.
  const glow=new T.MeshBasicMaterial({color:0xfff0b0})
  for(let index=0;index<4;index++){
    const parent=leaves[index-1]??world,studs:T.BufferGeometry[]=[]
    const from=spans[index]+3,to=spans[index+1]-3,gaps=Math.round((to-from)/5)
    for(let i=0;i<=gaps;i++)for(const side of [-1,1]){
      const d=T.MathUtils.lerp(from,to,i/gaps),p=bridge.sample(d,side*(half-.45))
      const ahead=bridge.sample(d+.5,0),behind=bridge.sample(d-.5,0)
      const slope=Math.atan2(bridgeProfile(d+.5).height-bridgeProfile(d-.5).height,ahead.x-behind.x)
      studs.push(new T.BoxGeometry(.8,.14,.4).rotateZ(Math.abs(slope)>Math.PI/2?slope+Math.PI:slope)
        .translate(p.x-parent.position.x,bridgeProfile(d).height+deckLift+.07-parent.position.y,p.z-parent.position.z))
    }
    parent.add(new T.Mesh(mergeGeometries(studs),glow))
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
  // lift and closed run from 0 to 1. closed lowers the gates.
  return (lift:number,closed:number,warning:boolean,time:number)=>{
    leaves[0].rotation.z=-lift*Math.PI*75/180
    leaves[1].rotation.z=-leaves[0].rotation.z
    for(const gate of gates)gate.rotation.x=(closed-1)*Math.PI/2
    lamps.color.setHex(warning?(Math.floor(time*4)%2?0xff381b:0xffae30):0x49f49a)
  }
}

// For a deck that stays down. Bake its panels, towers, gears and gates
// once, leaving the self-lit signals on their own material.
export function batchClosedBridge(group:T.Group){
  const parts:T.BufferGeometry[]=[]
  const signals:T.Mesh[]=[]
  group.updateMatrixWorld(true)
  group.traverse(node=>{
    if(!(node instanceof T.Mesh))return
    if(node.material instanceof T.MeshBasicMaterial){
      node.matrixWorld.decompose(node.position,node.quaternion,node.scale)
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
