import * as T from 'three'

// How the chase view shows speed. Only for show: everything follows the car's own speed in m/s.
const slow=12,fast=39
const ease=(v:number,from:number,to:number)=>{
  const t=Math.min(1,Math.max(0,(v-from)/(to-from)))
  return t*t*(3-2*t)
}
// dash is the strength of a dash or rush, 0 to 1. gentle is for players who asked for less motion.
export function chaseFeel(v:number,dash:number,gentle=false){
  const pace=ease(v,slow,fast)
  if(gentle)return {fov:62,height:1,edge:0,wind:0,tremble:0}
  return {
    fov:58+17*pace+9*dash,
    // The closer to the road, the faster it streams by.
    height:1-.24*pace,
    // Lines at the edge of the screen: faint near top speed, full in a dash.
    edge:Math.max(dash,.3*ease(v,28,fast)),
    wind:ease(v,14,34),
    tremble:.012*ease(v,30,fast)+.03*dash
  }
}
// Metres the camera falls back as the car surges ahead, or closes up under braking.
export function surge(v:number,lag:number){return Math.min(1.7,Math.max(-1,.13*(v-lag)))}

const count=64,spacing=1.9
const share=(n:number)=>{const s=Math.sin(n*127.1+311.7)*43758.5453;return s-Math.floor(s)}
// Streaks of air and grit that hang still over the road, so they pass at the speed of the car.
// at() gives a point on the road for metres ahead of the car and an offset across it.
export function windStreaks(scene:T.Scene){
  const mesh=new T.InstancedMesh(new T.BoxGeometry(1,1,1),
    new T.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:0,depthWrite:false,fog:false}),count)
  mesh.frustumCulled=false
  mesh.renderOrder=5
  mesh.visible=false
  scene.add(mesh)
  const spot=new T.Object3D()
  return (strength:number,d:number,v:number,at:(ahead:number,side:number)=>{pos:T.Vector3,yaw:number,pitch:number})=>{
    mesh.visible=strength>0
    if(!mesh.visible)return
    mesh.material.opacity=.5*strength
    const first=Math.floor(d/spacing)-4
    for(let i=0;i<count;i++){
      const slot=first+i,ahead=slot*spacing-d,low=slot%2===0
      // Grit skims the road all across it. Air runs along both sides, clear of the car.
      const side=low?-7+14*share(slot):(share(slot+.5)<.5?-1:1)*(2.6+5.4*share(slot))
      const {pos,yaw,pitch}=at(ahead,side)
      // Grow in from the far end instead of popping up.
      const near=Math.min(1,(count*spacing-4*spacing-ahead)/40)
      spot.position.copy(pos)
      spot.position.y+=low?.07:.7+2.9*share(slot+.25)
      spot.rotation.set(-pitch,yaw,0,'YXZ')
      spot.scale.set((low?.05:.028)*near,low?.01:.028*near,Math.max(.2,(low?.05:.085)*v))
      spot.updateMatrix()
      mesh.setMatrixAt(i,spot.matrix)
    }
    mesh.instanceMatrix.needsUpdate=true
  }
}
