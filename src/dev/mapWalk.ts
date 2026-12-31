// Development page: fly freely through a map, lit as in a race. The address keeps the view, so it can be shared.
import * as T from 'three'
import {currentTrack} from '../game/track'
import {cityTracks,cityIds,type TrackId} from '../game/cityTracks'
import {forestCourse} from '../../rulesets/v26/course'
import {buildMap} from '../rendering/maps/buildMap'

const builders:Record<TrackId,(scene:T.Scene)=>Promise<unknown>>={
  'industrial-a':async scene=>(await import('../rendering/maps/industrialA')).buildIndustrialA(scene,'race'),
  'coast-b':async scene=>(await import('../rendering/maps/coast')).buildCoast(scene,'race'),
  'night-market-c':async scene=>(await import('../rendering/maps/nightMarket')).buildNightMarket(scene,'race')
}
const element=<E extends HTMLElement>(id:string)=>document.getElementById(id) as E
const info=element('info'),fogButton=element('fog'),copyButton=element('copy')
const query=new URLSearchParams(location.search)
const city=cityIds.find(id=>id===query.get('map'))
const course=city?cityTracks[city].course:forestCourse
for(const id of ['forest',...cityIds] as const){
  const button=document.createElement('button')
  button.textContent=id==='forest'?currentTrack.name:cityTracks[id].name
  button.setAttribute('aria-pressed',String(id===(city??'forest')))
  button.onclick=()=>{location.search='?map='+id}
  element('maps').append(button)
}

const renderer=new T.WebGLRenderer({antialias:true})
document.body.prepend(renderer.domElement)
const canvas=renderer.domElement
const scene=new T.Scene(),camera=new T.PerspectiveCamera(54,1,.08,600)
camera.rotation.order='YXZ'
const sun=new T.DirectionalLight(0xfff0d3,2.1)
sun.position.set(50,75,32)
scene.add(sun,new T.HemisphereLight(0xfffaff,0xc7c3d9,1.85))
function resize(){
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.75))
  renderer.setSize(innerWidth,innerHeight)
  camera.aspect=innerWidth/innerHeight
  camera.updateProjectionMatrix()
}
resize()
addEventListener('resize',resize)

function home(){
  const start=course.pose(0,0)
  camera.position.set(start.x-16*Math.sin(start.yaw),start.height+5,start.z-16*Math.cos(start.yaw))
  camera.rotation.set(-.1,start.yaw+Math.PI,0)
}
home()
const view=query.get('view')?.split(',').map(Number)
if(view?.length===5 && view.every(Number.isFinite)){
  camera.position.set(view[0],view[1],view[2])
  camera.rotation.set(view[3],view[4],0)
}
element('home').onclick=home

let speed=20
const keys=new Set<string>()
// Key positions, so a Chinese input method does not get in the way.
const controls=['KeyW','KeyA','KeyS','KeyD','KeyQ','KeyE','ShiftLeft','ShiftRight','ArrowUp','ArrowDown','ArrowLeft','ArrowRight']
addEventListener('keydown',event=>{
  if(event.ctrlKey || event.metaKey || event.altKey || !controls.includes(event.code))return
  keys.add(event.code)
  event.preventDefault()
})
addEventListener('keyup',event=>keys.delete(event.code))
addEventListener('blur',()=>keys.clear())
canvas.addEventListener('pointerdown',event=>canvas.setPointerCapture(event.pointerId))
canvas.addEventListener('pointermove',event=>{
  if(!canvas.hasPointerCapture(event.pointerId))return
  camera.rotation.y-=event.movementX*.003
  camera.rotation.x=T.MathUtils.clamp(camera.rotation.x-event.movementY*.003,-1.55,1.55)
})
canvas.addEventListener('wheel',event=>{
  event.preventDefault()
  speed=T.MathUtils.clamp(speed*(event.deltaY<0?1.2:1/1.2),1,200)
},{passive:false})

// Only the free view may switch the fog off, to see a whole map from above.
let fog:T.Scene['fog']=null
function showFog(on:boolean){
  scene.fog=on?fog:null
  camera.far=on?600:3000
  camera.updateProjectionMatrix()
  fogButton.setAttribute('aria-pressed',String(on))
}
fogButton.onclick=()=>showFog(!scene.fog)
copyButton.onclick=async()=>{
  saveView()
  const copied=await navigator.clipboard.writeText(location.href).then(()=>true,()=>false)
  copyButton.textContent=copied?'已複製':'複製失敗，請複製網址列'
  setTimeout(()=>{copyButton.textContent='複製這個視角'},1500)
}
function saveView(){
  const {position:p,rotation:r}=camera
  const place=[p.x,p.y,p.z].map(n=>n.toFixed(1)),turn=[r.x,r.y].map(n=>n.toFixed(3))
  history.replaceState(null,'',`?map=${city??'forest'}&view=${[...place,...turn].join(',')}`)
}

const map=new T.Scene()
try{
  if(city){
    map.background=new T.Color(0x9dd8ef)
    map.fog=new T.Fog(0xaed9ea,250,580)
    await builders[city](map)
  }else{
    // A camera on the ground keeps the start gate shown, with its lamps green.
    (await buildMap(map,currentTrack))(0,new T.PerspectiveCamera())
  }
}catch(error){
  info.textContent='地圖載入失敗，請重新整理'
  throw error
}
scene.add(map)
scene.background=map.background
fog=map.fog
showFog(true)

const held=(...codes:string[])=>Number(codes.some(code=>keys.has(code)))
const move=new T.Vector3()
let last=performance.now(),noted=0,saved=''
renderer.setAnimationLoop(now=>{
  const dt=Math.min(.1,(now-last)/1000)
  last=now
  move.set(held('KeyD','ArrowRight')-held('KeyA','ArrowLeft'),0,held('KeyS','ArrowDown')-held('KeyW','ArrowUp'))
    .applyQuaternion(camera.quaternion)
  move.y+=held('KeyE')-held('KeyQ')
  if(move.lengthSq())camera.position.addScaledVector(move.normalize(),speed*dt*(held('ShiftLeft','ShiftRight')?4:1))
  if(now-noted>500){
    noted=now
    const {x,y,z}=camera.position
    info.textContent=`x ${x.toFixed(0)}　高 ${y.toFixed(1)}　z ${z.toFixed(0)}　｜　速度 ${speed.toFixed(0)} m/s`
    const current=[x,y,z,camera.rotation.x,camera.rotation.y].join()
    if(current!==saved){saveView();saved=current}
  }
  renderer.render(scene,camera)
})
