function smoothstep(x:number,min:number,max:number){
  if(x<=min)return 0
  if(x>=max)return 1
  const t=(x-min)/(max-min)
  return t*t*(3-2*t)
}

// Local +Z runs from the grid toward the bridge. Keep both shoulders on
// the level crown and taper the hillsides down to the factory lots.
export function plateauHeight(z:number,x:number){
  // The south landing curves around a grassy knoll inside the bend.
  if(x<-280 && x>-324 && z>410 && z<468){
    const radius=Math.hypot((z-439)/26,(x+302+.16*(z-439))/18)
    return 8*(1-smoothstep(radius,0,1))
  }
  if(z<=72||z>=460||x<=-98||x>=108)return 0
  const rise=smoothstep(z,72,160)
  const fall=1-smoothstep(z,364,456)
  const spread=smoothstep(z,147,216)*(1-smoothstep(z,306,373))
  const shoulder=16+(x>0?67*spread:0)+22*smoothstep(z,373,405)
  const slope=1-smoothstep(Math.abs(x),shoulder,shoulder+24)
  return 13*rise*fall*slope
}

export function plateauProfile(z:number,x:number,yaw:number){
  const dz=Math.cos(yaw),dx=Math.sin(yaw)
  const grade=(plateauHeight(z+dz,x+dx)-plateauHeight(z-dz,x-dx))/2
  return {height:plateauHeight(z,x),pitch:Math.atan(grade)}
}
