type Point=readonly [z:number,x:number]
type Curve=readonly [Point,Point,Point]

// Open roads clamp at their connectors. A closed circuit must explicitly join them.
export function section(start:Point,curves:Curve[],width=15){
  const points=[start],distance=[0]
  let length=0
  for(const [b,c,d] of curves){
    const a=points.at(-1)!
    for(let i=1;i<=80;i++){
      const t=i/80,u=1-t
      const coord=(j:number)=>u**3*a[j]+3*u*u*t*b[j]+3*u*t*t*c[j]+t**3*d[j]
      const next:Point=[coord(0),coord(1)],prev=points.at(-1)!
      length+=Math.hypot(next[0]-prev[0],next[1]-prev[1])
      points.push(next)
      distance.push(length)
    }
  }
  function sample(d:number,offset=0){
    d=Math.max(0,Math.min(d,length))
    let lo=0,hi=points.length-1
    while(hi-lo>1){
      const mid=(lo+hi)>>1
      if(distance[mid]<d)lo=mid
      else hi=mid
    }
    const [z,x]=points[lo],dz=points[hi][0]-z,dx=points[hi][1]-x
    const t=(d-distance[lo])/(distance[hi]-distance[lo]),yaw=Math.atan2(dx,dz)
    return {x:x+t*dx+offset*Math.cos(yaw),z:z+t*dz-offset*Math.sin(yaw),yaw}
  }
  return {width,length,lanes:width===15?[-4.8,-1.6,1.6,4.8]:[0],sample,points}
}
