import {riderSways} from '../../garage/riderSway'
import * as T from 'three'
import {GLTFLoader,type GLTF} from 'three/addons/loaders/GLTFLoader.js'
import {openAnimal} from '../../garage/animalModel'
import type {AnimalCard} from '../../garage/animalCard'
import {isBuiltIn,type BuiltInRider,type Passenger,type Rider,type Seat} from '../../garage/riders'

// Kenney Cube Pets 3.0, CC0, plus our own in the same style from tools/pets. Only load selected animals. Clones share geometry and materials.
const cache=new Map<BuiltInRider,Promise<T.Group>>()
const loader=new GLTFLoader()
const pets=import.meta.env.BASE_URL+'pets/'
function animal(id:BuiltInRider){
  let pending=cache.get(id)
  if(!pending){
    pending=loader.loadAsync(pets+id+'.glb').then(({scene})=>scene)
    cache.set(id,pending)
    pending.catch(()=>cache.delete(id))
  }
  return pending
}

// Models from animal cards, told apart by their content: two players can use one ID for different animals.
type Custom={model:Promise<T.Group>,shown:number}
const custom=new Map<string,Custom>()
// How many are remembered when nobody shows them. Those on show always stay, however many there are.
const mostCustom=24
// Every animal brings a texture of the same palette. With one source the graphics card keeps a single copy.
let palette:T.Source|undefined
function texturesOf(material:T.Material){
  return Object.values(material).filter((value):value is T.Texture=>value instanceof T.Texture)
}
function sharePalette({scene,parser}:GLTF){
  scene.traverse(o=>{
    if(!(o instanceof T.Mesh))return
    for(const texture of texturesOf(o.material)){
      const index=parser.associations.get(texture)?.textures
      if(index!==undefined&&parser.json.textures[index].source===0)texture.source=palette??=texture.source
    }
  })
}
// Takes a model off every graphics card it was drawn with. One still in use is sent there again.
export function freeModel(group:T.Object3D){
  group.traverse(o=>{
    if(!(o instanceof T.Mesh))return
    o.geometry.dispose()
    for(const texture of texturesOf(o.material))texture.dispose()
    o.material.dispose()
  })
}
function remember(card:AnimalCard){
  // The latest used go to the end, the front is dropped first.
  let entry=custom.get(card.glb)
  custom.delete(card.glb)
  if(!entry){
    const model=openAnimal(card).then(glb=>loader.parseAsync(glb.buffer,pets)).then(gltf=>{
      sharePalette(gltf)
      return gltf.scene
    })
    const made=entry={model,shown:0}
    model.catch(()=>{if(custom.get(card.glb)===made)custom.delete(card.glb)})
  }
  custom.set(card.glb,entry)
  forget(entry)
  return entry
}
function forget(keep?:Custom){
  for(const [glb,entry] of custom){
    if(custom.size<=mostCustom)break
    if(entry.shown||entry===keep)continue
    custom.delete(glb)
    entry.model.then(freeModel,()=>{})
  }
}
export const animalModel=(card:AnimalCard)=>remember(card).model
// Keeps the model until release is called.
function hold(card:AnimalCard){
  const entry=remember(card)
  entry.shown++
  return {model:entry.model,release(){
    entry.shown--
    forget()
  }}
}

function pose(root:T.Group,seat:Seat){
  root.position.fromArray(seat.position)
  root.scale.setScalar(seat.scale)
  // Keep the authored proportions and anchor the pet at the base of its body.
  const pet=root.children[0]
  pet.scale.setScalar(.604)
  pet.position.y=-.604*root.getObjectByName('body')!.position.y
  // Lean towards the face, whichever way it looks.
  const back=seat.facing==='back'
  if(seat.pose==='motorcycle')pet.rotation.x=back?-.06:.06
  pet.rotation.y=back?Math.PI:0
  root.traverse(o=>{if(o instanceof T.Mesh)o.castShadow=true})
}

function driver(parent:T.Group){
  let selected:Rider|undefined,anchor:Seat|undefined,card:AnimalCard|undefined,model:T.Group|undefined
  let tail:T.Object3D|undefined,base=0,restZ=0,swaying:T.Object3D|undefined,held:ReturnType<typeof hold>|undefined,loading:Promise<void>|undefined
  function set(seat?:Seat,id?:Rider,animalCard?:AnimalCard){
    if(selected===id&&seat===anchor&&card?.glb===animalCard?.glb&&card?.sway===animalCard?.sway){
      if(model&&seat){
        model.position.fromArray(seat.position)
        model.scale.setScalar(seat.scale)
      }
      return
    }
    if(model)parent.remove(model)
    model=tail=swaying=loading=undefined
    const before=held
    held=seat&&id&&!isBuiltIn(id)&&animalCard?hold(animalCard):undefined
    before?.release()
    selected=id
    anchor=seat
    card=animalCard
    if(!seat||!id)return
    const source=isBuiltIn(id)?animal(id):held?.model
    // Nobody here has this animal, so its seat stays empty.
    if(!source)return
    function mount(source:T.Group){
      if(selected!==id||seat!==anchor||card!==animalCard||model)return
      const clone=source.clone()
      pose(clone,seat!)
      model=clone
      tail=model.getObjectByName('tail')
      base=tail?.rotation.y??0
      swaying=model.getObjectByName('body')
      restZ=swaying?.rotation.z??0
      parent.add(model)
    }
    loading=source.then(mount).catch(error=>{
      if(selected===id&&anchor===seat&&card===animalCard)selected=undefined
      console.warn('動物駕駛載入失敗',error)
    })
  }
  function move(distance:number,lean:number,pitch:number,visible=true,time?:number){
    if(!model)return
    model.visible=visible
    model.rotation.set(-pitch*.45,0,lean*.65)
    if(tail)tail.rotation.y=base+.18*Math.sin(distance*1.4)
    // Time keeps it rocking while parked, distance makes it faster with speed. No time, no rocking.
    if(swaying&&selected){
      const rock=time!==undefined&&riderSways(selected,card?.sway)
      swaying.rotation.z=restZ+(rock ? .1*Math.sin(time*2.6+distance*.4) : 0)
    }
  }
  return {set,move,get model(){return model},get loading(){return loading}}
}

// Everyone on one car. Places are only built once somebody has sat in them.
export function crew(parent:T.Group){
  const places:ReturnType<typeof driver>[]=[]
  return {
    set(members:(Partial<Passenger>&{animal?:AnimalCard})[]){
      while(places.length<members.length)places.push(driver(parent))
      places.forEach((place,i)=>place.set(members[i]?.seat,members[i]?.rider,members[i]?.animal))
    },
    move(...pose:Parameters<ReturnType<typeof driver>['move']>){
      for(const place of places)place.move(...pose)
    },
    // Everyone has taken their seat, or could not be loaded.
    async seated(){await Promise.all(places.map(place=>place.loading))},
    get models(){return places.flatMap(place=>place.model??[])}
  }
}
