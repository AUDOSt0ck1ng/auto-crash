import * as T from 'three'

// Local +Z runs from the grid toward the bridge. Keep both shoulders on
// the level crown and taper the hillsides down to the factory lots.
export function plateauHeight(z:number,x:number){
  // The south landing curves around a grassy knoll inside the bend.
  if(x<-280 && x>-324 && z>410 && z<468){
    const radius=Math.hypot((z-439)/26,(x+302+.16*(z-439))/18)
    return 8*(1-T.MathUtils.smoothstep(radius,0,1))
  }
  if(z<=72||z>=460||x<=-98||x>=108)return 0
  const rise=T.MathUtils.smoothstep(z,72,160)
  const fall=1-T.MathUtils.smoothstep(z,364,456)
  const spread=T.MathUtils.smoothstep(z,147,216)*(1-T.MathUtils.smoothstep(z,306,373))
  const shoulder=16+(x>0?67*spread:0)+22*T.MathUtils.smoothstep(z,373,405)
  const slope=1-T.MathUtils.smoothstep(Math.abs(x),shoulder,shoulder+24)
  return 13*rise*fall*slope
}

export function plateauProfile(z:number,x:number,yaw:number){
  const dz=Math.cos(yaw),dx=Math.sin(yaw)
  const grade=(plateauHeight(z+dz,x+dx)-plateauHeight(z-dz,x-dx))/2
  return {height:plateauHeight(z,x),pitch:Math.atan(grade)}
}

export function shapeGround(geometry:T.PlaneGeometry){
  const pos=geometry.attributes.position
  const colors=[]
  for(let i=0;i<pos.count;i++){
    const z=pos.getX(i)+255,x=pos.getY(i)-120
    const height=plateauHeight(z,x)
    pos.setZ(i,height)
    const grade=Math.abs(plateauHeight(z,x+1)-plateauHeight(z,x-1))/2
    const shade=T.MathUtils.smoothstep(grade,.04,.65)
    colors.push(1-.27*shade,1-.38*shade,1-.52*shade)
  }
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  geometry.computeVertexNormals()
}
