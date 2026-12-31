import * as T from 'three'
import type {Smoke} from '../../garage/looks'

// Smoke that a skin asks for, one plume per pipe. The faster the car goes the further it is left behind.
// Everything follows the given time, so a paused or rewound replay draws the same picture.
const count=14

// Puff i, measured from the pipe: age runs from 0 when it leaves to 1 when it has faded away.
export function puffAt(i:number,time:number,speed:number,out=new T.Vector3()){
  const age=T.MathUtils.euclideanModulo(time*.9+i/count,1)
  const angle=i*2.4
  out.set(Math.sin(angle)*age*.3,.75*age+.12*age*Math.cos(angle),-(.35+Math.min(4,speed*.12))*age**1.3)
  return age
}

export function skinSmoke(root:T.Object3D,texture:T.Texture){
  const group=new T.Group()
  group.visible=false
  root.add(group)
  const puffs:T.Sprite[]=[]
  const at=new T.Vector3()
  let smoke:Smoke|undefined
  return {
    group,
    fit(next?:Smoke){
      smoke=next
      const wanted=next?count*(next.mirror?2:1):0
      while(puffs.length<wanted){
        const puff=new T.Sprite(new T.SpriteMaterial({map:texture,color:0xc4c7d0,transparent:true,depthWrite:false}))
        puffs.push(puff)
        group.add(puff)
      }
      puffs.forEach((puff,i)=>puff.visible=i<wanted)
      if(!next)group.visible=false
    },
    draw(time:number,speed:number){
      // A parked car does not smoke.
      const strength=T.MathUtils.smoothstep(speed,0,6)
      group.visible=!!smoke&&strength>0
      if(!smoke||!group.visible)return
      const {position:[x,y,z],mirror,scale=1}=smoke
      for(const [n,puff] of puffs.entries()){
        if(!puff.visible)break
        const side=mirror&&n>=count?-1:1
        // The second pipe puffs half a beat later.
        const age=puffAt(n%count,time+(side<0?.5/count:0),speed,at)
        puff.position.set(side*(x+at.x*scale),y+at.y*scale,z+at.z)
        puff.scale.setScalar((.3+1.15*age)*scale)
        puff.material.rotation=side*(n*2.4+age)
        puff.material.opacity=.8*strength*Math.min(1,age*12)*(1-age)**1.4
      }
    }
  }
}
