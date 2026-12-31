import * as T from 'three'
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type {blockBatch} from './feeder'
import type {Rock} from './rocks'
import {noise} from './town'

// Rocks, breakwaters and lights on the open coast, shared by districts B and C.
type Block=ReturnType<typeof blockBatch>['block']
const navy=0x243d54

// Boulders along one stretch of shore, the same whichever end it is drawn from.
export function boulders(rock:Rock,a:number,b:number,c:number,d:number,scale=1.15){
  if(a>c||(a===c&&b>d))[a,b,c,d]=[c,d,a,b]
  const n=Math.max(1,Math.round(Math.hypot(c-a,d-b)/3.6))
  for(let k=0;k<n;k++){
    const t=(k+.5)/n,z=a+(c-a)*t,y=b+(d-b)*t,seed=Math.round(z*10)+Math.round(y*10)*.61
    for(let j=0;j<2;j++){
      const s=scale*(1.6+2*noise(seed+j*5))
      rock(z+4*noise(seed+j*5+1)-2,s*.2,-y+4*noise(seed+j*5+2)-2,s*1.9,s*1.1)
    }
  }
}

export function breakwater(block:Block,rock:Rock,z0:number,y0:number,z1:number,y1:number){
  const n=Math.round(Math.hypot(z1-z0,y1-y0)/3.4)
  for(let i=0;i<=n;i++){
    const z=z0+(z1-z0)*i/n,y=y0+(y1-y0)*i/n,yaw=Math.atan2(-(y1-y0),z1-z0)
    block(0xc9c4b4,z,1.2,-y,3.8,2.4,5,0,yaw)
    for(const side of [-1,1]){
      const s=2+1.4*noise(i*5+side+z0)
      rock(z-side*3.9*Math.sin(yaw),s*.3,-y+side*3.9*Math.cos(yaw),s*1.9,s*1.15)
    }
  }
}

export function lighthouse(world:T.Group,glow:Block,z:number,y:number,color:number,base=0,size=1){
  const tower:T.BufferGeometry[]=[]
  function ring(low:number,high:number,foot:number,h:number,c:number){
    const g=new T.CylinderGeometry(high,low,h,16).toNonIndexed()
    g.translate(0,foot+h/2,0)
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
  body.position.set(-y,base,z)
  body.scale.setScalar(size)
  body.castShadow=true
  world.add(body)
  glow(color===0xe5402e?0xff8a6b:0x8dffc8,z,base+17.7*size,-y,2.2*size,2.2*size,2.2*size)
}
