import * as T from 'three'
import {OrbitControls} from 'three/examples/jsm/controls/OrbitControls.js'
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js'
import {carShell} from '../rendering/vehicles/carShell'
const files=import.meta.glob<string>('../../assets/art/racing-kit/*.glb',{query:'?url',import:'default'})
const select=document.querySelector('select')!,input=document.querySelector('input')!,info=document.querySelector('div')!
for(const key of Object.keys(files))select.add(new Option(key.split('/').pop(),key))
const renderer=new T.WebGLRenderer({antialias:true})
document.body.append(renderer.domElement)
const scene=new T.Scene(),camera=new T.PerspectiveCamera(45,1,.02,2000)
scene.background=new T.Color(0x46617a)
const controls=new OrbitControls(camera,renderer.domElement)
const light=new T.DirectionalLight(0xffffff,2)
light.position.set(5,10,5)
const car=carShell('#ff4932','standard')
car.position.y=.11
for(const x of [-1,1])for(const z of [-1.03,1.03]){
  const wheel=new T.Mesh(new T.CylinderGeometry(.55,.55,.46,16),new T.MeshLambertMaterial({color:0x182035}))
  wheel.rotation.z=Math.PI/2
  wheel.position.set(x,.54,z)
  car.add(wheel)
}
scene.add(light,new T.HemisphereLight(0xffffff,0xbbcad7,1.8),new T.GridHelper(120,120),new T.AxesHelper(4),car)
const loader=new GLTFLoader()
let item:T.Group|undefined
function frame(){
  if(!item)return
  const scale=T.MathUtils.clamp(input.valueAsNumber||1,.1,100)
  item.scale.setScalar(scale)
  const box=new T.Box3().setFromObject(item,true),size=box.getSize(new T.Vector3())
  car.position.set(box.min.x-2,.11,(box.min.z+box.max.z)/2)
  let triangles=0
  const materials=new Set()
  item.traverse(m=>{
    if(m instanceof T.Mesh){
      triangles+=(m.geometry.index??m.geometry.attributes.position).count/3
      materials.add(m.material)
    }
  })
  info.textContent=size.toArray().map(x=>x.toFixed(2)).join(' × ')+' m · '+triangles+' 三角面 · '+materials.size+' 材質'
  box.expandByObject(car)
  box.getCenter(controls.target)
  const r=box.getSize(size).length()
  camera.position.copy(controls.target).addScaledVector(new T.Vector3(.65,.55,1),r*Math.max(1,1/camera.aspect))
  controls.update()
}
async function load(){
  const key=select.value
  const model=await loader.loadAsync(await files[key]())
  if(key!==select.value)return
  if(item){
    scene.remove(item)
    item.traverse(m=>{if(m instanceof T.Mesh){m.geometry.dispose();m.material.map?.dispose();m.material.dispose()}})
  }
  item=model.scene
  scene.add(item)
  frame()
}
function resize(){
  renderer.setSize(innerWidth,innerHeight)
  camera.aspect=innerWidth/innerHeight
  camera.updateProjectionMatrix()
}
select.onchange=load
input.onchange=frame
window.onresize=resize
resize()
load()
renderer.setAnimationLoop(()=>renderer.render(scene,camera))