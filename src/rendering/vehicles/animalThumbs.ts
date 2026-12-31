import * as T from 'three'
import type {AnimalCard} from '../../garage/animalCard'
import {animalModel,freeModel} from './rider'

// Pictures of animals, all from the same side and in the same light. tools/pets/thumbs.mjs draws the built-in ones with this too.
export const thumbSize=128
export function drawThumb(renderer:T.WebGLRenderer,model:T.Object3D,turn=.5){
  const scene=new T.Scene(),sun=new T.DirectionalLight(0xffffff,2.6),camera=new T.PerspectiveCamera(28,1,.1,50)
  sun.position.set(3,6,5)
  scene.add(sun,new T.HemisphereLight(0xf5faff,0x979cba,1.65),model)
  camera.position.setFromSphericalCoords(5.8,Math.PI/2-.25,turn).add(new T.Vector3(0,.85,0))
  camera.lookAt(0,.85,0)
  renderer.render(scene,camera)
}
function studio(canvas:HTMLCanvasElement,model:T.Object3D,size:number,ratio=1){
  const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:true})
  renderer.setPixelRatio(ratio)
  renderer.setSize(size,size,false)
  return {renderer,close(){
    // Or the remembered model would hold on to this renderer.
    freeModel(model)
    renderer.dispose()
    renderer.forceContextLoss()
  }}
}
// One at a time: browsers only allow a handful of graphics contexts.
let queue=Promise.resolve()
export function animalThumb(card:AnimalCard):Promise<string>{
  const picture=queue.then(async()=>{
    const model=(await animalModel(card)).clone(),canvas=document.createElement('canvas'),{renderer,close}=studio(canvas,model,thumbSize)
    try{
      drawThumb(renderer,model)
      return canvas.toDataURL('image/webp',.85)
    }finally{close()}
  })
  queue=picture.then(()=>{},()=>{})
  return picture
}
// Shows an animal that turns by dragging or with the arrow keys. Returns how to stop.
export async function showAnimal(canvas:HTMLCanvasElement,card:AnimalCard){
  const model=(await animalModel(card)).clone(),{renderer,close}=studio(canvas,model,canvas.clientWidth||170,Math.min(devicePixelRatio,2))
  let turn=.5
  const draw=()=>drawThumb(renderer,model,turn)
  canvas.onpointerdown=e=>canvas.setPointerCapture(e.pointerId)
  canvas.onpointermove=e=>{
    if(!canvas.hasPointerCapture(e.pointerId))return
    turn-=e.movementX*.015
    draw()
  }
  canvas.onkeydown=e=>{
    if(e.key!=='ArrowLeft'&&e.key!=='ArrowRight')return
    e.preventDefault()
    turn+=e.key==='ArrowLeft'?.25:-.25
    draw()
  }
  draw()
  return close
}
