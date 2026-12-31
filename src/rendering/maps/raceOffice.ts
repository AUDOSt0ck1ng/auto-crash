import * as T from 'three'
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js'
import {instanceFixtures} from './loadModels.ts'
import {box} from '../primitives.ts'

const assets=import.meta.glob<string>('../../../assets/art/racing-kit/{pitsGarage,pitsGarageClosed,pitsOffice,pitsOfficeRoof,radarEquipment}.glb',
  {eager:true,query:'?url',import:'default'})
type Name='pitsGarage'|'pitsGarageClosed'|'pitsOffice'|'pitsOfficeRoof'|'radarEquipment'
// The same scale as the grandstands. Every piece is one unit wide and deep.
const unit=9,first=11.5
const heights={pitsGarage:.7,pitsGarageClosed:.7,pitsOffice:.51,pitsOfficeRoof:.85}
type Storey=keyof typeof heights
// Metres from the track centre to the garage doors.
export const officeFront=22.5
// The garages are raised a step above the apron, starting this far behind the front.
export const garageFloor=.21,garageStep=.72
// Trees along the pits stand behind this line.
export const officeBack=42,officeEnd=80
// Along the pit lane: garages with offices above them, and a gabled house at each end.
const houses:Storey[][]=[
  ['pitsGarageClosed','pitsOfficeRoof'],
  ['pitsGarageClosed','pitsOffice'],
  ['pitsGarage','pitsOffice'],['pitsGarage','pitsOffice'],['pitsGarage','pitsOffice'],['pitsGarage','pitsOffice'],
  ['pitsGarageClosed','pitsOfficeRoof']
]
// The houses that keep the kit's sponsor on their fascia. On the others it is left plain.
const sponsored=[1,5]
// The kit's red and grey become the circuit's own blue and white. Keys are the kit's material names.
const paint:Record<string,number>={red:0x2b5b94,grey:0xf6f4ea}
// Race control stands on the infield, just past the start line: low wings, with a slim tower over the middle.
const wings:Storey[]=['pitsOffice','pitsGarageClosed','pitsOffice'],tower:Storey[]=['pitsOffice','pitsOfficeRoof']
const controlFront=-15.5,controlStart=-4.5
// The stretch of track whose inside needs guarding.
export const controlGuard={from:controlStart-1,to:controlStart+3*unit+1}
const middle=(i:number)=>first+(i+.5)*unit
// Distances past the start line of the open garages.
export const garages=houses.flatMap((house,i)=>house[0]==='pitsGarage'?[middle(i)]:[])

export async function buildRaceOffice(scene:T.Scene,world:T.Group,straight:number){
  const loader=new GLTFLoader(),models=new Map<string,T.Group>()
  await Promise.all(Object.entries(assets).map(async([path,url])=>{
    const model=(await loader.loadAsync(url)).scene
    model.traverse(m=>{
      if(!(m instanceof T.Mesh))return
      const material=m.material as T.MeshStandardMaterial,color=paint[material.name]
      if(color!==undefined)material.color.set(color)
    })
    models.set(path.split('/').pop()!.slice(0,-4),model)
  }))
  const fixtures:T.Group[]=[]
  const plain=new Map<T.BufferGeometry,T.BufferGeometry>(),fascia=new T.MeshLambertMaterial({color:0x111111})
  function removeSponsor(piece:T.Group){
    piece.traverse(m=>{
      if(!(m instanceof T.Mesh) || (m.material as T.Material).name!=='tankco')return
      // Pieces are batched by geometry, so the plain fascia needs its own.
      const source=m.geometry as T.BufferGeometry,own=plain.get(source)??source.clone()
      plain.set(source,own)
      m.geometry=own
      m.material=fascia
    })
  }
  // Pieces face the infield and run along the track from d, or face away from it and run back towards the line.
  // Models keep their own corner offset, undone here.
  function put(name:Name,x:number,y:number,d:number,scale:number,outward=false,depth=1){
    const piece=new T.Group(),model=models.get(name)!.clone()
    model.position.set(.35,.01,.65)
    piece.add(model)
    piece.scale.set(scale,scale,scale*depth)
    piece.rotation.y=outward?Math.PI/2:-Math.PI/2
    piece.position.set(x,y,d-straight/2)
    scene.add(piece)
    fixtures.push(piece)
    return piece
  }
  houses.forEach((house,i)=>{
    let y=0
    for(const name of house){
      const piece=put(name,officeFront,y,first+i*unit,unit)
      if(!sponsored.includes(i))removeSponsor(piece)
      y+=heights[name]*unit
    }
  })
  // Two halves back to back, so race control has windows over the start line and over the far straight.
  function both(name:Storey,y:number,d:number,depth:number){
    const middle=controlFront-unit
    removeSponsor(put(name,middle+unit*depth,y,d+unit,unit,true,depth))
    removeSponsor(put(name,middle-unit*depth,y,d,unit,false,depth))
  }
  wings.forEach((name,i)=>both(name,0,controlStart+i*unit,1))
  let height=heights.pitsGarageClosed*unit
  for(const name of tower){
    both(name,height,controlStart+unit,.5)
    height+=heights[name]*unit
  }
  put('radarEquipment',controlFront-unit+1,heights.pitsOffice*unit-.5,controlStart+2*unit+2.5,4)
  box(world,0xa9b3bd,controlFront-unit,-.01,controlStart+1.5*unit-straight/2,2*unit+3,.1,3*unit+3)
  // The model is as pale inside as outside. A dark floor and back wall make the open doors read.
  for(const d of garages){
    box(world,0x59637a,officeFront+4.45,garageFloor-.05,d-straight/2,7.46,.1,7.54)
    box(world,0x3b4a63,officeFront+8.13,2.12,d-straight/2,.1,3.82,7.54)
  }
  const roof=(heights.pitsGarage+heights.pitsOffice)*unit
  for(const i of [1,4])put('radarEquipment',officeFront+2.5,roof-.5,first+i*unit+2,4)
  instanceFixtures(scene,fixtures)
}
