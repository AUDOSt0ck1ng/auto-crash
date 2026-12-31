import * as T from 'three'
import {OrbitControls} from 'three/examples/jsm/controls/OrbitControls.js'
import {bridgeProfile,industrialLoop as map} from '../game/industrialLoop'
import {plateauProfile} from '../rendering/maps/industrialTerrain'
import {buildIndustrialA,previewPoint} from '../rendering/maps/industrialA'
import type {Road} from '../rendering/maps/road'

const renderer=new T.WebGLRenderer({antialias:true})
renderer.setPixelRatio(Math.min(devicePixelRatio,2))
renderer.shadowMap.enabled=true
renderer.shadowMap.type=T.PCFSoftShadowMap
document.body.append(renderer.domElement)
const scene=new T.Scene()
scene.background=new T.Color(0x162733)
const camera=new T.PerspectiveCamera(38,1,.3,1800)
const controls=new OrbitControls(camera,renderer.domElement)
controls.maxPolarAngle=1.45
const sun=new T.DirectionalLight(0xfff4dd,2)
sun.position.set(-120,280,140)
sun.target.position.z=255
sun.castShadow=true
sun.shadow.mapSize.set(2048,2048)
Object.assign(sun.shadow.camera,{left:-330,right:330,top:330,bottom:-330,far:800})
sun.shadow.normalBias=.12
scene.add(sun,sun.target,new T.HemisphereLight(0xfffaff,0xd8e9f3,1.65))
const info=document.querySelector<HTMLElement>('#info')!
const buttons=[...document.querySelectorAll('button')]
let view=0,paused=false,elapsed=2
function focus(index:number){
  view=index
  controls.enabled=view!==4
  const [z,x,span]=[[245,-152,665],[250,0,275],[262,24,148],[210,-290,158],[0,0,0],[434,-175,440],[205,-171,373],[468,-64,266]][view]
  const distance=span/Math.min(camera.aspect,view===0?1.03:view===5?1.07:1.75)/.67
  camera.position.set(x-distance*.49,distance*.87,z)
  controls.target.set(x,0,z)
  if(view===1||view===2){
    controls.target.y=13
    camera.position.y+=13
    if(view===1){
      camera.position.set(-distance*.83,distance*.52+13,z-distance*.2)
      controls.target.z=251
    }
  }
  if(view===3){
    camera.position.set(x+distance*.53,distance*.85,z)
  }
  if(view===6){
    camera.position.set(x-distance*.72,distance*.69,z-distance*.19)
  }
  if(view===5){
    const range=198/Math.min(camera.aspect,2.1)/.67
    controls.target.set(-183,10,449)
    camera.position.set(-183,10+range*.45,449+range*.9)
  }
  controls.update()
  buttons.slice(0,8).forEach((b,i)=>b.setAttribute('aria-pressed',String(i===index)))
}
buttons.forEach((button,i)=>button.onclick=()=>{
  if(i<8){
    if(i===1)elapsed=r.entry.length/speed-1
    if(i===2)elapsed=delay[3]+map.jump.sample(0).z/speed-.65
    if(i===3)elapsed=43+(pitStop/speed-stopTime[1])-1
    if(i===5)elapsed=19
    if(i===7)elapsed=delay[1]+(pitStop-r.pit.length/2-r.quay.length-r.apron.length-r.bridge.length-r.turn.length)/speed
    focus(i)
  }
  else{paused=!paused;button.textContent=paused?'繼續':'暫停'}
})
function resize(){
  renderer.setSize(innerWidth,innerHeight)
  camera.aspect=innerWidth/innerHeight
  camera.updateProjectionMatrix()
  focus(view)
}
window.addEventListener('resize',resize)
resize()

// Visual tour only. The published race rules never consume these positions.
const r=map.roads
const routes:Road[][]=map.laps
const lengths=routes.map(route=>route.reduce((total,road)=>total+road.length,0))
const pitStop=lengths[1]-r.home.length-r.pit.length/2
const speed=23,stopSeconds=2
const delay=[0,.35,.7,1.05]
const cycles=lengths.map((l,i)=>l/speed+(i===1?stopSeconds:0))
const stopTime=routes.map(route=>
  (route.slice(0,route.indexOf(r.bridge)).reduce((d,road)=>d+road.length,0)+17)/speed)
// A car admitted before the warning must clear the far gate before it lowers.
function travelTime(i:number,clock:number){
  let start=delay[i]
  while(clock>=start+stopTime[i]){
    const arrival=start+stopTime[i]
    const phase=arrival%96
    const release=phase>=14&&phase<43?43:phase>=50&&phase<77?77:phase
    const hold=release-phase
    if(clock<arrival+hold)return stopTime[i]
    start+=hold
    if(clock<start+cycles[i])break
    start+=cycles[i]
  }
  return T.MathUtils.euclideanModulo(clock-start,cycles[i])
}
function pose(index:number,time:number){
  const wait=index===1?T.MathUtils.clamp(time-pitStop/speed,0,stopSeconds):0
  let d=(time-wait)*speed
  for(const road of routes[index]){
    if(d<=road.length){
      const lane=[4.8,-4.8,1.6,-1.6][index]
      const t=d/road.length
      const offset=road===r.upper?lane-3.2
        :road.lanes.length===2?lane+3.2
        :road===r.pit?lane*(1-T.MathUtils.smoothstep(Math.min(d,road.length-d),0,16)):lane
      const point=previewPoint(road,d,offset)
      const {height,pitch}=road===r.bridge?bridgeProfile(d):plateauProfile(point.z,point.x,point.yaw)
      const y=height+(road===map.jump?7*Math.sin(t*Math.PI):0)
      return {...point,y,pitch,waiting:wait>0&&wait<stopSeconds}
    }
    d-=road.length
  }
}
async function start(){
  const {cars,animateBridge}=await buildIndustrialA(scene)
  const summary='A–C 大橋 '+Math.round(r.bridge.length)+' m　／　綠車單圈 '+Math.round(lengths[1])+' m'
  info.textContent=summary
  let last=performance.now()
  renderer.setAnimationLoop(now=>{
    if(!paused)elapsed+=Math.min(100,now-last)/1000
    last=now
    const lift=animateBridge(elapsed)
    cars.forEach((car,i)=>{
      const time=travelTime(i,elapsed)
      const pos=pose(i,time)
      car.visible=!!pos
      if(!pos)return
      car.position.set(pos.x,pos.y+.05,pos.z)
      car.rotation.set(-pos.pitch,pos.yaw,0,'YXZ')
      if(i===1){
        info.textContent=view===5&&lift>0?'雙葉開合橋　／　'+Math.round(lift*75)+'°':time===stopTime[i]?'貨船通行　／　橋頭停等':pos.waiting?'補給中　／　示範停留 2 秒':summary
      }
      if(view===4&&i===1){
        camera.position.set(pos.x-20*Math.sin(pos.yaw)-13,30+pos.y,pos.z-20*Math.cos(pos.yaw)-9)
        camera.lookAt(pos.x,pos.y,pos.z)
      }
    })
    renderer.render(scene,camera)
  })
}
start().catch(error=>{info.textContent='載入失敗，請檢查素材';console.error(error)})
