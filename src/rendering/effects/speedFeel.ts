import * as T from 'three'

// How the chase view shows speed. Only for show: everything follows the car's own speed in m/s.
const slow=12,fast=39
const ease=(v:number,from:number,to:number)=>{
  const t=Math.min(1,Math.max(0,(v-from)/(to-from)))
  return t*t*(3-2*t)
}
// Radial blur at the edges of the chase view, 0 to 1. Tune these after looking at screenshots.
export const blurFrom=14 // m/s where the edges start to blur
export const blurCruise=.8 // blur at top speed without a dash; a full dash always reaches 1
export const vignetteMax=.3 // darkening of the corners at full blur, kept faint
// Inside this share of the way from the centre to a corner the picture stays sharp: clearRadius in
// normal driving, narrowing to dashClearRadius at a full dash so more of the surroundings blurs.
export const clearRadius=.3
export const dashClearRadius=.15
// dash is the strength of a dash or rush, 0 to 1. gentle is for players who asked for less motion.
export function chaseFeel(v:number,dash:number,gentle=false){
  const pace=ease(v,slow,fast)
  if(gentle)return {fov:62,height:1,edge:0,wind:0,tremble:0,blur:0,vignette:0,clear:clearRadius}
  const rush=Math.min(1,Math.max(0,dash))
  const cruise=blurCruise*ease(v,blurFrom,fast),blur=cruise+(1-cruise)*rush
  return {
    fov:58+17*pace+9*dash,
    // The closer to the road, the faster it streams by.
    height:1-.24*pace,
    // Lines at the edge of the screen: faint near top speed, full in a dash.
    edge:Math.max(dash,.3*ease(v,28,fast)),
    wind:ease(v,14,34),
    tremble:.012*ease(v,30,fast)+.03*dash,
    blur,
    vignette:vignetteMax*blur,
    clear:clearRadius+(dashClearRadius-clearRadius)*rush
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
