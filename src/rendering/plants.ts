import * as T from 'three'
import {random} from '../game/race'
import {instanceFixtures,loadModels} from './cityKit.ts'

const assets=import.meta.glob<string>(['../../assets/art/nature/*.glb','!../../assets/art/nature/stone_large*.glb'],{eager:true,query:'?url',import:'default'})
// The kit's grass is turquoise. These match the circuit's own ground. Keys are the kit's material names.
const paint:Record<string,number>={grass:0x5aa552,stone:0xb4bcbe}
const flowers=['flower_redA','flower_yellowA','flower_purpleA']
type Track={length:number,decorationSeed:number,sample:(d:number,x:number)=>{x:number,z:number}}

// Flower beds along both sides of the track, wherever free(distance, side) allows one.
export async function buildPlants(scene:T.Scene,track:Track,free:(d:number,side:number)=>boolean){
  const models=await loadModels(assets),fixtures:T.Group[]=[],rng=random(track.decorationSeed+1)
  for(const model of models.values()){
    model.traverse(m=>{
      if(!(m instanceof T.Mesh))return
      const material=m.material as T.MeshStandardMaterial,color=paint[material.name]
      if(color!==undefined)material.color.set(color)
      // The kit leaves its materials fully metallic, which turns black without reflections.
      material.metalness=0
      material.side=T.DoubleSide
    })
    // Stand every model on its own middle.
    const box=new T.Box3().setFromObject(model,true),centre=box.getCenter(new T.Vector3())
    model.position.sub(new T.Vector3(centre.x,box.min.y,centre.z))
  }
  function put(name:string,d:number,x:number,scale:number){
    const p=track.sample(d,x),plant=new T.Group()
    plant.add(models.get(name)!.clone())
    plant.scale.setScalar(scale*(.85+rng()*.3))
    plant.rotation.y=rng()*6.28
    plant.position.set(p.x,-.05,p.z)
    scene.add(plant)
    fixtures.push(plant)
  }
  const beds=Math.round(track.length/17)
  for(const side of [-1,1])for(let i=0;i<beds;i++){
    const d=(i+.2+rng()*.6)*track.length/beds,x=side*(13.6+rng()*1.5)
    if(!free(d,side))continue
    const near=(name:string,reach:number,scale:number)=>{
      const angle=rng()*6.28
      put(name,d+reach*1.5*Math.cos(angle),x+Math.min(reach,1.9)*Math.sin(angle),scale)
    }
    put('plant_bushDetailed',d,x,4.2)
    if(i%2)near('plant_bushDetailed',1.6,2.9)
    for(let j=0;j<2;j++)near('plant_bushLarge',1.7,3.4)
    for(let j=0;j<2;j++)near('grass_leafsLarge',2,3)
    if(i%3===0)near('stone_smallE',1.9,3)
    // One colour to a bed.
    for(let j=0;j<5;j++)near(flowers[i%3],1.9,2.8)
  }
  instanceFixtures(scene,fixtures)
}
