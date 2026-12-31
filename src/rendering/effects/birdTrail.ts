import * as T from 'three'
import type {Skin,Stride} from '../../garage/looks'

// A bounded, world-space batch per equipped car. The toes point along local +Z.
const bird=[[-.12,0,.12,0,0,.85],[-.1,-.04,.05,.08,-.62,.54],
  [-.05,.08,.1,-.04,.62,.54],[-.1,.04,.1,.04,0,-.37]]
// Triangulate a single pad so transparent toes never overlap and darken the heel.
const outline=[
  [0,.72],[.1,.7],[.19,.62],[.24,.51],[.255,.36],
  [.36,.38],[.46,.47],[.54,.49],[.61,.44],[.63,.34],[.6,.21],
  [.37,-.22],[.27,-.37],[.14,-.46],[0,-.49],
  [-.14,-.46],[-.27,-.37],[-.37,-.22],[-.6,.21],[-.63,.34],
  [-.61,.44],[-.54,.49],[-.46,.47],[-.36,.38],[-.255,.36],
  [-.24,.51],[-.19,.62],[-.1,.7]
]
const rex=T.ShapeUtils.triangulateShape(outline.map(([x,z])=>new T.Vector2(x,z)),[])
  .map(face=>face.flatMap(i=>outline[i]))
const capacity=48,maxVertices=Math.max(bird.length,rex.length)*3
export function birdTrail(scene:T.Scene,root:T.Group){
  let batch:ReturnType<typeof createBatch>|undefined
  function createBatch(){
    const geometry=new T.BufferGeometry()
    const points=new T.BufferAttribute(new Float32Array(capacity*maxVertices*3),3)
    const colors=new T.BufferAttribute(new Float32Array(capacity*maxVertices*4),4)
    geometry.setAttribute('position',points)
    geometry.setAttribute('color',colors)
    const mesh=new T.Mesh(geometry,new T.MeshBasicMaterial({
      transparent:true,vertexColors:true,side:T.DoubleSide,depthWrite:false,forceSinglePass:true
    }))
    mesh.frustumCulled=false
    mesh.visible=false
    scene.add(mesh)
    return {mesh,points,colors}
  }
  let toes=bird,vertices=bird.length*3
  let style:Skin['footprint'],legs:Stride[]=[]
  let lastBonus=0,last=NaN,previousTime=-Infinity,next=0,count=0
  const born=new Float64Array(capacity),point=new T.Vector3()
  function clear(){
    last=NaN
    previousTime=-Infinity
    next=count=0
    if(batch)batch.mesh.visible=false
  }
  function fit(skin?:Skin){
    clear()
    style=skin?.footprint
    legs=[]
    if(!style)return
    toes=style.kind==='rex'?rex:bird
    vertices=toes.length*3
    batch??=createBatch()
    batch.mesh.material.color.set(style.color)
    const unique=new Map<string,Stride>()
    for(const {motion,mirror} of skin?.shell??[]){
      if(motion?.kind!=='stride')continue
      const [x,y,z]=motion.pivot
      for(const side of mirror?[1,-1]:[1]){
        const leg:Stride={...motion,pivot:[side*x,y,z]}
        unique.set(JSON.stringify(leg),leg)
      }
    }
    legs=[...unique.values()]
  }
  function draw(distance:number,time:number,grounded:boolean,bonus=0){
    if(!style||!batch)return
    if(time<previousTime||time-previousTime>.5||distance<last)clear()
    const {mesh,points,colors}=batch
    const {scale,fade}=style
    if(grounded&&time>previousTime&&distance>last){
      for(const {pivot:[x,y,z],phase,strideLength,angle,fast} of legs){
        const cycle=(distance+(fast?bonus:0))/strideLength+phase
        if(Math.floor(cycle)<=Math.floor((last+(fast?lastBonus:0))/strideLength+phase))continue
        const contact=z+y*Math.sin(angle)-(cycle-Math.floor(cycle))*strideLength
        let index=next*vertices
        for(const toe of toes)for(let j=0;j<6;j+=2){
          point.set(x+scale*toe[j],.075,contact+scale*toe[j+1]).applyQuaternion(root.quaternion).add(root.position)
          points.setXYZ(index++,point.x,point.y,point.z)
        }
        points.needsUpdate=true
        born[next]=time
        next=(next+1)%capacity
        count=Math.min(capacity,count+1)
      }
    }
    previousTime=time
    lastBonus=bonus
    last=grounded?distance:NaN
    mesh.visible=false
    for(let i=0;i<count;i++){
      const alpha=.88*Math.max(0,1-(time-born[i])/fade)
      if(alpha>0)mesh.visible=true
      for(let j=0;j<vertices;j++)colors.setXYZW(i*vertices+j,1,1,1,alpha)
    }
    if(mesh.visible){
      mesh.geometry.setDrawRange(0,count*vertices)
      colors.needsUpdate=true
    }else next=count=0
  }
  return {fit,draw,clear,get enabled(){return !!style}}
}
