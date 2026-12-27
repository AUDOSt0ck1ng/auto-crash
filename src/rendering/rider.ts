import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {openAnimal} from '../garage/animalModel'
import type {AnimalCard} from '../garage/animalCard'
import {isBuiltIn,type BuiltInRider,type Passenger,type Rider,type Seat} from '../garage/riders'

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
const custom=new Map<string,Promise<T.Group>>()
const mostCustom=24
export function animalModel(card:AnimalCard){
  let pending=custom.get(card.glb)
  // The latest used go to the end, the front is dropped.
  custom.delete(card.glb)
  // The only picture a checked model may name is the palette beside the built-in animals.
  pending??=openAnimal(card).then(glb=>loader.parseAsync(glb.buffer,pets)).then(({scene})=>scene)
  custom.set(card.glb,pending)
  pending.catch(()=>custom.delete(card.glb))
  for(const [glb,old] of custom){
    if(custom.size<=mostCustom)break
    custom.delete(glb)
    // Whoever still shows it gets it sent to the graphics card again.
    old.then(group=>group.traverse(o=>{if(o instanceof T.Mesh)o.geometry.dispose()}),()=>{})
  }
  return pending
}

// Animals that rock from side to side, even while the car stands still.
const swayers=new Set<Rider>(['malayan-night-heron'])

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
  let tail:T.Object3D|undefined,base=0,swaying:T.Object3D|undefined
  function set(seat?:Seat,id?:Rider,animalCard?:AnimalCard){
    if(selected===id&&seat===anchor&&card?.glb===animalCard?.glb&&card?.sway===animalCard?.sway){
      if(model&&seat){
        model.position.fromArray(seat.position)
        model.scale.setScalar(seat.scale)
      }
      return
    }
    if(model)parent.remove(model)
    model=tail=swaying=undefined
    selected=id
    anchor=seat
    card=animalCard
    if(!seat||!id)return
    const source=isBuiltIn(id)?animal(id):animalCard&&animalModel(animalCard)
    // Nobody here has this animal, so its seat stays empty.
    if(!source)return
    function mount(source:T.Group){
      if(selected!==id||seat!==anchor||card!==animalCard||model)return
      const clone=source.clone()
      pose(clone,seat!)
      model=clone
      tail=model.getObjectByName('tail')
      base=tail?.rotation.y??0
      swaying=swayers.has(id!)||animalCard?.sway?model.getObjectByName('body'):undefined
      parent.add(model)
    }
    source.then(mount).catch(error=>{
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
    if(swaying)swaying.rotation.z=time===undefined?0:.1*Math.sin(time*2.6+distance*.4)
  }
  return {set,move,get model(){return model}}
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
    get models(){return places.flatMap(place=>place.model??[])}
  }
}
