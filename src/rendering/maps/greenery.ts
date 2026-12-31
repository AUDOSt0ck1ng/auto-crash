import * as T from 'three'
import {loadModels} from './loadModels.ts'
import type {Place} from './feeder'
import {noise} from './town'

// Trees and undergrowth from the Nature Kit, for every map.
const assets=import.meta.glob<string>('../../../assets/art/nature/{tree_*,plant_*,grass_*,flower_*,lily_*}.glb',{eager:true,query:'?url',import:'default'})
// The kit's leaves are turquoise. These match the maps' own ground. Keys are the kit's material names.
const paint:Record<string,number>={
  grass:0x5aa552,leafsGreen:0x5fa85a,leafsDark:0x3f8560,stone:0xb4bcbe,woodBark:0x9c6b4a,woodBarkDark:0x7f583f
}
export function repaint(model:T.Object3D){
  model.traverse(node=>{
    if(!(node instanceof T.Mesh))return
    const material=node.material as T.MeshStandardMaterial,color=paint[material.name]
    if(color!==undefined)material.color.set(color)
    // The kit leaves its materials fully metallic, which turns black without reflections.
    material.metalness=0
    material.side=T.DoubleSide
  })
}
// Adds the kit's plants to a map's models, each under its file name.
export async function addGreenery(models:Map<string,T.Group>){
  for(const [name,model] of await loadModels(assets)){
    repaint(model)
    models.set(name,model)
  }
}

// Width over height. Trees are sized by height, everything else on a map by its footprint.
const shape:Record<string,number>={
  tree_default:.46,tree_default_dark:.46,tree_oak:.55,tree_fat:.63,tree_palmTall:.72,tree_palmBend:.7,tree_palmDetailedTall:.82,
  tree_pineRoundA:.5,tree_pineRoundC:.45,tree_pineTallC:.35,tree_pineDefaultA:.33
}
export const pines=['tree_pineRoundA','tree_pineRoundC','tree_pineTallC','tree_pineDefaultA']
const palms=['tree_palmTall','tree_palmBend','tree_palmDetailedTall']
const broadleaves=['tree_default','tree_oak','tree_default_dark','tree_fat']
const flowers=['flower_redA','flower_yellowA','flower_purpleA']
// The city districts share one plan, so what grows at a spot is the same on every map that shows it:
// palms along the open sea, pines on the ridge, and broadleaved trees in between.
function kinds(z:number,y:number){
  if(z>690&&y<-5||z>1085&&y>300)return palms
  if(z>1225&&z<1475&&y>125)return pines
  return broadleaves
}
// Plants one tree with, on open ground, a little undergrowth at its foot.
export function plantTree(place:Place,z:number,x:number,size:number,undergrowth=true){
  const seed=Math.round(z*10)+Math.round(x*10)*.37,choice=kinds(z,-x),name=choice[Math.floor(noise(seed)*choice.length)]
  const tree=place(name,z,x,size*2.4*shape[name],noise(seed+1)*6.28)
  if(!undergrowth)return tree
  const near=(plant:string,k:number,reach:number,width:number)=>{
    const angle=noise(seed+k)*6.28
    place(plant,z+reach*Math.cos(angle),x+reach*Math.sin(angle),width*(.8+.4*noise(seed+k+1)),noise(seed+k+2)*6.28)
  }
  if(choice!==palms&&noise(seed+2)<.5)near(noise(seed+3)<.5?'plant_bushDetailed':'plant_bushLarge',10,1.5,1.9)
  if(noise(seed+4)<.6)near('grass_large',20,1.3,1.5)
  if(choice===broadleaves&&noise(seed+5)<.25)for(let i=0;i<4;i++)near(flowers[Math.floor(noise(seed+6)*3)],30+i*5,2.1,.6)
  return tree
}
