import * as T from 'three'
import {OrbitControls} from 'three/examples/jsm/controls/OrbitControls.js'
import {bridgeProfile} from '../game/industrialLoop'
import {coastLoop as map} from '../game/coast'
import {bridges} from '../game/coast'
import {buildCoast,coastPoint} from '../rendering/maps/coast'
import type {Road} from '../rendering/maps/road'

const renderer=new T.WebGLRenderer({antialias:true})
renderer.setPixelRatio(Math.min(devicePixelRatio,2))
renderer.shadowMap.enabled=true
renderer.shadowMap.type=T.PCFSoftShadowMap
document.body.append(renderer.domElement)
const scene=new T.Scene()
scene.background=new T.Color(0x162733)
const camera=new T.PerspectiveCamera(38,1,2,2600)
const controls=new OrbitControls(camera,renderer.domElement)
controls.maxPolarAngle=1.45
const sun=new T.DirectionalLight(0xfff4dd,2)
sun.position.set(-360,300,1520)
sun.target.position.set(-195,0,1300)
sun.castShadow=true
sun.shadow.mapSize.set(4096,4096)
Object.assign(sun.shadow.camera,{left:-420,right:420,top:420,bottom:-420,far:1000})
sun.shadow.normalBias=.12
scene.add(sun,sun.target,new T.HemisphereLight(0xfffaff,0xd8e9f3,1.65))
const info=document.querySelector<HTMLElement>('#info')!
const buttons=[...document.querySelectorAll<HTMLButtonElement>('[data-view]')]
const pause=document.querySelector<HTMLButtonElement>('#pause')!
const follow=6
let view=0,paused=false

// Where each view looks, how far away it stands and from which side: [z, x, height, distance, bearing, pitch].
const views=[
  [1300,-205,0,1220,-90,60],[1320,60,2,190,52,30],[1505,-172,12,270,22,20],[1500,85,12,230,40,20],
  [1470,-300,2,300,-40,28],[1331,-362,2,190,-62,28],[0,0,0,0,0,0],[1335,-60,2,270,-70,38],[958,-160,3,200,205,30],[1185,-185,0,175,-75,42]
]
function focus(index:number){
  view=index
  controls.enabled=view!==follow
  buttons.forEach((button,i)=>button.setAttribute('aria-pressed',String(i===index)))
  if(view===follow)return
  const [z,x,y,reach,bearing,pitch]=views[view]
  const distance=reach*Math.max(1,1.62/camera.aspect)
  const turn=T.MathUtils.degToRad(bearing),tilt=T.MathUtils.degToRad(pitch)
  controls.target.set(x,y,z)
  // Bearing 90 stands to the north, looking south.
  camera.position.set(x+distance*Math.cos(tilt)*Math.sin(turn),y+distance*Math.sin(tilt),z+distance*Math.cos(tilt)*Math.cos(turn))
  controls.update()
}

// Visual tour only. No race rule consumes these positions.
const speed=23,stopSeconds=2
const routes:Road[][]=map.laps
const lengths=routes.map(route=>route.reduce((sum,road)=>sum+road.length,0))
function startOf(route:Road[],road:Road){
  return route.slice(0,route.indexOf(road)).reduce((sum,leg)=>sum+leg.length,0)
}
const pitStop=startOf(routes[1],map.roads.pit)+map.roads.pit.length/2
const tour=[0,1,2,3].map(i=>({d:70-i*8,rest:0}))
function gather(road:Road,before:number){
  tour.forEach((car,i)=>{car.d=Math.max(0,startOf(routes[i],road)-before-i*8);car.rest=0})
}
// Some views start just before the moment they are there to show.
const cues:Record<number,()=>void>={
  1:()=>{tour[3].d=startOf(routes[3],map.jump)-22},
  2:()=>gather(map.roads.cliff,40),
  4:()=>gather(map.roads.headland,20),
  5:()=>{tour[1].d=pitStop-75;tour[1].rest=0}
}
buttons.forEach((button,i)=>button.onclick=()=>{cues[i]?.();focus(i)})
pause.onclick=()=>{paused=!paused;pause.textContent=paused?'繼續':'暫停'}
function resize(){
  renderer.setSize(innerWidth,innerHeight)
  camera.aspect=innerWidth/innerHeight
  camera.updateProjectionMatrix()
  focus(view)
}
window.addEventListener('resize',resize)
resize()

function advance(seconds:number){
  tour.forEach((car,i)=>{
    if(car.rest>0){
      car.rest-=seconds
      return
    }
    const next=car.d+speed*seconds
    if(i===1&&car.d<pitStop&&next>=pitStop)car.rest=stopSeconds
    car.d=next%lengths[i]
  })
}
function pose(i:number){
  let d=tour[i].d
  for(const road of routes[i]){
    if(d<=road.length){
      const lane=[4.8,-4.8,1.6,-1.6][i]
      const offset=road.lanes.length===2?lane-Math.sign(lane)*3.2
        :road===map.roads.pit?lane*(1-T.MathUtils.smoothstep(Math.min(d,road.length-d),0,16)):lane
      const point=coastPoint(road,d,offset),t=d/road.length
      if(road===map.jump)return {...point,y:7*Math.sin(t*Math.PI),pitch:.4*Math.cos(t*Math.PI)}
      const {height,pitch}=(bridges as readonly Road[]).includes(road)?bridgeProfile(d):{height:0,pitch:0}
      return {...point,y:height,pitch}
    }
    d-=road.length
  }
}
async function start(){
  const {cars}=await buildCoast(scene)
  const summary='懸崖高架 '+Math.round(map.roads.cliff.length)+' m　／　單圈 '+Math.round(lengths[0])+' m'
  info.textContent=summary
  let last=performance.now()
  renderer.setAnimationLoop(now=>{
    const seconds=Math.min(100,now-last)/1000
    last=now
    if(!paused)advance(seconds)
    cars.forEach((car,i)=>{
      const pos=pose(i)
      car.visible=!!pos
      if(!pos)return
      car.position.set(pos.x,pos.y+.05,pos.z)
      car.rotation.set(-pos.pitch,pos.yaw,0,'YXZ')
      if(view===follow&&i===1){
        camera.position.set(pos.x-19*Math.sin(pos.yaw)+7*Math.cos(pos.yaw),13+pos.y,pos.z-19*Math.cos(pos.yaw)-7*Math.sin(pos.yaw))
        camera.lookAt(pos.x,pos.y+2,pos.z)
      }
    })
    info.textContent=tour[1].rest>0?'補給中　／　示範停留 2 秒':summary
    renderer.render(scene,camera)
  })
}
start().catch(error=>{info.textContent='載入失敗，請檢查素材';console.error(error)})
