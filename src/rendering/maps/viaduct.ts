import * as T from 'three'
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import {bridgeProfile} from '../../game/industrialLoop'
import {blockBatch} from './feeder'
import {at,deckLift,deckPoint,kerbEdge,kerbHeight,type Along} from './bridgeEnds'
import type {Road} from './road'

// A concrete viaduct that never opens, on the same deck profile as the lifting bridges.
// Districts B and C share the B–C crossing. District B has another one off its cliff.
export function buildViaduct(world:T.Group,road:Road){
  const half=road.width/2,kerb=kerbHeight(road)
  const positions:number[]=[],colors:number[]=[],indices:number[]=[]
  // Sweep a line from (a, low) to (b, high) in cross section. Heights follow the deck unless grounded.
  function strip(a:Along,b:Along,low:Along,high:Along,color:number,from=0,to=road.length,grounded=false){
    const rgb=new T.Color(color),n=Math.ceil(to-from)
    for(let i=0;i<=n;i++){
      const d=from+(to-from)*i/n,{height}=bridgeProfile(d)
      const p=deckPoint(road,d,at(a,d)),q=deckPoint(road,d,at(b,d)),j=positions.length/3
      positions.push(p.x,grounded?0:Math.max(0,height+at(low,d)),p.z,q.x,height+at(high,d),q.z)
      colors.push(rgb.r,rgb.g,rgb.b,rgb.r,rgb.g,rgb.b)
      if(i)indices.push(j-2,j,j-1,j-1,j,j+1)
    }
  }
  strip(-half,half,deckLift,deckLift,0x38495b)
  strip(-half,half,-1.4,-1.4,0x8f959a)
  strip(-.12,.12,.06,.06,0xffca50)
  for(const side of [-1,1]){
    strip(side*3.2-.1,side*3.2+.1,.06,.06,0xd8e4eb)
    const edge=kerbEdge(road,side)
    strip(edge,edge,-1.4,kerb,0xc9c4b4)
    strip(side*half,side*half,0,kerb,0xb4afa1)
    // The two tones of the kerbs on the ground.
    strip(side*half,side*(half+.5),kerb,kerb,0xf9f5db)
    strip(side*(half+.5),edge,kerb,kerb,0xd3d4c8)
    // The approaches are filled embankments.
    for(const [from,to] of [[0,24],[road.length-24,road.length]])strip(edge,edge,0,0,0xb4afa1,from,to,true)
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
    const {x,z}=road.sample(d,0),top=bridgeProfile(d).height-1.4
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
