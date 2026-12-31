import * as T from 'three'
import {OrbitControls} from 'three/examples/jsm/controls/OrbitControls.js'
import {bridgeProfile} from '../game/industrialLoop'
import {bridges,nightMarket as map} from '../game/nightMarket'
import {plateauProfile} from '../rendering/maps/industrialTerrain'
import {bridgeHeld,buildNightMarket,marketPoint,shipCycle} from '../rendering/maps/nightMarket'
import type {Road} from '../rendering/maps/road'

const renderer=new T.WebGLRenderer({antialias:true})
renderer.setPixelRatio(Math.min(devicePixelRatio,2))
renderer.shadowMap.enabled=true
renderer.shadowMap.type=T.PCFSoftShadowMap
renderer.localClippingEnabled=true
document.body.append(renderer.domElement)
const scene=new T.Scene()
const camera=new T.PerspectiveCamera(38,1,2,2400)
const controls=new OrbitControls(camera,renderer.domElement)
controls.maxPolarAngle=1.45
const sun=new T.DirectionalLight(0xfff4dd,2)
sun.position.set(-285,280,620)
sun.target.position.set(-165,0,735)
sun.castShadow=true
sun.shadow.mapSize.set(4096,4096)
Object.assign(sun.shadow.camera,{left:-390,right:390,top:390,bottom:-390,far:900})
sun.shadow.normalBias=.12
const sky=new T.HemisphereLight(0xfffaff,0xd8e9f3,1.65)
scene.add(sun,sun.target,sky)
const info=document.querySelector<HTMLElement>('#info')!
const buttons=[...document.querySelectorAll<HTMLButtonElement>('[data-view]')]
const pause=document.querySelector<HTMLButtonElement>('#pause')!
const nightButton=document.querySelector<HTMLButtonElement>('#night')!
const follow=4
let view=0,paused=false,elapsed=34,freight=0

// Where each view looks, how far away it stands and from which side: [z, x, height, distance, bearing, pitch].
const views=[
  [735,-185,0,1010,-90,62],[764,-322,2,150,58,32],[763,-306,5,92,68,24],[592,-358,4,125,68,30],[0,0,0,0,0,0],
  [761,-8,10,235,-62,24],[846,-52,6,165,-48,30],[800,-196,2,250,-128,27],[650,-18,6,210,-68,32],[958,-160,3,200,205,30]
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
// Some views start just before the moment they are there to show.
const cues:Record<number,()=>void>={
  2:()=>{tour[3].d=startOf(routes[3],map.jump)-22},
  3:()=>{tour[1].d=pitStop-75;tour[1].rest=0},
  5:()=>{elapsed=1},
  7:()=>{elapsed=1}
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

// Visual tour only. No race rule consumes these positions.
const speed=23,stopSeconds=2
const routes:Road[][]=map.laps
const lengths=routes.map(route=>route.reduce((sum,road)=>sum+road.length,0))
function startOf(route:Road[],road:Road){
  return route.slice(0,route.indexOf(road)).reduce((sum,leg)=>sum+leg.length,0)
}
// Cars wait just short of the gates of the two bridges that open.
const holds=routes.map(route=>[bridges[0],bridges[2]].map(bridge=>startOf(route,bridge)+15))
const pitStop=startOf(routes[1],map.roads.pit)+map.roads.pit.length/2
const tour=[0,1,2,3].map(i=>({d:70-i*8,rest:0,waiting:false}))
function advance(seconds:number){
  tour.forEach((car,i)=>{
    car.waiting=false
    if(car.rest>0){
      car.rest-=seconds
      return
    }
    const next=car.d+speed*seconds
    if(holds[i].some((stop,k)=>car.d<=stop&&next>stop&&bridgeHeld(k,elapsed))){
      car.waiting=true
      return
    }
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
      const point=marketPoint(road,d,offset),t=d/road.length
      if(road===map.jump)return {...point,y:7*Math.sin(t*Math.PI),pitch:.4*Math.cos(t*Math.PI)}
      const {height,pitch}=bridges.some(bridge=>bridge===road)?bridgeProfile(d):plateauProfile(point.z,point.x,point.yaw)
      return {...point,y:height,pitch}
    }
    d-=road.length
  }
}
async function start(){
  const {cars,windows,pools,lanterns,driveTrucks,animateHarbour}=await buildNightMarket(scene)
  const summary='兩座開合橋　／　綠車單圈 '+Math.round(lengths[1])+' m'
  info.textContent=summary
  function setNight(on:boolean){
    nightButton.setAttribute('aria-pressed',String(on))
    scene.background=new T.Color(on?0x0a121f:0x162733)
    sun.color.setHex(on?0x7f9bd8:0xfff4dd)
    sun.intensity=on?.55:2
    sky.color.setHex(on?0x6d86c4:0xfffaff)
    sky.groundColor.setHex(on?0x4a4052:0xd8e9f3)
    sky.intensity=on?.8:1.65
    pools.visible=on
    for(const material of windows)material.emissive.setHex(on?0xffffff:0)
    // Paper lanterns read as red by day and light up after dark.
    lanterns.material.color.setHex(on?0xff6a3c:0xe2402c)
  }
  nightButton.onclick=()=>setNight(!pools.visible)
  setNight(false)
  let last=performance.now()
  renderer.setAnimationLoop(now=>{
    const seconds=Math.min(100,now-last)/1000
    last=now
    if(!paused){
      elapsed=(elapsed+seconds)%shipCycle
      advance(seconds)
      freight+=seconds
    }
    driveTrucks(freight)
    const lifts=animateHarbour(elapsed)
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
    const lifted=lifts.findIndex(lift=>lift>0)
    info.textContent=tour[1].waiting?'貨船通行　／　橋頭停等':tour[1].rest>0?'補給中　／　示範停留 2 秒'
      :lifted<0?summary:(lifted?'A–C 大橋':'港口大橋')+'開啟　／　'+Math.round(lifts[lifted]*75)+'°'
    renderer.render(scene,camera)
  })
}
start().catch(error=>{info.textContent='載入失敗，請檢查素材';console.error(error)})
