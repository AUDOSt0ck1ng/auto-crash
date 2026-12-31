import * as T from 'three'
import {mesh,box,white,dark,type Color} from '../primitives.ts'

export type Road={length:number,width:number,lanes:readonly number[],sample:(d:number,x:number)=>{x:number,z:number,yaw:number}}
export type Pit={start:number,inlet:number,outlet:number,end:number}

export function roadSegments(length:number){
  const count=Math.ceil(length/2)
  return {count,segment:length/count}
}

export function buildRoad(world:T.Group,{length,width,lanes,sample}:Road,pit?:Pit){
  const {count,segment}=roadSegments(length)
  const dividers=lanes.slice(1).map((x,i)=>(lanes[i]+x)/2)
  const tiles=2*Math.floor(width-1)
  function strip(d:number,x:number,w:number,h:number,l:number,color:Color,y=0){
    if(l===segment){
      // Adjacent strips share their exact end points, including on bends.
      const g=new T.BoxGeometry(w,h,l)
      const p=g.attributes.position
      for(let i=0;i<p.count;i++){
        const edge=sample((d+(p.getZ(i)>0?segment:0))%length,x+p.getX(i))
        p.setXYZ(i,edge.x,p.getY(i),edge.z)
      }
      g.computeVertexNormals()
      mesh(world,g,color,0,y,0)
      return
    }
    const pos=sample(d,x)
    box(world,color,pos.x,y,pos.z,w,h,l).rotation.y=pos.yaw
  }
  for(let i=0;i<count;i++){
    const d=i*length/count
    strip(d,0,width,.1,segment,0x59637a)
    for(const s of [-1,1]){
      if(pit && s===1 && ((d+.01>=pit.start && d+.01<pit.inlet)||(d+.01>=pit.outlet && d+.01<pit.end)))continue
      strip(d,s*(width/2-.05),.82,.15,segment,i%2?white:0xf44638)
      strip(d,s*(width/2+2),.5,1,segment,i%10<5?0x294569:0x557394,.45)
      if(i%6===0) strip(d,s*(width/2+2),.55,1.4,.55,white,.7)
    }
    if(i%4===0) for(const x of dividers)strip(d,x,.12,.02,3,0xbac4ce,.055)
  }
  for(let i=0;i<tiles;i++)for(let j=0;j<2;j++)
    strip(.25+j*.5,(i-(tiles-1)/2)*.5,.5,.02,.5,(i+j)%2?dark:white,.07)
}
